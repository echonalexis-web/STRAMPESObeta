import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { alphabetize } from "../../utils/alphabetize";
import { Link, useSearchParams } from "react-router-dom";
import { FaTimes } from "react-icons/fa";
import { Eye, FileText, Download, Clock, CheckCircle2, AlertTriangle } from "lucide-react";
import { spesAPI } from "../../services/api";
import SecureFileLink from "../../components/SecureFileLink";
import SpesDocumentPreview from "../../components/SpesDocumentPreview";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/feedback/context";
import { useModalA11y } from "../../hooks/useModalA11y";
import StateBlock from "../../components/StateBlock";
import Pagination from "../../components/Pagination";
import { DEFAULT_PAGE_SIZE, pageRange, parsePage, parsePageSize } from "../../utils/pagination";
import { translateErrorCode } from "../../utils/apiErrors";
import {
  AMEND_OUTCOMES,
  RESULT_OUTCOMES,
  UNRESOLVED_STATUSES,
  adminTargets,
  canEvaluate,
  isOsyApplication,
  normalizeSpesStatus,
  scoreError,
} from "../../utils/spesSlots";
import { previewKind, viewerState } from "../../utils/spesPreview";
import { gradeLabelKey, scaleLabelKey } from "../../utils/spesGrading";
import AdminHeader from "./AdminHeader";
import "../../styles/admin.css";
import "../../styles/spes.css";
import "../../styles/spes-queue.css";

// Every lifecycle status, for the queue filter.
const STATUS_FILTER_OPTIONS = [
  "submitted",
  "documents_review",
  "needs_resubmission",
  "qualified",
  "evaluated",
  "result_recorded",
  "results_released",
  "withdrawn",
  "disqualified",
];

const TIER_OPTIONS = ["minor15to17", "adult18to30", "adult31plus", "unknown"];

// Overall state of an application's required documents, as a chip. Text and a mark,
// never colour alone.
function RequirementsChip({ requirements, t }) {
  if (!requirements) return null;
  const overall = requirements.overall;
  const mark = overall === "verified" ? "✓" : overall === "rejected" ? "✕" : overall === "incomplete" ? "!" : "…";
  return (
    <span
      className={`spes-req-chip spes-req-chip--${overall}`}
      title={t("spes.admin.viewer.counts", { verified: requirements.verified, total: requirements.total })}
    >
      <span aria-hidden="true">{mark}</span> {t(`spes.admin.viewer.overall.${overall}`)}
    </span>
  );
}

// The grade line for the applicant's level, with whether it meets the minimum. Only
// the grade that applies to that level is shown (general average for high school,
// GWA for college / TVET).
function gradeSummary(evaluation, t) {
  if (!evaluation) return { label: t("spes.apply.gwa"), text: "—", note: "" };
  if (evaluation.problem === "LEVEL_UNKNOWN") return { label: t("spes.apply.gwa"), text: "—", note: t("spes.admin.grade.unknownLevel") };
  const label = t(gradeLabelKey(evaluation.level));
  if (evaluation.problem === "GRADE_MISSING") return { label, text: "—", note: t("spes.admin.grade.missing") };
  if (evaluation.problem) return { label, text: "—", note: t("spes.admin.grade.invalid") };
  const text = `${evaluation.value} (${t(scaleLabelKey(evaluation.scale))})`;
  if (evaluation.meetsMinimum === null || evaluation.minimum === null) return { label, text, note: "" };
  const lower = evaluation.scale === "one_to_five";
  const key = `spes.admin.grade.${evaluation.meetsMinimum ? "meets" : "below"}${lower ? "Lower" : "Percent"}`;
  return { label, text, note: t(key, { minimum: evaluation.minimum }), meets: evaluation.meetsMinimum };
}

const daysSince = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
};

// Flags applications that have gone untouched too long: only for statuses that
// still need staff action.
function AgeBadge({ app, t }) {
  if (!UNRESOLVED_STATUSES.includes(normalizeSpesStatus(app.status))) return null;
  const days = daysSince(app.createdAt);
  if (days === null || days < 7) return null;
  const tier = days >= 14 ? "danger" : "warn";
  return (
    <span className={`spes-age-badge spes-age-badge--${tier}`} title={t("spes.admin.waitingTitle", { days })}>
      {tier === "danger" ? t("spes.admin.overdue", { days }) : t("spes.admin.waiting", { days })}
    </span>
  );
}

// The applicant's name, or a visible flag when the profile has none. Never a
// bare placeholder.
const applicantLabel = (app, t) => {
  const name = String(app.applicant?.name || "").trim();
  if (name) return { text: name, missing: false };
  return { text: t(app.applicantDeleted ? "spes.admin.accountUnavailable" : "spes.admin.missingProfile"), missing: true };
};

function ApplicantName({ app, t }) {
  const label = applicantLabel(app, t);
  return (
    <div className="admin-stack-cell">
      <strong className={label.missing ? "spes-missing" : undefined}>{label.text}</strong>
      {app.applicantDeleted ? null : <span className="admin-muted">{app.applicant?.email || t("spes.admin.noEmail")}</span>}
    </div>
  );
}

function TierBadge({ tier, t }) {
  if (!tier || tier === "unknown") {
    return <span className="spes-tier spes-tier--unknown">{t("spes.admin.tier.unknown")}</span>;
  }
  return <span className={`spes-tier spes-tier--${tier}`}>{t(`spes.admin.tier.${tier}`)}</span>;
}

// ---------------------------------------------------------------------------
// Review drawer. Slides in from the right (full-screen on mobile). Uses the
// shared modal hook so the floating chatbot/messenger hide while it is open and
// the footer actions stay reachable; Escape and focus trapping come with it.
// ---------------------------------------------------------------------------
function SpesReviewDrawer({ app, released, onClose, onSaved }) {
  const { t } = useTranslation();
  const toast = useToast();
  const drawerRef = useRef(null);
  useModalA11y(true, onClose, drawerRef);

  const status = normalizeSpesStatus(app.status);
  const [examScore, setExamScore] = useState(app.evaluation?.examScore ?? "");
  const [interviewScore, setInterviewScore] = useState(app.evaluation?.interviewScore ?? "");
  const [outcome, setOutcome] = useState(app.result?.outcome || "pending");
  const [rank, setRank] = useState(app.result?.rank ?? "");
  const [remarks, setRemarks] = useState(app.result?.remarks || "");
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [docReason, setDocReason] = useState({});
  const [previewId, setPreviewId] = useState("");
  const [amendOutcome, setAmendOutcome] = useState(app.result?.outcome && app.result.outcome !== "pending" ? app.result.outcome : "accepted");
  const [amendRank, setAmendRank] = useState(app.result?.rank ?? "");
  const [amendReason, setAmendReason] = useState("");
  const [busy, setBusy] = useState("");
  const [errorCode, setErrorCode] = useState("");

  const documents = app.documents || [];
  const targets = adminTargets(status);
  const evaluating = canEvaluate(status);
  // A disqualified or withdrawn applicant has nothing left to score or decide.
  const excluded = status === "disqualified" || status === "withdrawn";
  const isDisqualify = target === "disqualified";
  const examErr = scoreError(examScore);
  const interviewErr = scoreError(interviewScore);

  const run = async (key, action, successKey) => {
    setBusy(key);
    setErrorCode("");
    try {
      const { data } = await action();
      onSaved(data?.application);
      toast.success(t(successKey));
      return true;
    } catch (err) {
      const code = err?.response?.data?.code;
      setErrorCode(code || "GENERIC");
      toast.error(translateErrorCode(code, err?.response?.data?.message || t("spes.admin.saveFailed")));
      return false;
    } finally {
      setBusy("");
    }
  };

  const verifyDoc = (doc, state) => {
    const why = (docReason[doc._id] || "").trim();
    if (state === "needs_replacement" && !why) {
      setErrorCode("SPES_REASON_REQUIRED");
      return;
    }
    run(`doc-${doc._id}`, () => spesAPI.adminVerifyDocument(app._id, doc._id, { state, reason: why }), "spes.admin.docSaved");
  };

  const changeStatus = async () => {
    if (!target) return;
    if (isDisqualify && !reason.trim()) {
      setErrorCode("SPES_REASON_REQUIRED");
      return;
    }
    const ok = await run("status", () => spesAPI.adminRecordEvaluation(app._id, { status: target, remarks: reason }), "spes.admin.statusSaved");
    if (ok) {
      setTarget("");
      setReason("");
    }
  };

  const saveEvaluation = () => {
    if (examErr || interviewErr) {
      setErrorCode("SPES_SCORE_INVALID");
      return;
    }
    run(
      "eval",
      () => spesAPI.adminRecordEvaluation(app._id, { examScore, interviewScore, outcome, rank, remarks }),
      "spes.admin.evalSaved"
    );
  };

  const amend = async () => {
    if (!amendReason.trim()) {
      setErrorCode("SPES_REASON_REQUIRED");
      return;
    }
    const ok = await run("amend", () => spesAPI.adminAmendResult(app._id, { outcome: amendOutcome, rank: amendRank, remarks: amendReason }), "spes.admin.amended");
    if (ok) setAmendReason("");
  };

  const grade = gradeSummary(app.gradeEvaluation, t);

  return (
    <div className="spes-drawer-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        className="spes-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={t("spes.admin.drawerTitle")}
        ref={drawerRef}
        tabIndex={-1}
      >
        <div className="spes-drawer__header">
          <div>
            <h2>{applicantLabel(app, t).text}</h2>
            <p className="spes-drawer__subtitle">
              {app.applicantDeleted ? null : <>{app.applicant?.email || t("spes.admin.noEmail")} · </>}
              {app.posting?.title || t("spes.my.programFallback")}
            </p>
          </div>
          <button type="button" className="spes-drawer__close" onClick={onClose} aria-label={t("common.close", { defaultValue: "Close" })}>
            <FaTimes aria-hidden="true" />
          </button>
        </div>

        <div className="spes-drawer__body">
          <section className="spes-drawer__section">
            <h3>{t("spes.admin.applicantInfo")}</h3>
            <div className="spes-drawer__facts">
              <span><TierBadge tier={app.applicantAgeTier} t={t} /></span>
              <span className={`spes-chip spes-chip--${status}`}>{t(`spes.status.${status}`)}</span>
              <span className="spes-chip spes-chip--osy">{isOsyApplication(app) ? t("spes.apply.typeOsy") : t("spes.apply.typeStudent")}</span>
            </div>
            {app.applicantAgeTier === "minor15to17" ? (
              <p className="spes-drawer__warning">{t("spes.admin.minorReminder")}</p>
            ) : null}
            <dl className="spes-drawer__dl">
              <dt>{t("spes.apply.contact")}</dt>
              <dd>{app.contactNumber || "—"}</dd>
              {!isOsyApplication(app) ? (
                <>
                  <dt>{t("spes.apply.school")}</dt>
                  <dd>{[app.school, app.gradeLevel].filter(Boolean).join(", ") || "—"}</dd>
                  <dt>{t("spes.admin.grade.levelLabel")}</dt>
                  <dd>
                    {app.gradeEvaluation?.level ? t(`spes.admin.grade.level.${app.gradeEvaluation.level}`) : "—"}
                  </dd>
                  <dt>{grade.label}</dt>
                  <dd>
                    {grade.text}
                    {grade.note ? (
                      <span className={`spes-grade-note${grade.meets === false ? " spes-grade-note--below" : ""}`}>
                        {grade.meets === false ? "⚠ " : grade.meets ? "✓ " : ""}
                        {grade.note}
                      </span>
                    ) : null}
                  </dd>
                </>
              ) : null}
              {app.guardianName ? (
                <>
                  <dt>{t("spes.admin.guardian")}</dt>
                  <dd>{app.guardianName}{app.guardianContact ? ` · ${app.guardianContact}` : ""}</dd>
                </>
              ) : null}
            </dl>
          </section>

          <section className="spes-drawer__section">
            <h3>{t("spes.admin.documentsTitle")}</h3>
            <p className="spes-req-summary">
              <strong>{t("spes.admin.viewer.overallTitle")}:</strong> <RequirementsChip requirements={app.requirements} t={t} />
            </p>
            {documents.length === 0 ? (
              <p className="spes-note">{t("spes.admin.noDocuments")}</p>
            ) : (
              <div className="spes-doc-review">
                {documents.map((doc, i) => {
                  // The stored "needs_replacement" is shown to staff as "rejected".
                  const state = viewerState(doc);
                  const locked = released || ["withdrawn", "disqualified"].includes(status);
                  const docName = doc.slot ? t(`spes.docs.slot.${doc.slot}`) : t("spes.docs.untyped");
                  const previewOpen = previewId === doc._id;
                  const canPreview = previewKind(doc) !== "other";
                  return (
                    <div className={`spes-doc-review__item spes-doc-review__item--${state}`} key={doc._id || i}>
                      <div className="spes-doc-review__head">
                        <FileText size={18} className="spes-doc-card__icon" aria-hidden="true" />
                        <div className="spes-doc-review__name">
                          <strong>{docName}</strong>
                          <span className="admin-muted">{doc.label}</span>
                        </div>
                        {doc._id ? (
                          <button
                            type="button"
                            className="spes-btn spes-btn--small spes-btn--ghost"
                            aria-expanded={previewOpen}
                            aria-label={t(previewOpen ? "spes.admin.viewer.hidePreviewFor" : "spes.admin.viewer.previewFor", { name: docName })}
                            onClick={() => setPreviewId(previewOpen ? "" : doc._id)}
                          >
                            <Eye size={14} aria-hidden="true" /> {t(previewOpen ? "spes.admin.viewer.hidePreview" : canPreview ? "spes.admin.viewer.preview" : "spes.admin.viewer.open")}
                          </button>
                        ) : null}
                        <SecureFileLink className="spes-doc-card__link" value={doc.fileUrl}>
                          <Download size={14} aria-hidden="true" /> {t("spes.admin.viewer.download")}
                        </SecureFileLink>
                      </div>
                      {previewOpen ? <SpesDocumentPreview doc={doc} name={docName} /> : null}
                      {/* "Waiting for review" is only true while review can still happen. */}
                      {locked && state === "pending" ? null : (
                        <p className="spes-doc-review__state">
                          {state === "verified" ? <CheckCircle2 size={14} aria-hidden="true" /> : state === "rejected" ? <AlertTriangle size={14} aria-hidden="true" /> : <Clock size={14} aria-hidden="true" />}{" "}
                          {t(`spes.admin.viewer.state.${state}`)}
                          {doc.verification?.reason && state !== "pending" ? ` — ${doc.verification.reason}` : ""}
                        </p>
                      )}
                      {!locked && doc._id ? (
                        <div className="spes-doc-review__actions">
                          <input
                            type="text"
                            className="spes-doc-review__reason"
                            placeholder={t("spes.admin.viewer.remarkPlaceholder")}
                            aria-label={t("spes.admin.viewer.remarkLabel")}
                            maxLength={500}
                            value={docReason[doc._id] || ""}
                            onChange={(e) => setDocReason((prev) => ({ ...prev, [doc._id]: e.target.value }))}
                          />
                          <button type="button" className="spes-btn spes-btn--small" disabled={busy === `doc-${doc._id}` || state === "verified"} onClick={() => verifyDoc(doc, "verified")}>
                            {t("spes.admin.verify")}
                          </button>
                          <button type="button" className="spes-btn spes-btn--small spes-btn--ghost" disabled={busy === `doc-${doc._id}` || state === "rejected"} onClick={() => verifyDoc(doc, "needs_replacement")}>
                            {t("spes.admin.viewer.reject")}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {!released && targets.length > 0 ? (
            <section className="spes-drawer__section">
              <h3>{t("spes.admin.statusTitle")}</h3>
              <p className="spes-note">{t("spes.admin.statusCurrent", { status: t(`spes.status.${status}`) })}</p>
              <label className="spes-drawer__field">
                {t("spes.admin.moveTo")}
                <select value={target} onChange={(e) => { setTarget(e.target.value); setErrorCode(""); }}>
                  <option value="">{t("spes.admin.noChange")}</option>
                  {targets.map((s) => (
                    <option key={s} value={s}>{t(`spes.status.${s}`)}</option>
                  ))}
                </select>
              </label>
              {target ? (
                <label className="spes-drawer__field">
                  {isDisqualify ? t("spes.admin.disqualifyReason") : t("spes.admin.noteOptional")}
                  <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
              ) : null}
              {isDisqualify ? <p className="spes-drawer__warning">{t("spes.admin.disqualifyWarning")}</p> : null}
              <button type="button" className="spes-btn" disabled={!target || busy === "status"} onClick={changeStatus}>
                {busy === "status" ? t("spes.admin.saving") : t("spes.admin.applyStatus")}
              </button>
            </section>
          ) : null}

          {excluded ? (
            <section className="spes-drawer__section">
              <p className="spes-note">{t("spes.admin.excludedNote", { status: t(`spes.status.${status}`) })}</p>
            </section>
          ) : !released ? (
            <section className="spes-drawer__section">
              <h3>{t("spes.admin.scoringTitle")}</h3>
              {!evaluating ? <p className="spes-note">{t("spes.admin.evaluateLocked")}</p> : null}
              <div className="spes-drawer__grid">
                <label>
                  {t("spes.admin.examScore")}
                  <input type="number" min="0" max="100" step="0.01" inputMode="decimal" disabled={!evaluating} value={examScore} onChange={(e) => setExamScore(e.target.value)} aria-invalid={Boolean(examErr)} />
                </label>
                <label>
                  {t("spes.admin.interviewScore")}
                  <input type="number" min="0" max="100" step="0.01" inputMode="decimal" disabled={!evaluating} value={interviewScore} onChange={(e) => setInterviewScore(e.target.value)} aria-invalid={Boolean(interviewErr)} />
                </label>
                <label>
                  {t("spes.admin.result")}
                  <select value={outcome} disabled={!evaluating} onChange={(e) => setOutcome(e.target.value)}>
                    {RESULT_OUTCOMES.map((o) => (
                      <option key={o} value={o}>{t(`spes.outcome.${o}`)}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("spes.admin.rank")}
                  <input type="number" min="1" step="1" inputMode="numeric" disabled={!evaluating || outcome === "pending" || outcome === "not_accepted"} value={rank} onChange={(e) => setRank(e.target.value)} />
                </label>
              </div>
              <label className="spes-drawer__field">
                {t("spes.admin.resultRemarks")}
                <textarea rows={3} disabled={!evaluating} placeholder={t("spes.admin.resultRemarksPlaceholder")} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              </label>
            </section>
          ) : (
            <section className="spes-drawer__section">
              <h3>{t("spes.admin.amendTitle")}</h3>
              <p className="spes-note">{t("spes.admin.amendHint")}</p>
              <div className="spes-drawer__grid">
                <label>
                  {t("spes.admin.result")}
                  <select value={amendOutcome} onChange={(e) => setAmendOutcome(e.target.value)}>
                    {AMEND_OUTCOMES.map((o) => (
                      <option key={o} value={o}>{t(`spes.outcome.${o}`)}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("spes.admin.rank")}
                  <input type="number" min="1" step="1" inputMode="numeric" disabled={amendOutcome === "not_accepted"} value={amendRank} onChange={(e) => setAmendRank(e.target.value)} />
                </label>
              </div>
              <label className="spes-drawer__field">
                {t("spes.admin.amendReason")}
                <textarea rows={3} value={amendReason} onChange={(e) => setAmendReason(e.target.value)} />
              </label>
              <button type="button" className="spes-btn" disabled={busy === "amend"} onClick={amend}>
                {busy === "amend" ? t("spes.admin.saving") : t("spes.admin.amendButton")}
              </button>
            </section>
          )}

          {errorCode ? (
            <p className="spes-drawer__error" role="alert">
              {translateErrorCode(errorCode, t("spes.admin.saveFailed"))}
            </p>
          ) : null}
        </div>

        <div className="spes-drawer__actions">
          <button type="button" className="spes-btn spes-btn--ghost" onClick={onClose} disabled={Boolean(busy)}>
            {t("spes.admin.close")}
          </button>
          {!released && !excluded ? (
            <button type="button" className="spes-btn" onClick={saveEvaluation} disabled={!evaluating || busy === "eval" || Boolean(examErr || interviewErr)}>
              {busy === "eval" ? t("spes.admin.saving") : t("spes.admin.saveEvaluation")}
            </button>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

const COUNT_STATUSES = ["submitted", "documents_review", "needs_resubmission", "qualified", "evaluated", "result_recorded", "results_released"];

// One row of the queue. Long names and schools stay on one line with an ellipsis (the full
// text is in a title attribute); the Review button is one word with the applicant's name in
// its accessible name.
function QueueRow({ app, t, formatDate, onReview }) {
  const status = normalizeSpesStatus(app.status);
  const label = applicantLabel(app, t);
  const email = app.applicantDeleted ? "" : app.applicant?.email || t("spes.admin.noEmail");
  const school = app.school || "—";
  return (
    <tr className="spes-queue__row">
      <td className="spes-queue__applicant">
        <strong className={`spes-queue__name${label.missing ? " spes-queue__name--warn" : ""}`} title={label.text}>
          {label.text}
        </strong>
        {email ? (
          <span className="spes-queue__sub" title={email}>
            {email}
          </span>
        ) : null}
      </td>
      <td className="spes-queue__age" data-label={t("spes.admin.colAge")}>
        <TierBadge tier={app.applicantAgeTier} t={t} />
      </td>
      <td className="spes-queue__school" data-label={t("spes.admin.colSchool")}>
        {isOsyApplication(app) ? (
          <span className="spes-chip spes-chip--osy">{t("spes.apply.typeOsy")}</span>
        ) : (
          <>
            <span className="spes-queue__name spes-queue__name--plain" title={school}>
              {school}
            </span>
            {app.gradeLevel ? (
              <span className="spes-queue__sub" title={app.gradeLevel}>
                {app.gradeLevel}
              </span>
            ) : null}
          </>
        )}
      </td>
      <td className="spes-queue__date" data-label={t("spes.admin.colSubmitted")}>
        <span className="spes-queue__date-text">{formatDate(app.createdAt)}</span>
        <AgeBadge app={app} t={t} />
      </td>
      <td className="spes-queue__status">
        <span className={`spes-chip spes-chip--${status}`}>{t(`spes.status.${status}`)}</span>
        <RequirementsChip requirements={app.requirements} t={t} />
      </td>
      <td className="spes-queue__action">
        <button type="button" className="spes-queue__review" aria-label={t("spes.monitoring.reviewAria", { name: label.text })} onClick={() => onReview(app)}>
          {t("spes.monitoring.reviewShort")}
        </button>
      </td>
    </tr>
  );
}

// SPES Monitoring: the application queue for one posting (or all), with per-status
// counts, filters, and the review drawer. Postings themselves (create, close, release
// results) are managed under SPES Postings.
//
// The list is paginated by the server (page and limit on /spes/admin/list). The page and
// page size live in the URL (?page=2&pageSize=25) next to ?posting=, so a refresh or a
// shared link keeps the position; any filter change returns to page 1.
export default function SpesApplications() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const postingId = searchParams.get("posting") || "";
  const page = parsePage(searchParams.get("page"));
  const pageSize = parsePageSize(searchParams.get("pageSize"));
  const [postings, setPostings] = useState([]);
  const [postingsLoaded, setPostingsLoaded] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const [schoolQuery, setSchoolQuery] = useState("");
  const [schoolFilter, setSchoolFilter] = useState("");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reviewing, setReviewing] = useState(null);
  const cardRef = useRef(null);
  const requestId = useRef(0);
  const appliedSchool = useRef("");

  const formatDate = (value) => {
    if (!value) return "—";
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? "—"
      : d.toLocaleDateString(i18n.language?.startsWith("fil") ? "fil-PH" : "en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  // Merges changes into the query string. page 1 and the default size are left out of the URL.
  const updateParams = useCallback(
    (patch, replace = true) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([key, value]) => {
            const drop = value === undefined || value === null || value === "" || (key === "page" && value === 1) || (key === "pageSize" && value === DEFAULT_PAGE_SIZE);
            if (drop) next.delete(key);
            else next.set(key, String(value));
          });
          return next;
        },
        { replace }
      ),
    [setSearchParams]
  );

  const setPostingId = (id) => updateParams({ posting: id, page: 1 });
  // Every filter change starts again from the first page.
  const onFilter = (setter) => (value) => {
    setter(value);
    updateParams({ page: 1 });
  };
  const changePage = (next) => updateParams({ page: next }, false);
  const changePageSize = (size) => updateParams({ pageSize: size, page: 1 });

  const loadPostings = useCallback(async () => {
    try {
      const { data } = await spesAPI.adminPostings();
      setPostings(Array.isArray(data?.items) ? data.items : []);
    } catch {
      setPostings([]);
    } finally {
      setPostingsLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadPostings();
  }, [loadPostings]);

  // The school filter waits for a pause in typing, then returns to page 1 (but not on the
  // first run, so a refresh keeps the page from the URL).
  useEffect(() => {
    const id = setTimeout(() => {
      const value = schoolQuery.trim();
      if (value === appliedSchool.current) return;
      appliedSchool.current = value;
      setSchoolFilter(value);
      updateParams({ page: 1 });
    }, 350);
    return () => clearTimeout(id);
  }, [schoolQuery, updateParams]);

  const loadApplications = useCallback(
    async ({ silent = false } = {}) => {
      const mine = ++requestId.current;
      if (!silent) setLoading(true);
      setLoadError(false);
      try {
        const { data } = await spesAPI.adminList({
          posting: postingId || undefined,
          status: statusFilter || undefined,
          applicantType: typeFilter || undefined,
          ageTier: tierFilter || undefined,
          school: schoolFilter || undefined,
          page,
          limit: pageSize,
        });
        if (mine !== requestId.current) return; // a newer request replaced this one
        const count = Number(data?.total) || 0;
        const pages = Math.max(Number(data?.totalPages) || 1, 1);
        // The page no longer exists (filters narrowed, or rows left the filter): go to the last one.
        if (count > 0 && page > pages) {
          updateParams({ page: pages });
          return;
        }
        setItems(Array.isArray(data?.items) ? data.items : []);
        setTotal(count);
        setTotalPages(pages);
      } catch (err) {
        if (mine !== requestId.current) return;
        setLoadError(true);
        toast.error(translateErrorCode(err?.response?.data?.code, err?.response?.data?.message || t("spes.admin.loadFailed")));
        setItems([]);
        setTotal(0);
      } finally {
        if (mine === requestId.current) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [postingId, statusFilter, typeFilter, tierFilter, schoolFilter, page, pageSize, updateParams]
  );

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const selected = useMemo(() => postings.find((p) => p._id === postingId) || null, [postings, postingId]);

  // Per-status counts for the selected posting, or summed across all of them.
  const counts = useMemo(() => {
    const source = selected ? [selected] : postings;
    const by = {};
    for (const p of source) {
      for (const [status, n] of Object.entries(p.counts?.byStatus || {})) by[status] = (by[status] || 0) + n;
    }
    return by;
  }, [postings, selected]);
  const countTotal = COUNT_STATUSES.reduce((sum, s) => sum + (counts[s] || 0), 0);

  const reviewingReleased = reviewing
    ? Boolean(reviewing.resultReleasedAt) ||
      normalizeSpesStatus(reviewing.status) === "results_released" ||
      reviewing.posting?.results?.status === "released"
    : false;

  // Every PATCH returns the populated application, so merge it over the row and the open
  // drawer, then reload the current page quietly: a row that left the status filter drops
  // out, and an emptied last page steps back. The drawer keeps its own copy, so it stays
  // open across all of this.
  const patchItem = (updated) => {
    if (!updated) return;
    setItems((prev) => prev.map((a) => (a._id === updated._id ? { ...a, ...updated } : a)));
    setReviewing((prev) => (prev && prev._id === updated._id ? { ...prev, ...updated } : prev));
    loadPostings();
    loadApplications({ silent: true });
  };

  const filtersActive = Boolean(postingId || statusFilter || typeFilter || tierFilter || schoolQuery.trim());
  const clearFilters = () => {
    setStatusFilter("");
    setTypeFilter("");
    setTierFilter("");
    setSchoolQuery("");
    setSchoolFilter("");
    appliedSchool.current = "";
    updateParams({ posting: "", page: 1 });
  };

  const { from, to } = pageRange(page, pageSize, total);
  const showing = t("spes.monitoring.showing", { from, to, total });
  const COLS = 6;

  return (
    <div className="admin-page-container spes-admin spes-queue-page">
      <AdminHeader title={t("spes.monitoring.title")} description={t("spes.monitoring.description")} />

      {postingsLoaded && postings.length === 0 ? (
        <StateBlock
          kind="empty"
          title={t("spes.monitoring.noPostingsTitle")}
          description={t("spes.monitoring.noPostingsBody")}
          action={<Link to="/admin/spes/postings/new" className="spes-btn spes-btn--small">{t("spesPostings.admin.newPosting")}</Link>}
        />
      ) : null}

      <div className="spes-admin-controls ds-toolbar">
        <label>
          {t("spes.monitoring.filterPosting")}
          <select value={postingId} onChange={(e) => setPostingId(e.target.value)}>
            <option value="">{t("spes.monitoring.allPostings")}</option>
            {alphabetize(postings, (p) => p.title).map((p) => (
              <option key={p._id} value={p._id}>{p.title}</option>
            ))}
          </select>
        </label>
        <label>
          {t("spes.admin.filterStatus")}
          <select value={statusFilter} onChange={(e) => onFilter(setStatusFilter)(e.target.value)}>
            <option value="">{t("spes.admin.anyStatus")}</option>
            {STATUS_FILTER_OPTIONS.map((s) => (
              <option key={s} value={s}>{t(`spes.status.${s}`)}</option>
            ))}
          </select>
        </label>
        <label>
          {t("spes.admin.filterType")}
          <select value={typeFilter} onChange={(e) => onFilter(setTypeFilter)(e.target.value)}>
            <option value="">{t("spes.admin.anyType")}</option>
            <option value="student">{t("spes.apply.typeStudent")}</option>
            <option value="osy">{t("spes.apply.typeOsy")}</option>
          </select>
        </label>
        <label>
          {t("spes.admin.filterAge")}
          <select value={tierFilter} onChange={(e) => onFilter(setTierFilter)(e.target.value)}>
            <option value="">{t("spes.admin.anyAge")}</option>
            {TIER_OPTIONS.map((tier) => (
              <option key={tier} value={tier}>{t(`spes.admin.tier.${tier}`)}</option>
            ))}
          </select>
        </label>
        <label>
          {t("spes.admin.filterSchool")}
          <input type="search" value={schoolQuery} onChange={(e) => setSchoolQuery(e.target.value)} placeholder={t("spes.admin.schoolPlaceholder")} />
        </label>
      </div>

      {Object.keys(counts).length > 0 ? (
        <div className="spes-queue__chips" role="group" aria-label={t("spes.monitoring.countsLabel")}>
          <span className="spes-queue__chips-label" aria-hidden="true">{t("spes.monitoring.countsLabel")}</span>
          <button
            type="button"
            className={`spes-chip spes-monitor-counts__chip spes-queue__chip${statusFilter === "" ? " is-active" : ""}`}
            aria-pressed={statusFilter === ""}
            onClick={() => onFilter(setStatusFilter)("")}
          >
            {t("spes.monitoring.allStatuses")} · {countTotal}
          </button>
          {COUNT_STATUSES.filter((s) => counts[s]).map((s) => (
            <button
              key={s}
              type="button"
              className={`spes-chip spes-chip--${s} spes-monitor-counts__chip spes-queue__chip${statusFilter === s ? " is-active" : ""}`}
              aria-pressed={statusFilter === s}
              onClick={() => onFilter(setStatusFilter)(statusFilter === s ? "" : s)}
            >
              {t(`spes.status.${s}`)} · {counts[s]}
            </button>
          ))}
        </div>
      ) : null}

      {selected ? (
        <p className="spes-note spes-monitor-note">
          {selected.displayStatus === "results_released"
            ? t("spes.monitoring.releasedNote")
            : t("spes.monitoring.releaseNote")}{" "}
          <Link to="/admin/spes/postings">{t("navbar.spesPostings")}</Link>
        </p>
      ) : null}

      <div className="admin-panel-card spes-queue" ref={cardRef}>
        <div className="admin-card-header spes-queue__head">
          <h2 className="spes-admin__title">{t("spes.admin.queueTitle")}</h2>
          {total > 0 && !loadError ? (
            <p className="spes-queue__summary">
              {showing}
            </p>
          ) : null}
        </div>

        <div className="spes-queue__wrap">
          <table className="spes-queue__table">
            <caption className="ds-sr-only">{t("spes.monitoring.tableCaption", { page, pages: totalPages })}</caption>
            <colgroup>
              <col className="spes-queue__col-applicant" />
              <col className="spes-queue__col-age" />
              <col className="spes-queue__col-school" />
              <col className="spes-queue__col-date" />
              <col className="spes-queue__col-status" />
              <col className="spes-queue__col-action" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{t("spes.admin.colApplicant")}</th>
                <th scope="col">{t("spes.admin.colAge")}</th>
                <th scope="col">{t("spes.admin.colSchool")}</th>
                <th scope="col">{t("spes.admin.colSubmitted")}</th>
                <th scope="col">{t("spes.admin.colStatus")}</th>
                <th scope="col">{t("spes.admin.colAction")}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [0, 1, 2, 3, 4].map((n) => (
                  <tr key={n} className="spes-queue__row spes-queue__row--skeleton" aria-hidden="true">
                    <td colSpan={COLS}>
                      <span className="ds-skeleton spes-queue__skeleton" />
                    </td>
                  </tr>
                ))
              ) : loadError ? (
                <tr className="spes-queue__state-row">
                  <td colSpan={COLS} className="spes-admin__state-cell">
                    <StateBlock
                      kind="error"
                      title={t("spes.admin.loadFailed")}
                      action={<button type="button" className="spes-btn spes-btn--small" onClick={() => loadApplications()}>{t("spes.admin.retry")}</button>}
                    />
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr className="spes-queue__state-row">
                  <td colSpan={COLS} className="spes-admin__state-cell">
                    {filtersActive ? (
                      <StateBlock
                        kind="empty"
                        title={t("spes.monitoring.noMatchTitle")}
                        description={t("spes.monitoring.noMatchBody")}
                        action={<button type="button" className="spes-btn spes-btn--small" onClick={clearFilters}>{t("spes.monitoring.clearFilters")}</button>}
                      />
                    ) : (
                      <StateBlock kind="empty" title={t("spes.monitoring.emptyTitle")} description={t("spes.monitoring.emptyBody")} />
                    )}
                  </td>
                </tr>
              ) : (
                items.map((app) => <QueueRow key={app._id} app={app} t={t} formatDate={formatDate} onReview={setReviewing} />)
              )}
            </tbody>
          </table>
        </div>

        {!loadError ? (
          <Pagination
            idPrefix="spes-queue"
            total={total}
            page={page}
            pageSize={pageSize}
            label={t("pagination.items.applications")}
            disabled={loading}
            scrollTargetRef={cardRef}
            onPageChange={changePage}
            onPageSizeChange={changePageSize}
          />
        ) : null}
      </div>

      {reviewing ? (
        <SpesReviewDrawer app={reviewing} released={reviewingReleased} onClose={() => setReviewing(null)} onSaved={patchItem} />
      ) : null}
    </div>
  );
}

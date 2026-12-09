import { useState, useRef, useEffect } from "react";
import { normalizeApplicationStatus, statusClass } from "../utils/helpers";
import { tierForScore, legacyMatchClassForScore, DIMENSION_LABELS } from "../utils/qualifications";
import { FaStar, FaCheck, FaTimes, FaClock, FaBan, FaEllipsisH, FaCalendarAlt, FaUserCheck } from "react-icons/fa";
import { canEndEmployment, isEmploymentEnded } from "../constants/employmentEnd";
import { canTransition, canonicalStatus, canScheduleInterview, interviewHasPassed, pickableStatuses, STATUS_LABELS } from "../constants/applicationTransitions";
import { useTranslation } from "react-i18next";
import ReportButton from "./ReportButton";
import StateBlock from "./StateBlock";

const getStatusIcon = (status) => {
  switch (normalizeApplicationStatus(status)) {
    case "shortlisted":
      return <FaStar className="status-icon" />;
    case "interview_scheduled":
      return <FaCalendarAlt className="status-icon" />;
    case "interviewed":
      return <FaCheck className="status-icon" />;
    case "approved":
    case "hired":
      return <FaCheck className="status-icon" />;
    case "rejected":
    case "withdrawn":
      return <FaTimes className="status-icon" />;
    case "pending":
    case "under_review":
      return <FaClock className="status-icon" />;
    default:
      return <FaBan className="status-icon" />;
  }
};

// Shares thresholds + label vocabulary (Strong/Good/Partial/Low) with every
// other match badge in the app via tierForScore() — only the CSS class
// family (match-high/match-medium/match-low, defined in
// employer-dashboard.css) stays local to this table's existing markup.
const matchTier = (score) => {
  const t = tierForScore(score);
  return { cls: legacyMatchClassForScore(score), label: t.tier, percent: t.percent };
};

// Turn the matchBreakdown object into a readable hover summary.
const breakdownSummary = (breakdown) => {
  if (!breakdown || typeof breakdown !== "object") return "";
  if (breakdown.ageEligible === false) return "Outside the job's age range";
  const parts = Object.entries(DIMENSION_LABELS)
    .filter(([key]) => typeof breakdown[key] === "number")
    .map(([key, label]) => `${label}: ${Math.round(breakdown[key] * 100)}%`);
  if (breakdown.ageUnknown) parts.push("Age: not on file");
  return parts.join("  •  ");
};

// The literal "how many must-haves does this applicant meet" count, as
// opposed to the fuzzy relevanceScore gauge — null when the job states no
// scoreable requirements at all (nothing to count), distinct from 0/0.
const mustHavesInfo = (checklistMatch) => {
  if (!checklistMatch || !checklistMatch.totalMustHaves) return null;
  const { metMustHaves, totalMustHaves, missingRequired } = checklistMatch;
  return {
    label: `${metMustHaves}/${totalMustHaves}`,
    allMet: metMustHaves === totalMustHaves,
    missingHint: (missingRequired || []).map((q) => q.value).join(", "),
  };
};

function RowMenu({ onEndEmployment, onShortlist, onHire, onReject, onScheduleInterview, scheduleInterviewLabel = "Schedule interview", onMarkInterviewed, onMarkNoShow, onViewProfile, onMessage }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    // Named so the cleanup can remove it (an inline arrow here leaked one
    // capture-phase scroll listener per open).
    const closeOnScroll = () => setOpen(false);
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", closeOnScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", closeOnScroll, true);
    };
  }, [open]);

  const toggle = (e) => {
    if (open) { setOpen(false); return; }
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: Math.max(8, r.right - 176) });
    setOpen(true);
  };

  return (
    <div className="rt-menu" ref={ref}>
      <button
        type="button"
        className="rt-menu-trigger"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="More actions"
        onClick={toggle}
      >
        <FaEllipsisH />
      </button>
      {open && (
        <div className="rt-menu-list rt-menu-floating" role="menu" style={{ top: pos.top, left: pos.left }}>
          {onShortlist && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onShortlist(); }}>
              Shortlist
            </button>
          )}
          {onHire && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onHire(); }}>
              Hire
            </button>
          )}
          {onReject && (
            <button type="button" role="menuitem" className="danger" onClick={() => { setOpen(false); onReject(); }}>
              Reject
            </button>
          )}
          {onEndEmployment && (
            <button type="button" role="menuitem" className="danger" onClick={() => { setOpen(false); onEndEmployment(); }}>
              End employment
            </button>
          )}
          {onScheduleInterview && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onScheduleInterview(); }}>
              {scheduleInterviewLabel}
            </button>
          )}
          {onMarkInterviewed && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onMarkInterviewed(); }}>
              Mark as interviewed
            </button>
          )}
          {onMarkNoShow && (
            <button type="button" role="menuitem" className="danger" onClick={() => { setOpen(false); onMarkNoShow(); }}>
              Mark as no-show
            </button>
          )}
          {(onEndEmployment || onShortlist || onHire || onReject || onScheduleInterview || onMarkInterviewed || onMarkNoShow) && (onViewProfile || onMessage) && <div className="rt-menu-sep" />}
          {onViewProfile && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onViewProfile(); }}>
              View full profile
            </button>
          )}
          {onMessage && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onMessage(); }}>
              Send message
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function RankedApplicantsTable({
  applicants,
  onViewApplicant,
  onMessageApplicant,
  onViewProfile,
  loading = false,
  selectedApplicants = [],
  onSelectApplicant,
  onSelectAll,
  isAllSelected = false,
  onQuickStatusChange,
  onScheduleInterview,
  onMarkNoShow,
  hireBlocked = false,
  onEndEmployment,
  emptyStateMessage = "No applicants yet.",
}) {
  const { t } = useTranslation();
  // When every slot of the job is taken, Hire is not offered any more (the server refuses it too).
  const canHire = (status) => !hireBlocked && canTransition(status, "hired");
  const nextFor = (application) => pickableStatuses(application).filter((value) => !(hireBlocked && value === "hired"));
  // The interview can be marked as held once its time has passed; the no-show reject is for the same moment.
  const canMarkInterviewed = (application) => canonicalStatus(application.status) === "interview_scheduled" && interviewHasPassed(application);

  if (loading) {
    return <StateBlock kind="loading" title={t("employerDashboard.applicants.loadingRanked")} />;
  }

  if (!applicants || applicants.length === 0) {
    return (
      <StateBlock
        kind="empty"
        title={t("employerDashboard.applicants.emptyTitle")}
        description={emptyStateMessage}
      />
    );
  }

  return (
    <div className="ranked-applicants-wrapper">
      <div className="rt-mobile-list">
        {applicants.map((application, index) => {
          const applicant = application.applicant || {};
          const isSelected = selectedApplicants.includes(application._id);
          const tier = matchTier(application.relevanceScore);
          const normalized = normalizeApplicationStatus(application.status);
          const isDisqualified = application.disqualified === "age";
          const matchHint = breakdownSummary(application.matchBreakdown);
          const mustHaves = mustHavesInfo(application.checklistMatch);
          // Promoted out of the hover tooltip (§B.3) — the job constrains
          // age but this applicant has no date of birth on file, so the
          // gate was never actually checked for them. Materially different
          // from "passes" and shouldn't require a hover to discover.
          const ageUnknown = !isDisqualified && Boolean(application.matchBreakdown?.ageUnknown);

          return (
            <article
              key={application._id}
              className={`rt-mobile-card ${isSelected ? "selected" : ""} ${normalized === "pending" ? "is-new" : ""} ${isDisqualified ? "rt-row-dq" : ""}`}
            >
              <div className="rt-mobile-top" onClick={() => onViewApplicant(application)}>
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={(e) => onSelectApplicant(application._id, e.target.checked)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`Select ${applicant.name || "applicant"}`}
                />
                <div className="rt-identity-text">
                  <strong className="rt-name" title={applicant.name || "Unknown"}>
                    {applicant.name || "Unknown"}
                  </strong>
                  <span className="rt-email" title={applicant.email || t("common.noEmailOnFile")}>
                    {applicant.email || t("common.noEmailOnFile")}
                  </span>
                </div>
                {/* Employers can report an applicant account (scam, harassment, fake identity...). */}
                <span className="rt-report" onClick={(e) => e.stopPropagation()}>
                  <ReportButton targetType="user" targetId={applicant._id} variant="icon" label={t("report.applicant.button")} />
                </span>
                {isDisqualified ? (
                  <span className="rt-dq-badge" title="Outside the job's age requirement">
                    <FaBan /> Age
                  </span>
                ) : (
                  <span
                    className={`rt-gauge ${tier.cls}`}
                    style={{ "--pct": tier.percent }}
                    title={matchHint || `${tier.label} match (${tier.percent}%)`}
                  >
                    <span className="rt-gauge-val">{tier.percent}%</span>
                  </span>
                )}
              </div>

              {!isDisqualified && mustHaves && (
                <div
                  className={`rt-mobile-musthaves ${mustHaves.allMet ? "is-met" : "is-partial"}`}
                  title={mustHaves.missingHint ? `Missing: ${mustHaves.missingHint}` : undefined}
                >
                  Must-haves: <strong>{mustHaves.label}</strong>
                </div>
              )}

              {ageUnknown && (
                <div className="rt-age-unknown">
                  Age not on file — not verified against this job's range
                </div>
              )}

              <div className="rt-mobile-status" onClick={(e) => e.stopPropagation()}>
                {onQuickStatusChange && nextFor(application).length > 0 ? (
                  <select
                    className={`rt-status-select status-pill ${statusClass(application.status)} ${application.interview?.scheduledAt ? "has-interview" : ""}`}
                    value={canonicalStatus(application.status)}
                    onChange={(e) => onQuickStatusChange(application._id, e.target.value)}
                    aria-label={`Status for ${applicant.name || "applicant"}`}
                  >
                    {[canonicalStatus(application.status), ...nextFor(application)].map((value) => (
                      <option key={value} value={value}>{STATUS_LABELS[value] || value}</option>
                    ))}
                  </select>
                ) : (
                  <span className={`status-pill ${statusClass(application.status)}`}>
                    {getStatusIcon(application.status)}
                    {isEmploymentEnded(application) ? "employment ended" : normalized.replace(/_/g, " ")}
                  </span>
                )}
                {application.interview?.scheduledAt && (
                  <FaCalendarAlt
                    className="rt-interview-icon"
                    title={`Interview: ${new Date(application.interview.scheduledAt).toLocaleString()}`}
                  />
                )}
              </div>

              <div className="rt-mobile-actions" onClick={(e) => e.stopPropagation()}>
                <button type="button" className="rt-review-btn" onClick={() => onViewApplicant(application)}>
                  Review
                </button>
                {onQuickStatusChange && (
                  <>
                    {canTransition(application.status, "shortlisted") && (
                      <button
                        type="button"
                        className="rt-icon-btn shortlist"
                        title="Shortlist"
                        aria-label="Shortlist applicant"
                        onClick={() => onQuickStatusChange(application._id, "shortlisted")}
                      >
                        <FaStar />
                      </button>
                    )}
                    {onScheduleInterview && canonicalStatus(application.status) === "shortlisted" && (
                      <button
                        type="button"
                        className="rt-icon-btn schedule"
                        title="Schedule interview"
                        aria-label="Schedule interview"
                        onClick={() => onScheduleInterview(application)}
                      >
                        <FaCalendarAlt />
                      </button>
                    )}
                    {canHire(application.status) && (
                      <button
                        type="button"
                        className="rt-icon-btn hire"
                        title="Hire"
                        aria-label="Hire applicant"
                        onClick={() => onQuickStatusChange(application._id, "hired")}
                      >
                        <FaUserCheck />
                      </button>
                    )}
                    {canTransition(application.status, "rejected") && (
                      <button
                        type="button"
                        className="rt-icon-btn reject"
                        title="Reject"
                        aria-label="Reject applicant"
                        onClick={() => onQuickStatusChange(application._id, "rejected")}
                      >
                        <FaTimes />
                      </button>
                    )}
                  </>
                )}
                <RowMenu
                  onEndEmployment={onEndEmployment && canEndEmployment(application) ? () => onEndEmployment(application) : null}
                  onShortlist={onQuickStatusChange && canTransition(application.status, "shortlisted") ? () => onQuickStatusChange(application._id, "shortlisted") : null}
                  onHire={onQuickStatusChange && canHire(application.status) ? () => onQuickStatusChange(application._id, "hired") : null}
                  onReject={onQuickStatusChange && canTransition(application.status, "rejected") ? () => onQuickStatusChange(application._id, "rejected") : null}
                  onScheduleInterview={
                    onScheduleInterview && canScheduleInterview(application.status)
                      ? () => onScheduleInterview(application)
                      : null
                  }
                  scheduleInterviewLabel={application.interview?.scheduledAt ? "Reschedule interview" : "Schedule interview"}
                  onMarkNoShow={
                    onMarkNoShow && canMarkInterviewed(application)
                      ? () => onMarkNoShow(application)
                      : null
                  }
                  onMarkInterviewed={onQuickStatusChange && canMarkInterviewed(application) ? () => onQuickStatusChange(application._id, "interviewed") : null}
                  onViewProfile={onViewProfile ? () => onViewProfile(applicant._id) : null}
                  onMessage={onMessageApplicant ? () => onMessageApplicant(applicant._id) : null}
                />
              </div>
            </article>
          );
        })}
      </div>

      <div className="rt-scroll" role="region" aria-label="Applicants table, scrolls horizontally" tabIndex={0}>
        <table className="rt-table">
          <colgroup>
            <col style={{ width: "40px" }} />
            <col style={{ width: "86px" }} />
            <col style={{ width: "110px" }} />
            <col />
            <col style={{ width: "142px" }} />
            <col style={{ width: "196px" }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="rt-c-check">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={(e) => onSelectAll(e.target.checked, applicants)}
                  aria-label="Select all applicants"
                />
              </th>
              <th scope="col" className="rt-c-match">Match</th>
              <th scope="col" className="rt-c-musthaves">Must-haves</th>
              <th scope="col" className="rt-c-identity">Applicant</th>
              <th scope="col" className="rt-c-status">Status</th>
              <th scope="col" className="rt-c-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            {applicants.map((application, index) => {
              const applicant = application.applicant || {};
              const isSelected = selectedApplicants.includes(application._id);
              const tier = matchTier(application.relevanceScore);
              const normalized = normalizeApplicationStatus(application.status);
              const isDisqualified = application.disqualified === "age";
              const matchHint = breakdownSummary(application.matchBreakdown);
              const mustHaves = mustHavesInfo(application.checklistMatch);
              const ageUnknown = !isDisqualified && Boolean(application.matchBreakdown?.ageUnknown);

              return (
                <tr
                  key={application._id}
                  className={`rt-row ${isSelected ? "selected" : ""} ${normalized === "pending" ? "is-new" : ""} ${isDisqualified ? "rt-row-dq" : ""}`}
                  onClick={() => onViewApplicant(application)}
                >
                  <td className="rt-c-check" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) => onSelectApplicant(application._id, e.target.checked)}
                      aria-label={`Select ${applicant.name || "applicant"}`}
                    />
                  </td>

                  <td className="rt-c-match">
                    {isDisqualified ? (
                      <span className="rt-dq-badge" title="Outside the job's age requirement">
                        <FaBan /> Age
                      </span>
                    ) : (
                      <span
                        className={`rt-gauge ${tier.cls}`}
                        style={{ "--pct": tier.percent }}
                        title={matchHint || `${tier.label} match (${tier.percent}%)`}
                      >
                        <span className="rt-gauge-val">{tier.percent}%</span>
                      </span>
                    )}
                    <span className="rt-rank">#{index + 1}</span>
                  </td>

                  <td className="rt-c-musthaves">
                    {!isDisqualified && mustHaves ? (
                      <span
                        className={`rt-musthaves-badge ${mustHaves.allMet ? "is-met" : "is-partial"}`}
                        title={mustHaves.missingHint ? `Missing: ${mustHaves.missingHint}` : "Meets every required qualification"}
                      >
                        {mustHaves.label}
                      </span>
                    ) : (
                      <span className="rt-musthaves-empty">—</span>
                    )}
                  </td>

                  <td className="rt-c-identity">
                    <div className="rt-identity">
                      <div className="rt-identity-text">
                        <strong className="rt-name" title={applicant.name || "Unknown"}>
                          {applicant.name || "Unknown"}
                        </strong>
                        <span className="rt-email" title={applicant.email || t("common.noEmailOnFile")}>
                          {applicant.email || t("common.noEmailOnFile")}
                        </span>
                        <span className="rt-report" onClick={(e) => e.stopPropagation()}>
                          <ReportButton targetType="user" targetId={applicant._id} variant="icon" label={t("report.applicant.button")} />
                        </span>
                        {ageUnknown && (
                          <span className="rt-age-unknown">
                            Age not on file — not verified against this job's range
                          </span>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="rt-c-status" onClick={(e) => e.stopPropagation()}>
                    <span className={`rt-status-wrap ${statusClass(application.status)}`}>
                      {onQuickStatusChange && nextFor(application).length > 0 ? (
                        <select
                          className={`rt-status-select status-pill ${statusClass(application.status)} ${application.interview?.scheduledAt ? "has-interview" : ""}`}
                          value={canonicalStatus(application.status)}
                          onChange={(e) => onQuickStatusChange(application._id, e.target.value)}
                          aria-label={`Status for ${applicant.name || "applicant"}`}
                        >
                          {[canonicalStatus(application.status), ...nextFor(application)].map((value) => (
                            <option key={value} value={value}>{STATUS_LABELS[value] || value}</option>
                          ))}
                        </select>
                      ) : (
                        <span className={`status-pill ${statusClass(application.status)}`}>
                          {getStatusIcon(application.status)}
                          {isEmploymentEnded(application) ? "employment ended" : normalized.replace(/_/g, " ")}
                          {application.interview?.scheduledAt && (
                            <FaCalendarAlt
                              className="rt-interview-icon rt-interview-icon-inline"
                              title={`Interview: ${new Date(application.interview.scheduledAt).toLocaleString()}`}
                            />
                          )}
                        </span>
                      )}
                      {onQuickStatusChange && application.interview?.scheduledAt && (
                        <FaCalendarAlt
                          className="rt-interview-icon rt-interview-icon-overlay"
                          title={`Interview: ${new Date(application.interview.scheduledAt).toLocaleString()}`}
                        />
                      )}
                    </span>
                  </td>

                  <td className="rt-c-actions" onClick={(e) => e.stopPropagation()}>
                    <div className="rt-actions">
                      <button
                        type="button"
                        className="rt-review-btn"
                        onClick={() => onViewApplicant(application)}
                      >
                        Review
                      </button>
                      {onQuickStatusChange && (
                        <>
                          {canTransition(application.status, "shortlisted") && (
                            <button
                              type="button"
                              className="rt-icon-btn shortlist"
                              title="Shortlist"
                              aria-label="Shortlist applicant"
                              onClick={() => onQuickStatusChange(application._id, "shortlisted")}
                            >
                              <FaStar />
                            </button>
                          )}
                          {onScheduleInterview && canonicalStatus(application.status) === "shortlisted" && (
                            <button
                              type="button"
                              className="rt-icon-btn schedule"
                              title="Schedule interview"
                              aria-label="Schedule interview"
                              onClick={() => onScheduleInterview(application)}
                            >
                              <FaCalendarAlt />
                            </button>
                          )}
                          {canHire(application.status) && (
                            <button
                              type="button"
                              className="rt-icon-btn hire"
                              title="Hire"
                              aria-label="Hire applicant"
                              onClick={() => onQuickStatusChange(application._id, "hired")}
                            >
                              <FaUserCheck />
                            </button>
                          )}
                          {canTransition(application.status, "rejected") && (
                            <button
                              type="button"
                              className="rt-icon-btn reject"
                              title="Reject"
                              aria-label="Reject applicant"
                              onClick={() => onQuickStatusChange(application._id, "rejected")}
                            >
                              <FaTimes />
                            </button>
                          )}
                        </>
                      )}
                      <RowMenu
                  onEndEmployment={onEndEmployment && canEndEmployment(application) ? () => onEndEmployment(application) : null}
                        onShortlist={onQuickStatusChange && canTransition(application.status, "shortlisted") ? () => onQuickStatusChange(application._id, "shortlisted") : null}
                        onHire={onQuickStatusChange && canHire(application.status) ? () => onQuickStatusChange(application._id, "hired") : null}
                        onReject={onQuickStatusChange && canTransition(application.status, "rejected") ? () => onQuickStatusChange(application._id, "rejected") : null}
                        onScheduleInterview={
                          onScheduleInterview && canScheduleInterview(application.status)
                            ? () => onScheduleInterview(application)
                            : null
                        }
                        scheduleInterviewLabel={application.interview?.scheduledAt ? "Reschedule interview" : "Schedule interview"}
                        onMarkNoShow={
                          onMarkNoShow && canMarkInterviewed(application)
                            ? () => onMarkNoShow(application)
                            : null
                        }
                        onMarkInterviewed={onQuickStatusChange && canMarkInterviewed(application) ? () => onQuickStatusChange(application._id, "interviewed") : null}
                        onViewProfile={onViewProfile ? () => onViewProfile(applicant._id) : null}
                        onMessage={onMessageApplicant ? () => onMessageApplicant(applicant._id) : null}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

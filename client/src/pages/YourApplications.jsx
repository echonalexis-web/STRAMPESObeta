import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { jobAPI, displayFileName } from "../services/api";
import EmployerAvatar from "../components/EmployerAvatar";
import StateBlock from "../components/StateBlock";
import Pagination from "../components/Pagination";
import ApplicationCardCompact from "../components/ApplicationCardCompact";
import EndEmploymentDialog from "../components/EndEmploymentDialog";
import { canEndEmployment, isEmploymentEnded } from "../constants/employmentEnd";
import useMediaQuery from "../hooks/useMediaQuery";
import { WITHDRAWAL_REASONS, OTHER_REASON, REASON_OTHER_MAX, HIRED_ELSEWHERE_REASON } from "../constants/applicationReasons";
import "../styles/reason-picker.css";
import "../styles/jobboard.css";
import { FaExclamationTriangle, FaRegEye, FaPen, FaTrashAlt, FaCalendarAlt, FaVideo, FaMapMarkerAlt } from "react-icons/fa";

const PAGE_SIZES = [10, 25, 50];
const DEFAULT_PAGE_SIZE = 10;
// Phones: a fixed 8 cards per page; there is no rows-per-page control there, and a size picked on a wide
// screen never carries over.
const PHONE_PAGE_SIZE = 8;

const formatDate = (date) => {
  if (!date) return "N/A";
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

// "Dec 7", with the year only when it is not this year.
const formatAppliedShort = (date) => {
  if (!date) return "N/A";
  const d = new Date(date);
  const options = d.getFullYear() === new Date().getFullYear() ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" };
  return d.toLocaleDateString("en-US", options);
};

const formatDateTime = (date) => {
  if (!date) return "N/A";
  return new Date(date).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const locationLine = (address) => {
  if (!address) return "Location not specified";
  const parts = String(address).split(", ").filter(Boolean);
  return parts.length > 2 ? parts.slice(1).join(", ") : address;
};

const STATUS_META = {
  pending:      { label: "Pending",      tone: "pending" },
  applied:      { label: "Pending",      tone: "pending" },
  // "reviewed" tolerated here for any row not yet migrated by
  // server/scripts/migrateApplicationStatuses.js.
  reviewed:     { label: "Under Review", tone: "under-review" },
  under_review: { label: "Under Review", tone: "under-review" },
  shortlisted:  { label: "Shortlisted",  tone: "shortlisted" },
  interview_scheduled: { label: "Interview scheduled", tone: "shortlisted" },
  interviewed:  { label: "Interviewed",  tone: "shortlisted" },
  approved:     { label: "Approved",     tone: "approved" },
  accepted:     { label: "Accepted",     tone: "accepted" },
  hired:        { label: "Hired",        tone: "accepted" },
  rejected:     { label: "Not selected", tone: "rejected" },
  withdrawn:    { label: "Withdrawn",    tone: "withdrawn" },
};

const statusMeta = (status) =>
  STATUS_META[String(status || "").toLowerCase()] || { label: status || "Pending", tone: "pending" };

const TABS = [
  { key: "all", label: "All", match: () => true },
  { key: "pending", label: "Pending", match: (s) => s === "pending" || s === "applied" },
  { key: "under_review", label: "Under Review", match: (s) => s === "under_review" || s === "reviewed" },
  { key: "shortlisted", label: "Shortlisted", match: (s) => s === "shortlisted" },
  { key: "interview", label: "Interview", match: (s) => s === "interview_scheduled" || s === "interviewed" },
  { key: "approved", label: "Approved", match: (s) => s === "approved" },
  { key: "accepted", label: "Accepted", match: (s) => s === "accepted" || s === "hired" },
  { key: "rejected", label: "Rejected", match: (s) => s === "rejected" },
  { key: "withdrawn", label: "Withdrawn", match: (s) => s === "withdrawn" },
];

export default function YourApplications() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [visible, setVisible] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [page, setPage] = useState(1);
  const [chosenPageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const isPhone = useMediaQuery("(max-width: 767px)");
  const pageSize = isPhone ? PHONE_PAGE_SIZE : chosenPageSize;
  const listRef = useRef(null);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState({});
  const [hasAnyApplications, setHasAnyApplications] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  // "I'm no longer employed here" on a hired application: the application being ended.
  const [endingFor, setEndingFor] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  // Optional preset reason for withdrawing (revision item 8); cleared whenever the dialog closes.
  const [withdrawReason, setWithdrawReason] = useState("");
  const [withdrawReasonOther, setWithdrawReasonOther] = useState("");
  useEffect(() => {
    if (!confirmDeleteId) {
      setWithdrawReason("");
      setWithdrawReasonOther("");
    }
  }, [confirmDeleteId]);
  const [toastMessage, setToastMessage] = useState(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    let isCurrent = true;

    const fetchApplications = async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await jobAPI.getMyApplications({
          page,
          limit: pageSize,
          status: activeTab,
        });
        if (!isCurrent) return;
        setVisible(Array.isArray(data?.items) ? data.items : []);
        setTotalPages(Math.max(Number(data?.totalPages) || 1, 1));
        setCounts(data?.counts || {});
        setHasAnyApplications((Number(data?.counts?.all) || 0) > 0);
      } catch (err) {
        if (!isCurrent) return;
        setError(err.response?.data?.message || "Failed to load your applications");
        setVisible([]);
        setTotalPages(1);
      } finally {
        if (isCurrent) setLoading(false);
      }
    };

    fetchApplications();
    return () => {
      isCurrent = false;
    };
  }, [page, pageSize, activeTab, refreshToken]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const safePage = Math.min(page, totalPages);

  const handleConfirmWithdraw = async () => {
    if (!confirmDeleteId) return;
    if (withdrawReason === OTHER_REASON && !withdrawReasonOther.trim()) {
      setToastMessage("Please describe your reason for withdrawing.");
      return;
    }
    setIsDeleting(true);
    try {
      await jobAPI.deleteApplication(confirmDeleteId, withdrawReason
        ? { withdrawalReason: withdrawReason, withdrawalReasonOther: withdrawReason === OTHER_REASON ? withdrawReasonOther.trim() : "" }
        : undefined);
      setToastMessage("Application withdrawn.");
      setConfirmDeleteId(null);
      setRefreshToken((token) => token + 1);
    } catch (err) {
      setToastMessage(err.response?.data?.message || "Failed to withdraw application.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="jobboard-container ya-page" ref={listRef}>
      <section className="jobboard-hero jobboard-hero--slim jobboard-hero--noimage">
        <div className="jobboard-hero-content">
          <h1>Your Applications</h1>
          <p>Track every job you have applied to and pick up where you left off.</p>
        </div>
      </section>

      <div className="jobboard-content">
        <div className="app-status-tabs" role="tablist" aria-label="Filter applications by status">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className={`app-tab ${activeTab === tab.key ? "is-active" : ""}`}
              onClick={() => {
                setActiveTab(tab.key);
                setPage(1);
              }}
            >
              {tab.label}<span className="app-tab-n">{counts[tab.key] ?? 0}</span>
            </button>
          ))}
        </div>

        <div className="app-status-select-wrap">
          <select
            className="app-status-select"
            value={activeTab}
            onChange={(event) => {
              setActiveTab(event.target.value);
              setPage(1);
            }}
            aria-label="Filter applications by status"
          >
            {TABS.map((tab) => (
              <option key={tab.key} value={tab.key}>
                {tab.label} ({counts[tab.key] ?? 0})
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <StateBlock kind="loading" title={t("applications.loading")} />
        ) : !hasAnyApplications && !error ? (
          <StateBlock
            kind="empty"
            title={t("applications.emptyTitle")}
            description={t("applications.emptyBody")}
            action={
              <button type="button" className="ds-btn ds-btn--primary" onClick={() => navigate("/jobs")}>
                {t("applications.browseJobs")}
              </button>
            }
          />
        ) : (
          <>
            {error ? (
              <StateBlock kind="error" title={t("applications.errorTitle")} description={error} />
            ) : visible.length === 0 ? (
              <StateBlock kind="empty" title={t("applications.filterEmptyTitle")} description={t("applications.filterEmptyBody")} />
            ) : (
              <div className="applications-list">
                {visible.map((application) => {
                  const job = application.vacancy || {};
                  const employer = job.employer || {};
                  const meta = isEmploymentEnded(application) ? { label: "Employment ended", tone: "withdrawn" } : statusMeta(application.status);
                  const jobId = job._id;
                  const status = String(application.status || "").toLowerCase();

                  if (isPhone) {
                    return (
                      <ApplicationCardCompact
                        key={application._id}
                        application={application}
                        meta={meta}
                        title={job.title || "Untitled position"}
                        company={employer.companyName || employer.name || "Unknown employer"}
                        location={locationLine(job.location)}
                        appliedLabel={`Applied ${formatAppliedShort(application.appliedAt)}`}
                        unavailableLabel={t("applications.noLongerAvailable")}
                        canEdit={Boolean(jobId) && status !== "withdrawn"}
                        canWithdraw={!["withdrawn", "hired"].includes(status)}
                        canEnd={canEndEmployment(application)}
                        onEnd={() => setEndingFor(application)}
                        onEdit={() => jobId && navigate(`/jobs/${jobId}/apply?mode=edit`)}
                        onWithdraw={() => setConfirmDeleteId(application._id)}
                      >
                        {status === "withdrawn" && application.withdrawalReason === HIRED_ELSEWHERE_REASON ? (
                          <p className="app-row-metaline">Withdrawn automatically: you were hired for another job.</p>
                        ) : null}
                        {application.interview?.scheduledAt ? (
                          <div className="app-interview-card">
                            <div className="app-interview-card-title">
                              <FaCalendarAlt /> Interview {application.interview.mode === "online" ? "(Online)" : "(Onsite)"}
                            </div>
                            <div className="app-interview-card-row">{formatDateTime(application.interview.scheduledAt)}</div>
                          </div>
                        ) : null}
                      </ApplicationCardCompact>
                    );
                  }

                  return (
                    <div key={application._id} className="app-row">
                      <EmployerAvatar employer={employer} className="app-row-logo" />

                      <div className="app-row-main">
                        <div className="app-row-main-top">
                          <button
                            type="button"
                            className="app-row-title"
                            onClick={() => jobId && navigate(`/jobs/${jobId}`)}
                            disabled={!jobId || job.employerUnavailable}
                          >
                            {job.title || "Untitled position"}
                          </button>
                          <span className={`status-pill tone-${meta.tone}`}>{meta.label}</span>
                          {job.employerUnavailable && (
                            <span className="status-pill tone-withdrawn">{t("applications.noLongerAvailable")}</span>
                          )}
                        </div>
                        <div className="app-row-sub">
                          {(employer.companyName || employer.name || "Unknown employer")}
                          {" · "}
                          {locationLine(job.location)}
                        </div>
                        {String(application.status).toLowerCase() === "rejected" && application.rejectionReason && (
                          <div className="app-row-metaline">
                            Reason: {application.rejectionReason === "Other" ? application.rejectionReasonOther : application.rejectionReason}
                          </div>
                        )}
                        {String(application.status).toLowerCase() === "withdrawn" && application.withdrawalReason === HIRED_ELSEWHERE_REASON && (
                          <div className="app-row-metaline">Withdrawn automatically: you were hired for another job.</div>
                        )}
                        <div className="app-row-metaline">
                          Applied {formatDate(application.appliedAt)}
                          {application.resume ? ` · résumé ${displayFileName(application.resume)}` : ""}
                        </div>

                        {application.interview?.scheduledAt && (
                          <div className="app-interview-card">
                            <div className="app-interview-card-title">
                              <FaCalendarAlt /> Interview {application.interview.mode === "online" ? "(Online)" : "(Onsite)"}
                            </div>
                            <div className="app-interview-card-row">
                              {formatDateTime(application.interview.scheduledAt)}
                            </div>
                            <div className="app-interview-card-row">
                              {application.interview.mode === "online" ? <FaVideo /> : <FaMapMarkerAlt />}
                              {application.interview.mode === "online" ? (
                                <a href={application.interview.location} target="_blank" rel="noreferrer">
                                  {application.interview.location}
                                </a>
                              ) : (
                                <span>{application.interview.location}</span>
                              )}
                            </div>
                            {application.interview.notes && (
                              <div className="app-interview-card-notes">{application.interview.notes}</div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="app-row-actions">
                        <button
                          type="button"
                          className="app-act app-act-view"
                          onClick={() => jobId && navigate(`/jobs/${jobId}`)}
                          disabled={!jobId}
                        >
                          <FaRegEye /> View
                        </button>
                        {application.status !== "withdrawn" && (
                        <button
                          type="button"
                          className="app-act app-act-edit"
                          onClick={() => jobId && navigate(`/jobs/${jobId}/apply?mode=edit`)}
                          disabled={!jobId}
                        >
                          <FaPen /> Edit
                        </button>
                        )}
                        {canEndEmployment(application) && (
                        <button
                          type="button"
                          className="app-act app-act-withdraw"
                          onClick={() => setEndingFor(application)}
                        >
                          <FaTrashAlt /> End employment
                        </button>
                        )}
                        {!["withdrawn", "hired"].includes(String(application.status || "").toLowerCase()) && (
                        <button
                          type="button"
                          className="app-act app-act-withdraw"
                          onClick={() => setConfirmDeleteId(application._id)}
                        >
                          <FaTrashAlt /> Withdraw
                        </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        <Pagination
          variant="card"
          idPrefix="apps-pager"
          total={Number(counts[activeTab]) || 0}
          page={safePage}
          pageSize={pageSize}
          pageSizes={PAGE_SIZES}
          disabled={loading}
          label={t("pagination.items.applications")}
          scrollTargetRef={listRef}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>

      {endingFor && (
        <EndEmploymentDialog
          title="I'm no longer employed here"
          intro={`Mark your employment as ${endingFor.vacancy?.title || "this job"} as ended. The employer is told, and you can apply to other jobs again.`}
          confirmLabel="Confirm"
          onConfirm={async (body) => {
            await jobAPI.endMyEmployment(endingFor._id, body);
            setEndingFor(null);
            setToastMessage("Employment marked as ended.");
            setRefreshToken((n) => n + 1);
          }}
          onClose={() => setEndingFor(null)}
        />
      )}

      {toastMessage && (
        <div className="app-toast app-toast--success" role="status" aria-live="polite">{toastMessage}</div>
      )}

      {confirmDeleteId && (
        <div className="modal-overlay" onClick={() => !isDeleting && setConfirmDeleteId(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon modal-icon-warning"><FaExclamationTriangle /></div>
            <h2>Withdraw application?</h2>
            <p>This removes your application for this job. You can apply again while the vacancy is open.</p>
            <div className="reject-reason-field">
              <label htmlFor="withdrawReason">Reason for withdrawing (optional)</label>
              <select id="withdrawReason" value={withdrawReason} onChange={(e) => setWithdrawReason(e.target.value)} disabled={isDeleting}>
                <option value="">No reason given</option>
                {WITHDRAWAL_REASONS.map((reason) => (
                  <option key={reason} value={reason}>{reason}</option>
                ))}
              </select>
              {withdrawReason === OTHER_REASON && (
                <input
                  type="text"
                  value={withdrawReasonOther}
                  maxLength={REASON_OTHER_MAX}
                  placeholder="Describe your reason"
                  aria-label="Describe your reason for withdrawing"
                  onChange={(e) => setWithdrawReasonOther(e.target.value)}
                  disabled={isDeleting}
                />
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmDeleteId(null)} disabled={isDeleting}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmWithdraw} disabled={isDeleting}>
                {isDeleting ? "Withdrawing…" : "Withdraw"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

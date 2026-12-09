import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, MapPin, ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";

// Applicants tab, detail view header: back to the job list (with the prev/next
// job arrows on the same row), then which job this is and its funnel. Focus
// moves to the heading whenever a (different) job opens so keyboard and
// screen-reader users land on the new context.
export default function ApplicantsJobHeader({ job, funnel, status, onBack, onStep, canStep, statusFilter, onStatusFilter, filterOptions }) {
  const { t } = useTranslation();
  const headingRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [job._id]);

  return (
    <header className="apj-head">
      <div className="apj-head__bar">
        <button
          type="button"
          className="apj-back"
          onClick={onBack}
          aria-label={t("employerDashboard.applicants.backToJobsLabel")}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {t("employerDashboard.applicants.backToJobs")}
        </button>
        {canStep && (
          <div className="apj-head__nav">
            <button type="button" onClick={() => onStep(-1)} aria-label={t("employerDashboard.applicants.prevJob")}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => onStep(1)} aria-label={t("employerDashboard.applicants.nextJob")}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div className="apj-head__titleRow">
        <h2 className="apj-head__title" tabIndex={-1} ref={headingRef}>{job.title}</h2>
        <span className={`status-pill ${status.pillClass}`}>{status.label}</span>
        {filterOptions?.length > 0 && (
          <label className="apj-head__filter">
            <span className="apj-head__filterLabel">Status</span>
            <select
              className="apj-head__select"
              value={statusFilter}
              onChange={(event) => onStatusFilter(event.target.value)}
              aria-label="Filter applicants by status"
            >
              {filterOptions.map((option) => (
                <option key={option.key} value={option.key}>{option.label} ({option.count})</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <p className="apj-head__meta">
        <span className="apj-head__loc">
          <MapPin size={16} aria-hidden="true" />
          <span>{status.location}</span>
        </span>
        <span className="apj-head__summary">
          {t("employerDashboard.applicants.summary", {
            total: funnel.total,
            shortlisted: funnel.shortlisted,
            hired: funnel.hired,
          })}
        </span>
      </p>
    </header>
  );
}

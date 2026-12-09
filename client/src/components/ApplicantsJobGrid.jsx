import { useRef } from "react";
import { MapPin, Plus, Search, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import StateBlock from "./StateBlock";
import Pagination from "./Pagination";

// Applicants tab, list view: the employer's jobs as cards (same .ed-vac card
// and 2-column grid as Job Postings). Opening a card is the only way into a
// job's applicants; the parent owns the URL. The whole card is the click
// target, and its "View applicants" button is the keyboard stop (Enter/Space
// click it, the click bubbles to the card), so there is one handler and no
// nested interactive roles.
export default function ApplicantsJobGrid({
  jobs,
  totalJobs,
  funnelFor,
  statusFor,
  loading,
  search,
  onSearch,
  sort,
  onSort,
  onOpen,
  onPostJob,
  pager,
}) {
  const { t } = useTranslation();
  const listRef = useRef(null);
  // The shared pager, always shown: while loading, with no jobs, with no match, with one page or many.
  const pagination = (
    <Pagination
      variant="card"
      idPrefix="applicant-jobs"
      {...pager}
      disabled={loading}
      label={t("pagination.items.jobs")}
      scrollTargetRef={listRef}
    />
  );

  const toolbar = (
    <div className="panel-header-row emp-panel-head">
      <h2>{t("employerDashboard.tabs.applicants")}</h2>
      <div className="emp-panel-tools">
        <div className="emp-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="text"
            placeholder={t("employerDashboard.applicants.searchPlaceholder")}
            aria-label={t("employerDashboard.applicants.searchLabel")}
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
          {search && (
            <button type="button" onClick={() => onSearch("")} aria-label={t("employerDashboard.applicants.clearSearch")}>×</button>
          )}
        </div>
        <select
          className="emp-select"
          value={sort}
          onChange={(e) => onSort(e.target.value)}
          aria-label={t("employerDashboard.applicants.sortLabel")}
        >
          <option value="attention">{t("employerDashboard.applicants.sortAttention")}</option>
          <option value="newest">{t("employerDashboard.applicants.sortNewest")}</option>
          <option value="oldest">{t("employerDashboard.applicants.sortOldest")}</option>
          <option value="applicants">{t("employerDashboard.applicants.sortMost")}</option>
        </select>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="employer-tab-panel" ref={listRef}>
        {toolbar}
        <ul className="ed-vac-grid" aria-busy="true" aria-label={t("employerDashboard.applicants.loadingJobs")}>
          {[0, 1, 2, 3].map((n) => (
            <li key={n} className="ed-vac ed-vac--skeleton" aria-hidden="true">
              <span className="ds-skeleton ed-vac__sk-title" />
              <span className="ds-skeleton ed-vac__sk-line" />
              <span className="ds-skeleton ed-vac__sk-block" />
            </li>
          ))}
        </ul>
        {pagination}
      </div>
    );
  }

  if (!totalJobs) {
    return (
      <div className="employer-tab-panel">
        <StateBlock
          kind="empty"
          title={t("employerDashboard.applicants.noPostingsTitle")}
          description={t("employerDashboard.applicants.noPostingsBody")}
          action={
            <button type="button" className="ds-btn ds-btn--primary" onClick={onPostJob}>
              <Plus size={18} aria-hidden="true" />
              {t("employerDashboard.applicants.postJob")}
            </button>
          }
        />
        {pagination}
      </div>
    );
  }

  return (
    <div className="employer-tab-panel" ref={listRef}>
      {toolbar}
      {!jobs.length ? (
        <StateBlock
          kind="empty"
          title={t("employerDashboard.applicants.noMatchTitle")}
          description={t("employerDashboard.applicants.noMatchBody")}
        />
      ) : (
        <ul className="ed-vac-grid" aria-label={t("employerDashboard.applicants.listLabel")}>
          {jobs.map((job) => {
            const f = funnelFor(job._id);
            const status = statusFor(job, f);
            const slotPct = job.slots ? Math.min(100, Math.round((f.hired / job.slots) * 100)) : 0;
            return (
              <li
                key={job._id}
                className={`ed-vac ed-vac--link ${f.total === 0 ? "is-quiet" : ""}`}
                onClick={() => onOpen(job._id)}
              >
                <div className="ed-vac__head">
                  <div className="ed-vac__titles">
                    <h3 className="ed-vac__title">{job.title}</h3>
                    <p className="ed-vac__loc">
                      <MapPin size={16} aria-hidden="true" />
                      <span>{status.location}</span>
                    </p>
                  </div>
                  <span className={`status-pill ${status.pillClass}`}>{status.label}</span>
                </div>

                <dl className="ed-vac__stats ed-vac__stats--two">
                  <div className="ed-vac__stat">
                    <dt>{t("employerDashboard.jobs.statApplicants")}</dt>
                    <dd>{f.total}</dd>
                  </div>
                  <div className={`ed-vac__stat ${f.new > 0 ? "is-new" : ""}`}>
                    <dt>{t("employerDashboard.jobs.statNew")}</dt>
                    <dd>{f.new}</dd>
                  </div>
                </dl>

                {f.total === 0 ? (
                  <p className="ed-vac__none">{t("employerDashboard.applicants.noApplicantsYet")}</p>
                ) : (
                  <p className="ed-vac__mix">
                    <span>{f.new} {t("employerDashboard.applicants.statPending")}</span>
                    <span>{f.shortlisted} {t("employerDashboard.applicants.statShortlisted")}</span>
                    <span>{f.hired} {t("employerDashboard.applicants.statHired")}</span>
                  </p>
                )}

                {job.slots ? (
                  <div className="ed-vac__slots">
                    <div className="ds-progress" aria-hidden="true">
                      <span className="ds-progress__bar" style={{ "--ds-progress": `${slotPct}%` }} />
                    </div>
                    <p className="ed-vac__slot-line">
                      {t("employerDashboard.jobs.slotsFilled", { hired: f.hired, count: job.slots })}
                    </p>
                  </div>
                ) : null}

                <div className="ed-vac__foot">
                  <button
                    type="button"
                    className="ds-btn ds-btn--secondary ed-vac__manage"
                    aria-label={t("employerDashboard.applicants.openJob", { title: job.title })}
                  >
                    <Users size={16} aria-hidden="true" />
                    {t("employerDashboard.applicants.viewApplicants")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {pagination}
    </div>
  );
}

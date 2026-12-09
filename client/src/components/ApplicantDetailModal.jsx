import { useEffect, useId, useMemo, useRef } from "react";
import {
  FaAddressCard,
  FaBriefcase,
  FaCalendarAlt,
  FaClipboardCheck,
  FaDownload,
  FaEye,
  FaFileAlt,
  FaGraduationCap,
  FaStar,
  FaTimes,
  FaTools,
} from "react-icons/fa";
import MatchBreakdownPanel from "./MatchBreakdownPanel";
import SecureFileLink from "./SecureFileLink";
import { formatPhoneDisplay } from "../utils/phoneIntl";
import { totalExperienceMonths, formatExperience } from "../utils/workExperience";
import { canonicalStatus, canScheduleInterview, pickableStatuses, STATUS_LABELS } from "../constants/applicationTransitions";
import { formatGraduated } from "../utils/graduated";
import "../styles/applicant-detail-modal.css";

const getInitials = (name) => {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

// Work-history dates are stored as "YYYY-MM" or "YYYY-MM-DD"; anything else is shown as typed.
const formatMonthYear = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
};

const statusLabel = (value) => {
  const status = canonicalStatus(value);
  if (STATUS_LABELS[status]) return STATUS_LABELS[status];
  const text = status.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// What the employer can do next from each status.
const STATUS_HINTS = {
  pending: "This application has not been opened yet.",
  under_review: "Next step: shortlist or reject this applicant.",
  shortlisted: "Next step: schedule an interview, or reject this applicant.",
  interview_scheduled: "After the interview takes place, mark the applicant as interviewed.",
  interviewed: "Next step: hire or reject this applicant.",
  hired: "This is final. Only the note can still change.",
  rejected: "This is final. Only the note can still change.",
};

const cleanList = (value) =>
  (Array.isArray(value) ? value : [])
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);

const Section = ({ icon, title, children }) => (
  <section className="apm-section">
    <div className="apm-section-head">
      <span className="apm-ico" aria-hidden="true">{icon}</span>
      <h3>{title}</h3>
    </div>
    {children}
  </section>
);

const Row = ({ label, children, href }) => {
  const filled = children !== undefined && children !== null && children !== "";
  return (
    <div className="apm-row">
      <dt>{label}</dt>
      <dd className={filled ? "" : "is-empty"}>
        {filled ? (href ? <a href={href}>{children}</a> : children) : "Not provided"}
      </dd>
    </div>
  );
};

/**
 * The employer's view of one application: the applicant's profile as the employer is allowed to see
 * it, with the status controls beside it (below it on a phone, where it opens as a bottom sheet).
 */
export default function ApplicantDetailModal({
  application,
  status,
  onStatusChange,
  note,
  onNoteChange,
  saving = false,
  hireBlocked = false,
  onSave,
  onClose,
  onViewResume,
  onScheduleInterview,
}) {
  const dialogRef = useRef(null);
  const uid = useId();
  const titleId = `${uid}-title`;
  const statusId = `${uid}-status`;
  const noteId = `${uid}-note`;

  const applicant = application?.applicant || {};
  const profile = applicant.profile || {};
  const current = canonicalStatus(application?.status);

  // Skills live on the jobseeker profile; the account field is the older copy. Show both, once each.
  const skills = useMemo(() => {
    const seen = new Set();
    return [...cleanList(profile.skills), ...cleanList(applicant.skills)].filter((skill) => {
      const key = skill.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [profile.skills, applicant.skills]);

  const workHistory = useMemo(
    () => (Array.isArray(profile.workHistory) ? profile.workHistory.filter((job) => job && (job.position || job.companyName)) : []),
    [profile.workHistory]
  );
  const totalExperience = formatExperience(totalExperienceMonths(workHistory));

  const schoolName = /^others?$/i.test(String(profile.schoolAttended || "").trim())
    ? profile.schoolAttendedOther || profile.schoolAttended
    : profile.schoolAttended || profile.schoolAttendedOther;
  const hasEducation = Boolean(applicant.educationalAttainment || profile.course || schoolName);

  const statusOptions = [current, ...pickableStatuses(application).filter((value) => !(hireBlocked && value === "hired"))];
  const phone = formatPhoneDisplay(applicant.phone);
  const address = applicant.address;
  const appliedOn = formatDate(application?.createdAt || application?.appliedAt);
  const position = application?.vacancy?.title || "Applied position";
  const hint = STATUS_HINTS[current];
  const interviewAt = application?.interview?.scheduledAt ? new Date(application.interview.scheduledAt) : null;
  const interviewLabel = interviewAt && !Number.isNaN(interviewAt.getTime())
    ? interviewAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })
    : "";
  const hasDocuments = Boolean(application?.resume || application?.coverLetter || application?.coverLetterFile);
  const checklist = application?.checklistMatch;

  // Keep the page behind from scrolling, close on Escape and hand focus back when the modal goes.
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || saving) return;
      // The reject dialog and the resume viewer open on top of this modal; Escape belongs to them first.
      if (document.querySelector(".modal-overlay")) return;
      onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  return (
    <div className="apm-overlay" onClick={() => { if (!saving) onClose(); }}>
      <div
        ref={dialogRef}
        className="apm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="apm-close" onClick={onClose} disabled={saving} aria-label="Close applicant details">
          <FaTimes aria-hidden="true" />
        </button>

        <div className="apm-scroll">
          <header className="apm-hero">
            <div className="apm-hero-row">
              <span className="apm-avatar" aria-hidden="true">
                {applicant.profileImage ? <img src={applicant.profileImage} alt="" /> : getInitials(applicant.name)}
              </span>
              <div className="apm-hero-main">
                <h2 id={titleId}>{applicant.name || "Applicant"}</h2>
                <p className="apm-position">
                  <FaBriefcase aria-hidden="true" /> {position}
                </p>
                <div className="apm-badges">
                  <span className={`apm-status apm-status--${current}`}>{statusLabel(application?.status)}</span>
                  {appliedOn ? <span className="apm-chip">Applied {appliedOn}</span> : null}
                </div>
              </div>
            </div>
          </header>

          <div className="apm-body">
            <aside className="apm-side" aria-label="Application status">
              <div className="apm-side-card">
                <h3 className="apm-side-title">
                  <span className="apm-ico" aria-hidden="true"><FaClipboardCheck /></span>
                  Application status
                </h3>

                <div className="apm-field">
                  <label htmlFor={statusId}>Current status</label>
                  <select
                    id={statusId}
                    className={`apm-select apm-select--${status}`}
                    value={status}
                    onChange={(event) => onStatusChange(event.target.value)}
                    disabled={saving}
                  >
                    {statusOptions.map((value) => (
                      <option key={value} value={value}>{STATUS_LABELS[value] || value}</option>
                    ))}
                  </select>
                  {hint ? <p className="apm-hint">{hint}</p> : null}
                  {hireBlocked && current === "interviewed" ? (
                    <p className="apm-hint apm-hint--warn">All slots for this job are filled, so hiring is unavailable.</p>
                  ) : null}
                </div>

                {onScheduleInterview && canScheduleInterview(application?.status) ? (
                  <div className="apm-field">
                    {current === "interview_scheduled" && interviewLabel ? (
                      <p className="apm-plain"><strong>Interview:</strong> {interviewLabel}</p>
                    ) : null}
                    <button type="button" className="apm-btn apm-btn--ghost apm-btn--block" onClick={() => onScheduleInterview(application)} disabled={saving}>
                      <FaCalendarAlt aria-hidden="true" /> {current === "interview_scheduled" ? "Reschedule interview" : "Schedule interview"}
                    </button>
                  </div>
                ) : null}

                {application?.withdrawalReason ? (
                  <div className="apm-field">
                    <span className="apm-label">Reason for withdrawing</span>
                    <p className="apm-plain">
                      {application.withdrawalReason === "Other" ? application.withdrawalReasonOther : application.withdrawalReason}
                    </p>
                  </div>
                ) : null}

                <div className="apm-field">
                  <label htmlFor={noteId}>Note to applicant</label>
                  <textarea
                    id={noteId}
                    rows={4}
                    value={note}
                    onChange={(event) => onNoteChange(event.target.value)}
                    placeholder="Add a quick status note or feedback…"
                    disabled={saving}
                  />
                </div>
              </div>
            </aside>

            <div className="apm-main">
              <Section icon={<FaAddressCard />} title="Contact">
                <dl className="apm-rows">
                  <Row label="Email" href={applicant.email ? `mailto:${applicant.email}` : undefined}>{applicant.email}</Row>
                  <Row label="Phone" href={phone ? `tel:${String(applicant.phone || "").replace(/[^+\d]/g, "")}` : undefined}>{phone}</Row>
                  <Row label="Address">{address}</Row>
                </dl>
              </Section>

              <Section icon={<FaTools />} title="Skills">
                {skills.length ? (
                  <ul className="apm-pills">
                    {skills.map((skill) => <li key={skill} className="apm-pill">{skill}</li>)}
                  </ul>
                ) : (
                  <p className="apm-empty">No skills listed.</p>
                )}
              </Section>

              {hasEducation ? (
                <Section icon={<FaGraduationCap />} title="Education">
                  <ol className="apm-timeline">
                    <li className="apm-tl-item">
                      <span className="apm-tl-dot" aria-hidden="true" />
                      {profile.yearGraduated ? <span className="apm-tl-kicker">Graduated {formatGraduated(profile.yearGraduated)}</span> : null}
                      <strong>{profile.course || applicant.educationalAttainment || "Education"}</strong>
                      {schoolName ? <p>{schoolName}</p> : null}
                      {applicant.educationalAttainment && profile.course ? (
                        <p className="apm-tl-meta">Attainment: {applicant.educationalAttainment}</p>
                      ) : null}
                    </li>
                  </ol>
                </Section>
              ) : null}

              {workHistory.length > 0 ? (
                <Section icon={<FaBriefcase />} title="Work experience">
                  {totalExperience ? <p className="apm-total">Total experience: <strong>{totalExperience}</strong></p> : null}
                  <ol className="apm-timeline">
                    {workHistory.map((job, index) => (
                      <li className="apm-tl-item" key={`${job.companyName || "job"}-${index}`}>
                        <span className="apm-tl-dot" aria-hidden="true" />
                        <div className="apm-tl-head">
                          <strong>{job.position || "Position"}</strong>
                          {job.dateFrom ? (
                            <span>{formatMonthYear(job.dateFrom)} – {job.dateTo ? formatMonthYear(job.dateTo) : "Present"}</span>
                          ) : null}
                        </div>
                        {job.companyName || job.address ? (
                          <p>{[job.companyName, job.address].filter(Boolean).join(" · ")}</p>
                        ) : null}
                        {[job.status, job.industry].filter(Boolean).length ? (
                          <p className="apm-tl-meta">{[job.status, job.industry].filter(Boolean).join(" · ")}</p>
                        ) : null}
                        {job.responsibilities ? <p className="apm-tl-text">{job.responsibilities}</p> : null}
                      </li>
                    ))}
                  </ol>
                </Section>
              ) : null}

              {checklist ? (
                <Section icon={<FaStar />} title="Must-haves">
                  {checklist.disqualified === "age" ? (
                    <p className="apm-note apm-note--bad">Outside this job's age requirement.</p>
                  ) : (
                    <>
                      {checklist.totalMustHaves > 0 ? (
                        <p className="apm-note">
                          Meets {checklist.metMustHaves} of {checklist.totalMustHaves} required qualifications
                        </p>
                      ) : null}
                      {checklist.missingRequired?.length > 0 ? (
                        <>
                          <p className="apm-subhead">Missing</p>
                          <ul className="apm-pills">
                            {checklist.missingRequired.map((q) => (
                              <li key={`${q.type}-${q.value}`} className="apm-pill apm-pill--missing">{q.value}</li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                    </>
                  )}
                </Section>
              ) : null}

              {application?.matchBreakdown ? (
                <Section icon={<FaStar />} title="Match breakdown">
                  <MatchBreakdownPanel
                    breakdown={application.matchBreakdown}
                    disqualified={application.disqualified}
                    audience="employer"
                  />
                </Section>
              ) : null}

              {hasDocuments ? (
                <Section icon={<FaFileAlt />} title="Application documents">
                  {application.resume ? (
                    <div className="apm-docs">
                      <button type="button" className="apm-doc" onClick={() => onViewResume(application.resume)}>
                        <FaEye aria-hidden="true" />
                        <span>View resume</span>
                      </button>
                      <SecureFileLink className="apm-doc" value={application.resume}>
                        <FaDownload aria-hidden="true" />
                        <span>Download resume</span>
                      </SecureFileLink>
                    </div>
                  ) : null}
                  {application.coverLetter ? (
                    <>
                      <p className="apm-subhead">Cover letter</p>
                      <p className="apm-letter">{application.coverLetter}</p>
                    </>
                  ) : application.coverLetterFile ? (
                    <div className="apm-docs">
                      <SecureFileLink className="apm-doc" value={application.coverLetterFile}>
                        <FaEye aria-hidden="true" />
                        <span>View cover letter</span>
                      </SecureFileLink>
                    </div>
                  ) : null}
                </Section>
              ) : null}
            </div>
          </div>
        </div>

        <footer className="apm-footer">
          <button type="button" className="apm-btn apm-btn--ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="apm-btn apm-btn--primary" onClick={onSave} disabled={saving}>
            {saving ? "Saving..." : "Save & Notify"}
          </button>
        </footer>
      </div>
    </div>
  );
}

// client/src/constants/applicationTransitions.js
// How an employer may move an application. Mirrors server/data/applicationTransitions.js
// (the server is the authority; this only decides which actions the page offers).
//
//   pending -> (nothing by hand)      under_review -> shortlisted | rejected      shortlisted -> interview_scheduled | rejected
//   interview_scheduled -> interviewed | rejected      interviewed -> hired | rejected      hired, rejected: final.
//   pending becomes under_review by itself, when the employer opens the application; interview_scheduled is set by
//   scheduling the interview (never picked from the status list); interviewed needs the interview time to have passed.

export const TRANSITIONS = Object.freeze({
  pending: [],
  under_review: ["shortlisted", "rejected"],
  shortlisted: ["interview_scheduled", "rejected"],
  interview_scheduled: ["interviewed", "rejected"],
  interviewed: ["hired", "rejected"],
  hired: [],
  rejected: [],
});

// Older names read as the step they stood for.
const LEGACY = { applied: "pending", reviewed: "under_review", approved: "shortlisted", accepted: "hired" };

export const canonicalStatus = (status) => {
  const value = String(status ?? "").trim().toLowerCase();
  if (!value) return "pending";
  return LEGACY[value] || value;
};

export const nextStatuses = (status) => TRANSITIONS[canonicalStatus(status)] || [];
export const canTransition = (from, to) => nextStatuses(from).includes(canonicalStatus(to));

// True once the scheduled interview time is behind us.
export const interviewHasPassed = (application) => {
  const at = application?.interview?.scheduledAt;
  return Boolean(at) && new Date(at) <= new Date();
};

// An interview can be scheduled (or moved) for a shortlisted application and one that already has one.
export const canScheduleInterview = (status) => ["shortlisted", "interview_scheduled"].includes(canonicalStatus(status));

// The next statuses an employer may pick from a status list: scheduling sets interview_scheduled, and
// interviewed is offered only once the interview time has passed.
export const pickableStatuses = (application) =>
  nextStatuses(application?.status).filter((value) => value !== "interview_scheduled" && (value !== "interviewed" || interviewHasPassed(application)));

export const STATUS_LABELS = { pending: "Pending", under_review: "Under review", shortlisted: "Shortlisted", interview_scheduled: "Interview scheduled", interviewed: "Interviewed", hired: "Hired", rejected: "Rejected", withdrawn: "Withdrawn" };

// Wording for the confirmation shown before each move.
export const CONFIRM_COPY = {
  shortlisted: (name) => ({
    title: `Shortlist ${name}?`,
    message: "The applicant is told they were shortlisted. Next you can schedule an interview, or reject them.",
    confirmLabel: "Shortlist",
  }),
  interviewed: (name) => ({
    title: `Mark ${name} as interviewed?`,
    message: "This confirms the interview took place. Next you can hire or reject the applicant.",
    confirmLabel: "Mark interviewed",
  }),
  hired: (name) => ({
    title: `Hire ${name}?`,
    message: "This is final. A hired application cannot be changed, and the applicant will not be able to apply to other jobs.",
    confirmLabel: "Hire",
    tone: "danger",
  }),
};

export const ALREADY_HIRED_MESSAGE = "You're already hired and can't apply to other jobs.";

// True when any of the person's applications is hired (the list from GET /jobs/applications/me).
export const hasHiredApplication = (applications) =>
  (Array.isArray(applications) ? applications : []).some((application) => canonicalStatus(application?.status) === "hired" && !application?.employmentEndedAt);

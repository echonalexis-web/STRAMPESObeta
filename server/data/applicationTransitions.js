// server/data/applicationTransitions.js
// The ONE place that says how an employer may move an application. Mirrors
// client/src/constants/applicationTransitions.js (keep both in sync).
//
//   pending      -> (nothing by hand) it becomes under_review by itself when the employer opens it:
//                   PUT /employer/applications/:id/under-review, once
//   under_review -> shortlisted | rejected
//   shortlisted  -> interview_scheduled | rejected   (interview_scheduled is set by scheduling the interview:
//                   PUT /employer/applications/:id/interview, never picked from the status list)
//   interview_scheduled -> interviewed | rejected    (interviewed needs the interview time to have passed)
//   interviewed  -> hired | rejected
//   hired, rejected: final
//
// An applicant's own "withdrawn" is not an employer move and is not in this map, so an employer
// can never act on a withdrawn application.

const TRANSITIONS = Object.freeze({
  pending: Object.freeze([]),
  under_review: Object.freeze(["shortlisted", "rejected"]),
  shortlisted: Object.freeze(["interview_scheduled", "rejected"]),
  interview_scheduled: Object.freeze(["interviewed", "rejected"]),
  interviewed: Object.freeze(["hired", "rejected"]),
  hired: Object.freeze([]),
  rejected: Object.freeze([]),
});

// Statuses written before this flow existed. They are read as the step they stood for, so an old
// application is never stuck: reviewed = under review, approved = shortlisted.
const LEGACY = Object.freeze({
  applied: "pending",
  reviewed: "under_review",
  approved: "shortlisted",
  accepted: "hired",
});

// Every stored spelling that means "hired" (the "Accepted" casing is an older row).
const HIRED_VALUES = Object.freeze(["hired", "Hired", "accepted", "Accepted"]);

// Lower-cases and maps legacy names, so "Applied", "reviewed" and "Accepted" compare like their modern names.
const canonicalStatus = (status) => {
  const value = String(status ?? "").trim().toLowerCase();
  if (!value) return "pending";
  return LEGACY[value] || value;
};

const nextStatuses = (status) => TRANSITIONS[canonicalStatus(status)] || [];
const canTransition = (from, to) => nextStatuses(from).includes(canonicalStatus(to));

// null when the move is allowed, else { code, message } for a 409.
const transitionError = (from, to) => {
  const current = canonicalStatus(from);
  const next = canonicalStatus(to);
  if (canTransition(current, next)) return null;
  if (current === "hired" || current === "rejected") {
    return { code: "STATUS_FINAL", message: `This application is already ${current}. A ${current} application cannot be changed.` };
  }
  if (!TRANSITIONS[current]) {
    return { code: "INVALID_TRANSITION", message: `A ${current} application cannot be changed by the employer.` };
  }
  if (current === "pending") {
    return { code: "INVALID_TRANSITION", message: "Open this application to review it first. It can be shortlisted or rejected once it is under review." };
  }
  if (next === "hired") {
    return { code: "INVALID_TRANSITION", message: "An applicant can be hired only after the interview. Schedule it, then mark the applicant as interviewed." };
  }
  return { code: "INVALID_TRANSITION", message: `A ${current} application cannot move to ${next}. Allowed next step: ${TRANSITIONS[current].join(" or ")}.` };
};

module.exports = { TRANSITIONS, HIRED_VALUES, canonicalStatus, nextStatuses, canTransition, transitionError };

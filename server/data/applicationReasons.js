// server/data/applicationReasons.js
// Preset reasons an employer can give when rejecting an application and an
// applicant can give when withdrawing one (mock-defense revision item 8).
// Mirrors client/src/constants/applicationReasons.js. Alphabetical, with the
// "Other" fallback pinned last; "Other" needs a short free-text explanation.
// "Interview no-show" is set by the no-show action, not picked from the list.
const OTHER_REASON = "Other";
const NO_SHOW_REASON = "Missed the scheduled interview";

const REJECTION_REASONS = [
  "Application or documents incomplete",
  "Does not meet the required qualifications",
  "Insufficient work experience",
  "Not the best fit for the role",
  "Position already filled",
  "Salary expectation does not match",
  "Schedule or location does not match",
  OTHER_REASON,
];

const WITHDRAWAL_REASONS = [
  "Accepted another job offer",
  "Applied by mistake",
  "Found a better opportunity",
  "Job location is too far",
  "No longer interested",
  "Personal or family reasons",
  "Salary does not match my expectation",
  "Schedule does not fit",
  OTHER_REASON,
];

const REASON_OTHER_MAX = 200;

// Returns { ok, reason, reasonOther, message }. A blank reason is allowed
// unless `required` is set; "Other" always needs text.
const resolveReason = (list, rawReason, rawOther, { required = false, extra = [] } = {}) => {
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  const other = typeof rawOther === "string" ? rawOther.trim().slice(0, REASON_OTHER_MAX) : "";
  if (!reason) {
    if (required) return { ok: false, message: "Please choose a reason." };
    return { ok: true, reason: "", reasonOther: "" };
  }
  if (!list.includes(reason) && !extra.includes(reason)) {
    return { ok: false, message: "Invalid reason." };
  }
  if (reason === OTHER_REASON) {
    if (!other) return { ok: false, message: "Please describe the reason." };
    return { ok: true, reason, reasonOther: other };
  }
  return { ok: true, reason, reasonOther: "" };
};

module.exports = {
  OTHER_REASON,
  NO_SHOW_REASON,
  REJECTION_REASONS,
  WITHDRAWAL_REASONS,
  REASON_OTHER_MAX,
  resolveReason,
};

// client/src/constants/applicationReasons.js
// Mirrors server/data/applicationReasons.js. Alphabetical, "Other" last.
export const OTHER_REASON = "Other";
export const REASON_OTHER_MAX = 200;
// Written by the server on an application withdrawn because its applicant was hired elsewhere
// (mirrors HIRED_ELSEWHERE_REASON in server/services/applicationStatusService.js; not a pickable reason).
export const HIRED_ELSEWHERE_REASON = "Hired by another employer";

export const REJECTION_REASONS = [
  "Application or documents incomplete",
  "Does not meet the required qualifications",
  "Insufficient work experience",
  "Not the best fit for the role",
  "Position already filled",
  "Salary expectation does not match",
  "Schedule or location does not match",
  OTHER_REASON,
];

export const WITHDRAWAL_REASONS = [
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

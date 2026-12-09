// client/src/utils/eligibilityFields.js
// Rules for the Eligibility (Civil Service) rows of the profile form: the rating
// check and which input the exam date uses. No React, no DOM.

import { CSE_EXAM_DATES } from "../constants/cseExamDates.js";
import { makeError } from "./formErrors.js";

// "CSE - Professional Pen and Paper Test", "CSE - Sub-Professional ...", or just "CSE ...".
export const isCseEligibility = (name) => /^\s*CSE\b/i.test(String(name ?? ""));

export const isListedExamDate = (value) => CSE_EXAM_DATES.some((item) => item.value === value);

// "list" = dropdown of CSE exam dates, "date" = the normal date input.
// `forcedOther` is true while the person has picked "Other date..." and not typed one yet.
export const examDateMode = (entry, forcedOther = false) => {
  if (!isCseEligibility(entry?.name)) return "date";
  const value = entry?.examDate || "";
  if (forcedOther || (value && !isListedExamDate(value))) return "date";
  return "list";
};

// Keeps digits and one decimal point; drops letters, symbols, spaces and any second point.
export const sanitizeRating = (raw) => {
  const kept = String(raw ?? "").replace(/[^\d.]/g, "");
  const firstDot = kept.indexOf(".");
  if (firstDot === -1) return kept;
  return kept.slice(0, firstDot + 1) + kept.slice(firstDot + 1).replace(/\./g, "");
};

// Hint shown in the empty rating input; matches isValidRating below.
export const RATING_PLACEHOLDER = "0 to 100, e.g. 82.5";

// A rating is optional. When given: 0 to 100, at most 2 decimal places.
export const isValidRating = (value) => {
  const text = String(value ?? "").trim();
  if (text === "") return true;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return false;
  return Number(text) <= 100;
};

// Error entry (see formErrors.makeError) or null.
export const ratingError = (value) => (isValidRating(value) ? null : makeError("formErrors.ratingRange"));

// Field name used for a row's rating in the form error map (and as the input id).
export const ratingFieldName = (index) => `eligibilityRating-${index}`;
export const RATING_FIELD_PREFIX = "eligibilityRating-";

// { "eligibilityRating-<i>": errorEntry } for every row with a bad rating.
export const eligibilityRatingErrors = (eligibilities) => {
  const errors = {};
  (Array.isArray(eligibilities) ? eligibilities : []).forEach((entry, index) => {
    const error = ratingError(entry?.rating);
    if (error) errors[ratingFieldName(index)] = error;
  });
  return errors;
};

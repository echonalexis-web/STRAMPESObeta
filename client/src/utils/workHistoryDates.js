// Date rules for the work history (month precision, "yyyy-mm") and training duration (day precision) rows of the
// jobseeker onboarding wizard and the Edit profile form. Pure: no React, no DOM, so node --test can load it.
//
//   Work history: FROM cannot be after the current month; TO cannot be before FROM; TO empty = still working.
//   Training:     TO cannot be before FROM.
//
// Stored values are strings. Work history holds "yyyy-mm" (older entries "yyyy-mm-dd": compared by month).
// Training holds "yyyy-mm-dd" (older entries "yyyy-mm": compared by month when either side has no day).
// A value that is not date-shaped is ignored here (the DateField shows it as a legacy hint).
//
// Each *DateErrors helper returns { [fieldName]: errorEntry } keyed per row, in on-screen order (FROM before TO).
// With `original` (Edit profile) an entry whose dates match one that was already saved is skipped, so a stored
// legacy value with odd dates never blocks an unrelated save.

import { makeError } from "./formErrors.js";
import { monthValue } from "./onboardingRev3.js";

export const WORK_HISTORY_FROM_PREFIX = "workHistoryDateFrom-";
export const WORK_HISTORY_TO_PREFIX = "workHistoryDateTo-";
export const TRAINING_FROM_PREFIX = "trainingDurationFrom-";
export const TRAINING_TO_PREFIX = "trainingDurationTo-";

export const workHistoryFromField = (index) => `${WORK_HISTORY_FROM_PREFIX}${index}`;
export const workHistoryToField = (index) => `${WORK_HISTORY_TO_PREFIX}${index}`;
export const trainingFromField = (index) => `${TRAINING_FROM_PREFIX}${index}`;
export const trainingToField = (index) => `${TRAINING_TO_PREFIX}${index}`;

const list = (value) => (Array.isArray(value) ? value : []);
const pad = (n) => String(n).padStart(2, "0");

// "yyyy-mm" of today in local time: the latest month a job can start in.
export const currentMonthIso = (now = new Date()) => `${String(now.getFullYear()).padStart(4, "0")}-${pad(now.getMonth() + 1)}`;

export const workHistoryEntryErrors = (entry, { now = new Date() } = {}) => {
  const errors = {};
  const from = monthValue(entry?.dateFrom);
  const to = monthValue(entry?.dateTo);
  if (from && from > currentMonthIso(now)) errors.from = makeError("wizardErrors.workHistoryFromFuture");
  if (from && to && to < from) errors.to = makeError("wizardErrors.workHistoryToBeforeFrom");
  return errors;
};

const sameDates = (a, b, keys) => keys.every((key) => String(a?.[key] ?? "") === String(b?.[key] ?? ""));

export const workHistoryDateErrors = (entries, { original = null, now = new Date() } = {}) => {
  const errors = {};
  list(entries).forEach((entry, index) => {
    if (original && list(original).some((saved) => sameDates(saved, entry, ["dateFrom", "dateTo"]))) return;
    const found = workHistoryEntryErrors(entry, { now });
    if (found.from) errors[workHistoryFromField(index)] = found.from;
    if (found.to) errors[workHistoryToField(index)] = found.to;
  });
  return errors;
};

// "yyyy-mm-dd" or "yyyy-mm" prefix of a stored training date, or "".
const dayOrMonth = (value) => {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(value ?? ""));
  if (!match) return "";
  return match[3] ? `${match[1]}-${match[2]}-${match[3]}` : `${match[1]}-${match[2]}`;
};

export const trainingEntryErrors = (entry) => {
  const errors = {};
  const from = dayOrMonth(entry?.durationFrom);
  const to = dayOrMonth(entry?.durationTo);
  if (from && to) {
    const length = Math.min(from.length, to.length); // a side without a day is compared by month
    if (to.slice(0, length) < from.slice(0, length)) errors.to = makeError("wizardErrors.trainingToBeforeFrom");
  }
  return errors;
};

export const trainingDateErrors = (entries, { original = null } = {}) => {
  const errors = {};
  list(entries).forEach((entry, index) => {
    if (original && list(original).some((saved) => sameDates(saved, entry, ["durationFrom", "durationTo"]))) return;
    const found = trainingEntryErrors(entry);
    if (found.to) errors[trainingToField(index)] = found.to;
  });
  return errors;
};

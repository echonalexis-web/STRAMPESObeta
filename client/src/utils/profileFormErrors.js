// Client-side checks for the Edit profile form (mirrors what the server checks;
// the server stays the authority). Returns { [field]: errorEntry } and `tabs`
// saying which Edit profile tab holds each field, so the page can open it.

import { parsePhone } from "./phoneIntl.js";
import { phoneErrorEntry } from "./formErrors.js";
import { eligibilityRatingErrors, RATING_FIELD_PREFIX } from "./eligibilityFields.js";
import { workHistoryDateErrors, trainingDateErrors, WORK_HISTORY_FROM_PREFIX, WORK_HISTORY_TO_PREFIX, TRAINING_FROM_PREFIX, TRAINING_TO_PREFIX } from "./workHistoryDates.js";
import {
  ELIGIBILITY_NAME_FIELD_PREFIX,
  twentyFirstCenturySkillsErrors,
  technicalSkillsOtherErrors,
  disabilityOtherErrors,
  trainingRev3Errors,
  lookingDurationErrors,
} from "./nsrpRev3Errors.js";

// Which tab holds a field (Edit profile tab ids).
export const PROFILE_FIELD_TABS = {
  phone: "profile",
  mobileSecondary: "nsrp",
  // NSRP Form 1 Rev 3 fields
  activelyLookingForWork: "nsrp",
  lookingDuration: "nsrp",
  willingToWorkImmediately: "nsrp",
  availableWhen: "nsrp",
  disabilityOther: "nsrp",
  currentlyInSchool: "career",
  awardsHonors: "career",
  twentyFirstCenturySkills: "career",
  technicalSkillsInformal: "career",
  technicalSkillsOther: "career",
  jobPreferences: "career",
  currentlyInTraining: "training",
  languageOthersLabel: "training",
  languageCertifications: "training",
  dialects: "training",
  dialectOther: "training",
  nsrpConsent: "documents",
};

// Fields in the order the person meets them (tab order, then top to bottom).
export const PROFILE_FIELD_ORDER = [
  "phone",
  "mobileSecondary",
  "activelyLookingForWork",
  "lookingDuration",
  "willingToWorkImmediately",
  "availableWhen",
  "disabilityOther",
  "jobPreferences",
  "twentyFirstCenturySkills",
  "technicalSkillsInformal",
  "technicalSkillsOther",
  "currentlyInSchool",
  "awardsHonors",
  "currentlyInTraining",
  "languageCertifications",
  "languageOthersLabel",
  "dialects",
  "dialectOther",
  "nsrpConsent",
];

// ctx = { role, originalPhone, originalSecondary, original }
//   An unchanged value is never re-validated (an old stored value must not block
//   an unrelated save), the same rule the server applies. `original` is the form as
//   last loaded or saved: the Rev 3 "Others needs its text" rules apply only to a
//   field the person changed (a legacy disability "Others" with no text still saves).
//   Without `original` every rule applies.
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export const getProfileFormErrors = (formData, ctx = {}) => {
  const errors = {};
  const phone = String(formData?.phone ?? "").trim();
  if (phone && phone !== String(ctx.originalPhone ?? "").trim()) {
    const parsed = parsePhone(phone, { allowLandline: ctx.role !== "jobseeker" });
    if (!parsed.ok) errors.phone = phoneErrorEntry(parsed.code, parsed.params);
  }

  const secondary = String(formData?.mobileSecondary ?? "").trim();
  if (secondary && secondary.replace(/\D/g, "") && secondary !== String(ctx.originalSecondary ?? "").trim()) {
    const parsed = parsePhone(secondary, { allowLandline: false });
    if (!parsed.ok) errors.mobileSecondary = phoneErrorEntry(parsed.code, parsed.params);
  }

  // Work history (Career tab) and training (Training tab) dates: only entries changed this session are checked,
  // so stored data with odd dates can still save an unrelated edit. Without `original` every entry is checked.
  Object.assign(
    errors,
    workHistoryDateErrors(formData?.workHistory, { original: ctx.original?.workHistory }),
    trainingDateErrors(formData?.vocationalTrainings, { original: ctx.original?.vocationalTrainings }),
  );

  // Eligibility ratings (Training & Eligibility tab): 0 to 100, up to 2 decimals, optional.
  Object.assign(errors, eligibilityRatingErrors(formData?.eligibilities));

  // NSRP Form 1 Rev 3. Everything is optional on Edit profile (an old profile must
  // still save), but what is filled in must be consistent: the server rejects 1-4
  // or 6+ twenty-first-century skills, and "Others" needs its text.
  const original = ctx.original || null;
  const changed = (...keys) => !original || keys.some((key) => !same(formData?.[key], original[key]));
  Object.assign(errors, twentyFirstCenturySkillsErrors(formData, { allowNone: true }));
  if (changed("technicalSkillsInformal", "technicalSkillsOther")) Object.assign(errors, technicalSkillsOtherErrors(formData));
  // Actively looking needs a readable duration only once the person touched the answer or the duration:
  // a profile saved before this rule (Yes with a blank or free-text duration) still saves other edits.
  if (changed("activelyLookingForWork", "lookingDuration")) Object.assign(errors, lookingDurationErrors(formData));
  if (changed("disability", "disabilityOther")) Object.assign(errors, disabilityOtherErrors(formData));
  for (const [name, entry] of Object.entries(trainingRev3Errors(formData))) {
    if (name === "languageOthersLabel" && !changed("languageCertifications")) continue;
    if (name === "dialectOther" && !changed("dialects", "dialectOther")) continue;
    if (name.startsWith(ELIGIBILITY_NAME_FIELD_PREFIX)) {
      const row = Number(name.slice(ELIGIBILITY_NAME_FIELD_PREFIX.length));
      if (original && same(formData?.eligibilities?.[row], original.eligibilities?.[row])) continue;
    }
    errors[name] = entry;
  }
  return errors;
};

// The first tab id that holds an error, in field order, or null.
export const firstErrorTab = (errors) => {
  const field = PROFILE_FIELD_ORDER.find((name) => errors[name]);
  if (field) return PROFILE_FIELD_TABS[field];
  const rowError = (prefix) => Object.keys(errors).some((name) => name.startsWith(prefix) && errors[name]);
  if (rowError(WORK_HISTORY_FROM_PREFIX) || rowError(WORK_HISTORY_TO_PREFIX)) return "career";
  return rowError(RATING_FIELD_PREFIX) || rowError(ELIGIBILITY_NAME_FIELD_PREFIX) || rowError(TRAINING_FROM_PREFIX) || rowError(TRAINING_TO_PREFIX) ? "training" : null;
};

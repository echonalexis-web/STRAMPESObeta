// Field checks for the NSRP Form 1 Rev 3 fields, shared by the onboarding wizard
// (wizardSteps.js) and the Edit profile form (profileFormErrors.js). Pure.
// Each helper returns { [field]: errorEntry } (see formErrors.makeError). The
// server stays the authority; these only catch the same problems before a save.

import { makeError } from "./formErrors.js";
import { durationError, parseDuration } from "./duration.js";
import { OTHERS, TWENTY_FIRST_CENTURY_SKILLS_REQUIRED } from "../constants/nsrpOptions.js";

const blank = (value) => !String(value ?? "").trim();
const list = (value) => (Array.isArray(value) ? value : []);
const hasOthers = (value) => list(value).includes(OTHERS);

// Field name used for an eligibility row's name (and as its input id) when the
// row has a license number or expiry date but no name.
export const eligibilityNameFieldName = (index) => `eligibilityName-${index}`;
export const ELIGIBILITY_NAME_FIELD_PREFIX = "eligibilityName-";

// `allowNone` (Edit profile): the server accepts 0 or exactly five; the wizard needs exactly five.
export const twentyFirstCenturySkillsErrors = (form, { allowNone = false } = {}) => {
  const count = new Set(list(form?.twentyFirstCenturySkills)).size;
  if (count === TWENTY_FIRST_CENTURY_SKILLS_REQUIRED || (allowNone && count === 0)) return {};
  return {
    twentyFirstCenturySkills: makeError("wizardErrors.twentyFirstCenturySkills", { count: TWENTY_FIRST_CENTURY_SKILLS_REQUIRED }),
  };
};

// Technical skills "Others" ticked needs its text. Stale text without "Others" is ignored.
export const technicalSkillsOtherErrors = (form) =>
  hasOthers(form?.technicalSkillsInformal) && blank(form?.technicalSkillsOther)
    ? { technicalSkillsOther: makeError("wizardErrors.technicalSkillsOther") }
    : {};

// Actively looking = Yes needs a duration the DurationField can read (a whole number 1 to 99 plus a unit).
// The saved text is "3 months"; an old free-text value that does not parse counts as missing.
export const lookingDurationErrors = (form) =>
  form?.activelyLookingForWork === true && durationError(parseDuration(form?.lookingDuration)) !== null
    ? { lookingDuration: makeError("wizardErrors.lookingDuration") }
    : {};

// Disability "Others" ticked needs disabilityOther.
export const disabilityOtherErrors = (form) =>
  hasOthers(form?.disability) && blank(form?.disabilityOther)
    ? { disabilityOther: makeError("wizardErrors.disabilityOther") }
    : {};

// Training tab: a license number or expiry date needs the eligibility's name; a
// language test "Others" needs its label; a dialect "Others" needs its text.
export const trainingRev3Errors = (form) => {
  const errors = {};
  list(form?.eligibilities).forEach((entry, index) => {
    const detail = !blank(entry?.licenseNumber) || !blank(entry?.expiryDate);
    if (detail && blank(entry?.name)) errors[eligibilityNameFieldName(index)] = makeError("wizardErrors.eligibilityName");
  });
  const certs = form?.languageCertifications;
  if (hasOthers(certs?.tests) && blank(certs?.othersLabel)) {
    errors.languageOthersLabel = makeError("wizardErrors.languageOthersLabel");
  }
  // Dialects are derived from the added-language rows; the old "Others" text only matters to a form without rows.
  if (!Array.isArray(form?.otherLanguages) && hasOthers(form?.dialects) && blank(form?.dialectOther)) {
    errors.dialectOther = makeError("wizardErrors.dialectOther");
  }
  return errors;
};

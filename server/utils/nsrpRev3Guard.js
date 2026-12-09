// Server-side authority for the NSRP Form 1 Rev 3 fields a jobseeker can save
// (onboarding and Edit profile). Like preferenceGuard, this is what really
// enforces the lists: profile writes use findOneAndUpdate without validators.
//
//   twentyFirstCenturySkills   0 or exactly 5 values of TWENTY_FIRST_CENTURY_SKILLS
//   technicalSkillsInformal    values of TECHNICAL_SKILLS_INFORMAL ("Others" needs technicalSkillsOther)
//   dialects                   values of DIALECTS ("Others" needs dialectOther)
//   languageCertifications     { tests[] of LANGUAGE_TESTS, othersLabel, validityDate }
//   jobPreferences             up to 3 { occupation, industry } rows; preferredOccupations is derived from it
//   four yes/no questions      true | false | null (unanswered)
//   short text answers         trimmed and length-capped
//
// A companion text ("Others, specify") is required when "Others" is ticked and
// cleared when it is not. Every field is optional: a field absent from the
// request is left alone, so an old profile still saves an unrelated edit.
// pesoAssessment, nsrpConsentAt and nsrpConsentVersion are never read here: they are
// staff-only or stamped by the server.
const {
  OTHERS,
  TWENTY_FIRST_CENTURY_SKILLS,
  TWENTY_FIRST_CENTURY_SKILLS_REQUIRED,
  TECHNICAL_SKILLS_INFORMAL,
  LANGUAGE_TESTS,
  DIALECTS,
} = require("../data/nsrpOptions");
const { tidyText, tidyJobPreferences } = require("./profileText");

const BOOLEAN_FIELDS = ["activelyLookingForWork", "willingToWorkImmediately", "currentlyInSchool", "currentlyInTraining"];
const TEXT_FIELDS = { lookingDuration: 100, availableWhen: 100, awardsHonors: 300 };
const MAX_OTHER_TEXT = 100;
const MAX_VALIDITY_DATE = 20;

const bad = (field, code = "ENUM_INVALID", message = "That choice is not allowed.") => ({ ok: false, error: { code, message, field } });

// Arrays, JSON text of an array, and blank (empty list) are accepted; anything else is null.
const asList = (value) => {
  if (Array.isArray(value)) return value;
  if (value === "" || value === null) return [];
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
};

const asObject = (value) => {
  if (value === "" || value === null) return {};
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
};

// Trimmed, de-duplicated strings that all belong to `allowed`, or null.
const pickFromList = (value, allowed) => {
  const list = asList(value);
  if (!list || list.some((v) => typeof v !== "string")) return null;
  const cleaned = [...new Set(list.map((v) => v.trim()).filter(Boolean))];
  return cleaned.every((v) => allowed.includes(v)) ? cleaned : null;
};

// Optional yes/no answer: true, false or null (blank = not answered yet).
const toYesNo = (value) => {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  if (value === "" || value === null) return null;
  return undefined;
};

const OTHER_TEXT_REQUIRED = (companion) => bad(companion, "OTHER_REQUIRED", "Please specify the other choice.");

// A list with an "Others" choice and its free-text companion.
const checkListWithOther = (body, canonical, { field, allowed, companion }) => {
  // A companion text without its list is an orphan: whether "Others" is ticked is unknown,
  // so nothing is stored (authController skips the companion when the list is absent).
  if (body[field] === undefined) return null;
  const picked = pickFromList(body[field], allowed);
  if (!picked) return bad(field);
  canonical[field] = picked;
  if (picked.includes(OTHERS)) {
    const text = tidyText(body[companion], MAX_OTHER_TEXT);
    if (!text) return OTHER_TEXT_REQUIRED(companion);
    canonical[companion] = text;
  } else {
    canonical[companion] = "";
  }
  return null;
};

/**
 * @returns {{ ok: true, canonical: object } | { ok: false, error: { code, message, field } }}
 */
const guardNsrpRev3 = (body, role) => {
  const canonical = {};
  if (role !== "jobseeker" || !body) return { ok: true, canonical };

  for (const field of BOOLEAN_FIELDS) {
    if (body[field] === undefined) continue;
    const answer = toYesNo(body[field]);
    if (answer === undefined) return bad(field);
    canonical[field] = answer;
  }

  for (const [field, max] of Object.entries(TEXT_FIELDS)) {
    if (body[field] === undefined) continue;
    const value = body[field];
    if (value !== null && typeof value !== "string") return bad(field, "TEXT_INVALID", "That answer is not valid.");
    canonical[field] = tidyText(value, max);
  }

  if (body.twentyFirstCenturySkills !== undefined) {
    const picked = pickFromList(body.twentyFirstCenturySkills, TWENTY_FIRST_CENTURY_SKILLS);
    if (!picked) return bad("twentyFirstCenturySkills");
    if (picked.length !== 0 && picked.length !== TWENTY_FIRST_CENTURY_SKILLS_REQUIRED) {
      return bad("twentyFirstCenturySkills", "COUNT_INVALID", "Choose exactly five 21st century skills.");
    }
    canonical.twentyFirstCenturySkills = picked;
  }

  for (const spec of [
    { field: "technicalSkillsInformal", allowed: TECHNICAL_SKILLS_INFORMAL, companion: "technicalSkillsOther" },
    { field: "dialects", allowed: DIALECTS, companion: "dialectOther" },
  ]) {
    const failure = checkListWithOther(body, canonical, spec);
    if (failure) return failure;
  }

  if (body.languageCertifications !== undefined) {
    const raw = asObject(body.languageCertifications);
    if (!raw) return bad("languageCertifications");
    const tests = pickFromList(raw.tests === undefined ? [] : raw.tests, LANGUAGE_TESTS);
    if (!tests) return bad("languageCertifications");
    if (raw.validityDate !== undefined && raw.validityDate !== null && typeof raw.validityDate !== "string") return bad("languageCertifications.validityDate", "TEXT_INVALID", "That date is not valid.");
    let othersLabel = "";
    if (tests.includes(OTHERS)) {
      othersLabel = tidyText(raw.othersLabel, MAX_OTHER_TEXT);
      if (!othersLabel) return OTHER_TEXT_REQUIRED("languageCertifications.othersLabel");
    }
    canonical.languageCertifications = { tests, othersLabel, validityDate: tidyText(raw.validityDate, MAX_VALIDITY_DATE) };
  }

  if (body.jobPreferences !== undefined) {
    const list = asList(body.jobPreferences);
    const validRow = (row) =>
      row && typeof row === "object" && !Array.isArray(row) &&
      ["occupation", "industry"].every((k) => row[k] === undefined || row[k] === null || typeof row[k] === "string");
    if (!list || !list.every(validRow)) return bad("jobPreferences");
    const rows = tidyJobPreferences(list);
    canonical.jobPreferences = rows;
    // preferredOccupations (read by matching) always follows the occupations typed here.
    canonical.preferredOccupations = [...new Set(rows.map((row) => row.occupation).filter(Boolean))];
  }

  return { ok: true, canonical };
};

module.exports = { guardNsrpRev3 };

// Pure helpers for the NSRP Form 1 Rev 3 parts of the jobseeker onboarding wizard:
// option lists with legacy values, work-history rules, and the submit payload.
// No React, no DOM, so node --test can load it.

import { EDUCATION_LEVELS_REV3, APPOINTMENT_STATUSES } from "../constants/nsrpOptions.js";
import { cleanOtherLanguages, deriveDialects } from "./languageProficiency.js";

export const TECH_VOC_VALUE = "Vocational / TESDA";
const CIVIL_STATUS_REV3 = ["Single", "Married", "Widowed", "Separated", "Other"];
const MAX_JOB_PREFERENCES = 3;

const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => String(value ?? "").trim();

// Stored value stays "Vocational / TESDA"; Rev 3 prints it as "Technical-vocational graduate".
export const educationLabel = (value) => (value === TECH_VOC_VALUE ? "Technical-vocational graduate" : value);

// Rev 3 levels in form order. A saved legacy value (Master's Degree, ...) is added
// as an extra option only while it is the current choice.
export const educationOptionsFor = (current) => {
  const options = EDUCATION_LEVELS_REV3.map((value) => ({ value, label: educationLabel(value) }));
  if (current && !EDUCATION_LEVELS_REV3.includes(current)) options.push({ value: current, label: current });
  return options;
};

export const civilStatusOptionsFor = (current) =>
  current && !CIVIL_STATUS_REV3.includes(current) ? [...CIVIL_STATUS_REV3, current] : [...CIVIL_STATUS_REV3];

export const appointmentStatusOptionsFor = (current) =>
  current && !APPOINTMENT_STATUSES.includes(current) ? [...APPOINTMENT_STATUSES, current] : [...APPOINTMENT_STATUSES];

// <input type="month"> only accepts yyyy-mm; older entries hold yyyy-mm-dd.
export const monthValue = (value) => {
  const match = /^(\d{4})-(\d{2})/.exec(String(value ?? ""));
  return match ? `${match[1]}-${match[2]}` : "";
};

// Most recent first: still-running jobs (no end date) lead, then by end month, then
// start month, all descending. Entries with no dates sort last. Stable; returns a new array.
export const sortWorkHistory = (entries) => {
  const rank = (entry) => {
    const from = monthValue(entry?.dateFrom);
    const to = monthValue(entry?.dateTo);
    if (!from && !to) return null;
    return { to: to || "9999-99", from };
  };
  return list(entries)
    .map((entry, index) => ({ entry, index, key: rank(entry) }))
    .sort((a, b) => {
      if (!a.key && !b.key) return a.index - b.index;
      if (!a.key) return 1;
      if (!b.key) return -1;
      if (a.key.to !== b.key.to) return a.key.to < b.key.to ? 1 : -1;
      if (a.key.from !== b.key.from) return a.key.from < b.key.from ? 1 : -1;
      return a.index - b.index;
    })
    .map((item) => item.entry);
};

// True when the job ended in a month before the same month ten years ago.
export const endedOverTenYearsAgo = (entry, now = new Date()) => {
  const to = monthValue(entry?.dateTo);
  if (!to) return false;
  const cutoff = `${String(now.getUTCFullYear() - 10).padStart(4, "0")}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return to < cutoff;
};

// Rows from the legacy preferredOccupations list, for a draft saved before Rev 3.
// A draft that already has job preference rows keeps them.
export const seedJobPreferences = (form) => {
  const rows = list(form?.jobPreferences);
  if (rows.length > 0) return rows;
  return list(form?.preferredOccupations)
    .map(text)
    .filter(Boolean)
    .slice(0, MAX_JOB_PREFERENCES)
    .map((occupation) => ({ occupation, industry: "" }));
};

const yesNo = (value) => (value === true ? "true" : value === false ? "false" : "");

// The Rev 3 part of the profile save. Values are strings (FormData): JSON for lists
// and objects, "true"/"false" for yes/no ("" = unanswered). jobPreferences is left
// out when no row has text, because the server treats [] as "clear", which would
// wipe a legacy preferredOccupations list. Edit profile passes clearJobPreferences when
// the person had rows and removed them all: then [] is sent on purpose. nsrpConsent is
// sent only once ticked.
export const buildRev3Payload = (form = {}, { clearJobPreferences = false } = {}) => {
  const certs = form.languageCertifications || {};
  // "Dialects spoken" is no longer asked: it is derived from the added-language rows (Speak ticked).
  // A form without rows (an old draft or test fixture) keeps whatever dialects it still holds.
  const hasRows = Array.isArray(form.otherLanguages);
  const { dialects, dialectOther } = hasRows ? deriveDialects(form.otherLanguages) : { dialects: list(form.dialects), dialectOther: text(form.dialectOther) };
  // A validity date only goes with a ticked test.
  const tests = list(certs.tests);
  const payload = {
    currentlyInSchool: yesNo(form.currentlyInSchool),
    currentlyInTraining: yesNo(form.currentlyInTraining),
    awardsHonors: text(form.awardsHonors),
    activelyLookingForWork: yesNo(form.activelyLookingForWork),
    lookingDuration: text(form.lookingDuration),
    willingToWorkImmediately: yesNo(form.willingToWorkImmediately),
    availableWhen: text(form.availableWhen),
    twentyFirstCenturySkills: JSON.stringify(list(form.twentyFirstCenturySkills)),
    technicalSkillsInformal: JSON.stringify(list(form.technicalSkillsInformal)),
    technicalSkillsOther: text(form.technicalSkillsOther),
    dialects: JSON.stringify(dialects),
    dialectOther,
    languageCertifications: JSON.stringify({
      tests,
      othersLabel: text(certs.othersLabel),
      validityDate: tests.length > 0 ? text(certs.validityDate) : "",
    }),
    disabilityOther: text(form.disabilityOther),
  };
  const rows = list(form.jobPreferences)
    .map((row) => ({ occupation: text(row?.occupation), industry: text(row?.industry) }))
    .filter((row) => row.occupation || row.industry)
    .slice(0, MAX_JOB_PREFERENCES);
  if (rows.length > 0) payload.jobPreferences = JSON.stringify(rows);
  else if (clearJobPreferences) payload.jobPreferences = "[]";
  if (hasRows) payload.otherLanguages = JSON.stringify(cleanOtherLanguages(form.otherLanguages));
  if (form.nsrpConsent === true) payload.nsrpConsent = "true";
  return payload;
};

import test from "node:test";
import assert from "node:assert/strict";
import { getProfileFormErrors, firstErrorTab, PROFILE_FIELD_TABS, PROFILE_FIELD_ORDER } from "./profileFormErrors.js";

test("a valid phone and secondary mobile produce no errors", () => {
  assert.deepEqual(getProfileFormErrors({ phone: "+639171234567", mobileSecondary: "0918 123 4567" }, { role: "jobseeker" }), {});
  assert.deepEqual(getProfileFormErrors({ phone: "", mobileSecondary: "" }, { role: "jobseeker" }), {});
});

test("a bad phone gets the specific message key", () => {
  const errors = getProfileFormErrors({ phone: "912 345 6789" }, { role: "jobseeker" });
  assert.equal(errors.phone.key, "phoneInput.errors.weak");
  assert.equal(getProfileFormErrors({ phone: "+63 917 123 45" }, {}).phone.key, "phoneInput.errors.tooShort");
});

test("an unchanged stored phone is not re-validated", () => {
  const ctx = { role: "jobseeker", originalPhone: "legacy 12" };
  assert.deepEqual(getProfileFormErrors({ phone: "legacy 12" }, ctx), {});
  assert.ok(getProfileFormErrors({ phone: "legacy 13" }, ctx).phone);
});

test("jobseekers are mobile only; employers and staff may use a landline", () => {
  assert.ok(getProfileFormErrors({ phone: "02 8123 4567" }, { role: "jobseeker" }).phone);
  assert.deepEqual(getProfileFormErrors({ phone: "02 8123 4567" }, { role: "employer" }), {});
  assert.deepEqual(getProfileFormErrors({ phone: "02 8123 4567" }, { role: "admin" }), {});
});

test("secondary mobile: punctuation-only is ignored, a bad number is flagged, unchanged is skipped", () => {
  assert.deepEqual(getProfileFormErrors({ mobileSecondary: "-" }, {}), {});
  assert.ok(getProfileFormErrors({ mobileSecondary: "12" }, {}).mobileSecondary);
  assert.deepEqual(getProfileFormErrors({ mobileSecondary: "n/a 12" }, { originalSecondary: "n/a 12" }), {});
});

test("firstErrorTab follows the field order and names the tab", () => {
  assert.equal(PROFILE_FIELD_TABS.phone, "profile");
  assert.equal(firstErrorTab({ mobileSecondary: {}, phone: {} }), "profile");
  assert.equal(firstErrorTab({ mobileSecondary: {} }), "nsrp");
  assert.equal(firstErrorTab({}), null);
});

// ---- NSRP Form 1 Rev 3 fields (Edit profile) ----

test("Rev 3 fields all name the tab that holds them", () => {
  const expected = {
    activelyLookingForWork: "nsrp", lookingDuration: "nsrp", willingToWorkImmediately: "nsrp", availableWhen: "nsrp",
    disabilityOther: "nsrp",
    currentlyInSchool: "career", awardsHonors: "career", twentyFirstCenturySkills: "career",
    technicalSkillsInformal: "career", technicalSkillsOther: "career", jobPreferences: "career",
    currentlyInTraining: "training", languageOthersLabel: "training", dialectOther: "training",
    nsrpConsent: "documents",
  };
  for (const [field, tab] of Object.entries(expected)) assert.equal(PROFILE_FIELD_TABS[field], tab, field);
  for (const field of Object.keys(expected)) assert.ok(PROFILE_FIELD_ORDER.includes(field), `${field} missing from PROFILE_FIELD_ORDER`);
});

test("profile form: a blank or legacy profile (no Rev 3 fields) produces no errors", () => {
  assert.deepEqual(getProfileFormErrors({}, { role: "jobseeker" }), {});
  assert.deepEqual(getProfileFormErrors({ phone: "+639171234567", eligibilities: [{ name: "CSE" }] }, { role: "jobseeker" }), {});
});

test("profile form: 21st Century Skills must be 0 or exactly 5 (the server rule)", () => {
  const five = ["Innovation", "Team Work", "Multitasking", "Work Ethics", "Self Motivation"];
  assert.deepEqual(getProfileFormErrors({ twentyFirstCenturySkills: [] }, {}), {});
  assert.deepEqual(getProfileFormErrors({ twentyFirstCenturySkills: five }, {}), {});
  assert.equal(getProfileFormErrors({ twentyFirstCenturySkills: five.slice(0, 4) }, {}).twentyFirstCenturySkills.key, "wizardErrors.twentyFirstCenturySkills");
  assert.ok(getProfileFormErrors({ twentyFirstCenturySkills: [...five, "Problem Solving"] }, {}).twentyFirstCenturySkills);
});

test("profile form: 'Others' choices need their text; stale text is fine", () => {
  assert.equal(getProfileFormErrors({ technicalSkillsInformal: ["Others"], technicalSkillsOther: "" }, {}).technicalSkillsOther.key, "wizardErrors.technicalSkillsOther");
  assert.equal(getProfileFormErrors({ languageCertifications: { tests: ["Others"], othersLabel: " " } }, {}).languageOthersLabel.key, "wizardErrors.languageOthersLabel");
  assert.equal(getProfileFormErrors({ dialects: ["Others"], dialectOther: "" }, {}).dialectOther.key, "wizardErrors.dialectOther");
  assert.equal(getProfileFormErrors({ disability: ["Others"], disabilityOther: "" }, {}).disabilityOther.key, "wizardErrors.disabilityOther");
  assert.deepEqual(getProfileFormErrors({ technicalSkillsInformal: ["Carpentry"], technicalSkillsOther: "old", dialects: ["Tagalog"], dialectOther: "old" }, {}), {});
  assert.deepEqual(getProfileFormErrors({
    technicalSkillsInformal: ["Others"], technicalSkillsOther: "Welding",
    languageCertifications: { tests: ["Others"], othersLabel: "DELF" },
    dialects: ["Others"], dialectOther: "Cebuano",
    disability: ["Others"], disabilityOther: "Chronic illness",
  }, {}), {});
});

test("profile form: license number or expiry without an eligibility name is flagged and opens the training tab", () => {
  const errors = getProfileFormErrors({ eligibilities: [{ name: "CSE", licenseNumber: "1" }, { name: "", licenseNumber: "7" }] }, {});
  assert.deepEqual(Object.keys(errors), ["eligibilityName-1"]);
  assert.equal(errors["eligibilityName-1"].key, "wizardErrors.eligibilityName");
  assert.equal(firstErrorTab(errors), "training");
  assert.equal(firstErrorTab({ languageOthersLabel: {} }), "training");
});

test("firstErrorTab orders the Rev 3 tabs by field order", () => {
  assert.equal(firstErrorTab({ nsrpConsent: {}, jobPreferences: {} }), "career");
  assert.equal(firstErrorTab({ nsrpConsent: {} }), "documents");
  assert.equal(firstErrorTab({ activelyLookingForWork: {}, jobPreferences: {} }), "nsrp");
});

test("profile form: a legacy 'Others' with no text still saves when the person did not touch that field", () => {
  const legacy = { disability: ["Others"], disabilityOther: "" };
  assert.deepEqual(getProfileFormErrors({ ...legacy, about: "edited" }, { original: legacy }), {});
  // Changing the answer brings the rule back.
  assert.equal(getProfileFormErrors({ disability: ["Others", "Hearing"], disabilityOther: "" }, { original: legacy }).disabilityOther.key, "wizardErrors.disabilityOther");
  // No original to compare with: the rule applies.
  assert.ok(getProfileFormErrors(legacy, {}).disabilityOther);
});

test("profile form: untouched training groups are not re-validated, changed ones are", () => {
  const original = {
    eligibilities: [{ name: "", licenseNumber: "9" }, { name: "CSE" }],
    dialects: ["Others"], dialectOther: "",
    languageCertifications: { tests: ["Others"], othersLabel: "" },
  };
  assert.deepEqual(getProfileFormErrors({ ...original }, { original }), {});
  const edited = { ...original, eligibilities: [original.eligibilities[0], { name: "CSE", licenseNumber: "3", expiryDate: "" }, { name: "", expiryDate: "2030-01-01" }] };
  assert.deepEqual(Object.keys(getProfileFormErrors(edited, { original })), ["eligibilityName-2"]);
  assert.ok(getProfileFormErrors({ ...original, dialects: ["Others", "Bikol"] }, { original }).dialectOther);
});

test("profile form: a Yes with no readable duration is flagged only after the person changed the answer or the duration", () => {
  const original = { activelyLookingForWork: true, lookingDuration: "" };
  // legacy profile (Yes, blank or free-text duration), nothing about it touched: saves other edits
  assert.deepEqual(getProfileFormErrors({ ...original }, { original }), {});
  const legacyText = { activelyLookingForWork: true, lookingDuration: "a few weeks" };
  assert.deepEqual(getProfileFormErrors({ ...legacyText }, { original: legacyText }), {});
  // the answer changed to Yes with no duration: flagged
  const was = { activelyLookingForWork: false, lookingDuration: "" };
  assert.equal(
    getProfileFormErrors({ activelyLookingForWork: true, lookingDuration: "" }, { original: was }).lookingDuration.key,
    "wizardErrors.lookingDuration",
  );
  // the duration was touched and emptied: flagged
  const saved = { activelyLookingForWork: true, lookingDuration: "3 months" };
  assert.ok(getProfileFormErrors({ activelyLookingForWork: true, lookingDuration: "" }, { original: saved }).lookingDuration);
  // a valid duration, or No, is fine
  assert.deepEqual(getProfileFormErrors({ activelyLookingForWork: true, lookingDuration: "2 years" }, { original: was }), {});
  assert.deepEqual(getProfileFormErrors({ activelyLookingForWork: false, lookingDuration: "" }, { original: saved }), {});
  // without `original` every rule applies
  assert.ok(getProfileFormErrors({ activelyLookingForWork: true, lookingDuration: "" }, {}).lookingDuration);
});

test("work history dates: only entries changed this session are checked", () => {
  const legacy = { companyName: "Old Co", dateFrom: "2020-05", dateTo: "2020-01" };
  const original = { workHistory: [legacy] };
  // a stored entry with odd dates does not block an unrelated edit
  assert.deepEqual(getProfileFormErrors({ workHistory: [{ ...legacy, companyName: "New name" }] }, { original }), {});
  // editing its dates, or adding a new bad entry, is flagged
  const edited = getProfileFormErrors({ workHistory: [{ ...legacy, dateTo: "2020-02" }] }, { original });
  assert.equal(edited["workHistoryDateTo-0"].key, "wizardErrors.workHistoryToBeforeFrom");
  const added = getProfileFormErrors({ workHistory: [legacy, { dateFrom: "2999-01", dateTo: "" }] }, { original });
  assert.equal(added["workHistoryDateFrom-1"].key, "wizardErrors.workHistoryFromFuture");
  // without `original` every entry is checked
  assert.ok(getProfileFormErrors({ workHistory: [legacy] }, {})["workHistoryDateTo-0"]);
});

test("training duration: TO before FROM is flagged only when changed; errors open the right tab", () => {
  const was = { durationFrom: "2022-05-10", durationTo: "2022-05-01" };
  assert.deepEqual(getProfileFormErrors({ vocationalTrainings: [was] }, { original: { vocationalTrainings: [was] } }), {});
  const found = getProfileFormErrors({ vocationalTrainings: [{ ...was, durationTo: "2022-05-02" }] }, { original: { vocationalTrainings: [was] } });
  assert.equal(found["trainingDurationTo-0"].key, "wizardErrors.trainingToBeforeFrom");
  assert.equal(firstErrorTab(found), "training");
  assert.equal(firstErrorTab({ "workHistoryDateFrom-1": { key: "x" } }), "career");
  assert.equal(firstErrorTab({ "workHistoryDateTo-0": { key: "x" }, "eligibilityRating-0": { key: "y" } }), "career");
});

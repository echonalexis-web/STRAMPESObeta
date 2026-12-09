import test from "node:test";
import assert from "node:assert/strict";
import {
  getConsentError,
  getStepErrors,
  isStepComplete,
  firstIncompleteStep,
  reachability,
  earlierStepNeedingAttention,
} from "./wizardSteps.js";

const presentAddress = { region: "IV-B", province: "Marinduque", municipality: "Boac", barangay: "Poblacion" };

// A fully complete draft. Date of birth is far enough in the past for the age rule.
const complete = () => ({
  form: {
    surname: "Dela Cruz",
    firstName: "Ana",
    phone: "917 123 4567",
    dateOfBirth: "2000-01-01",
    gender: "Female",
    address: "Brgy. Poblacion",
    jobPreferences: [{ occupation: "Clerk", industry: "Government Services" }],
    availabilityStatus: "Actively Looking",
    educationalAttainment: "College Graduate",
    currentlyInSchool: false,
    workExperience: "Fresh Graduate",
    civilStatus: "Single",
    citizenship: "Filipino",
    placeOfBirth: "Boac",
    presentAddress,
    employmentStatus: "unemployed",
    unemploymentReason: "fresh_grad",
    activelyLookingForWork: true,
    lookingDuration: "3 months",
    willingToWorkImmediately: true,
    twentyFirstCenturySkills: ["Innovation", "Team Work", "Multitasking", "Work Ethics", "Self Motivation"],
    technicalSkillsInformal: [],
    technicalSkillsOther: "",
    eligibilities: [],
    languageCertifications: { tests: [], othersLabel: "", validityDate: "" },
    dialects: [],
    dialectOther: "",
    disability: [],
    disabilityOther: "",
    nsrpConsent: true,
  },
  preferredIndustries: ["Government Services"],
  skills: ["encoding"],
});

const statuses = (current, state) => reachability(current, state).map((s) => s.status);

test("a complete draft has no errors on any step", () => {
  const state = complete();
  for (let step = 1; step <= 9; step += 1) assert.deepEqual(getStepErrors(step, state), {}, `step ${step}`);
  assert.equal(firstIncompleteStep(state), null);
});

test("step 1 errors are keyed by field and carry specific message keys", () => {
  const state = complete();
  state.form.surname = "  ";
  state.form.phone = "";
  state.form.gender = "";
  const errors = getStepErrors(1, state);
  assert.deepEqual(Object.keys(errors).sort(), ["gender", "phone", "surname"]);
  assert.equal(errors.surname.key, "wizardErrors.surname");
  assert.equal(errors.phone.key, "phoneInput.errors.required");
});

test("phone: PH rule, weak number, and an unchanged legacy value", () => {
  const state = complete();
  state.form.phone = "812 345 6789";
  assert.equal(getStepErrors(1, state).phone.key, "phoneInput.errors.phFormat");
  state.form.phone = "912 345 6789";
  assert.equal(getStepErrors(1, state).phone.key, "phoneInput.errors.weak");
  // The account already holds a legacy landline: unchanged, still plausible, allowed.
  state.form.phone = "02 8123 4567";
  assert.equal(getStepErrors(1, state).phone?.key, "phoneInput.errors.phFormat");
  assert.deepEqual(getStepErrors(1, state, { originalPhone: "02 8123 4567" }), {});
});

test("step 8: Not applicable needs no type or reason; employed and unemployed still do", () => {
  const state = complete();
  state.form.employmentStatus = "not_applicable";
  state.form.unemploymentReason = "";
  assert.deepEqual(getStepErrors(8, state), {});
  state.form.employmentStatus = "employed";
  assert.equal(getStepErrors(8, state).employmentType.key, "wizardErrors.employmentType");
  state.form.employmentStatus = "unemployed";
  assert.equal(getStepErrors(8, state).unemploymentReason.key, "wizardErrors.unemploymentReason");
  state.form.unemploymentReason = "not_applicable";
  assert.deepEqual(getStepErrors(8, state), {});
  state.form.unemploymentReason = "laidoff_abroad";
  assert.equal(getStepErrors(8, state).laidoffCountry.key, "wizardErrors.laidoffCountry");
});

test("step 5 accepts Not applicable as an answer", () => {
  const state = complete();
  state.form.workExperience = "Not applicable";
  assert.deepEqual(getStepErrors(5, state), {});
  state.form.workExperience = "";
  assert.ok(getStepErrors(5, state).workExperience);
});

test("step 7: civil status Other needs the specify text; address must be complete", () => {
  const state = complete();
  state.form.civilStatus = "Other";
  assert.ok(getStepErrors(7, state).civilStatusOther);
  state.form.civilStatusOther = "Separated";
  state.form.presentAddress = { ...presentAddress, barangay: "" };
  assert.deepEqual(Object.keys(getStepErrors(7, state)), ["presentAddress"]);
});

test("Step 5 to Step 1 and back to Step 5 is allowed when steps 1-4 are complete", () => {
  const state = complete();
  const onStep5 = reachability(5, state);
  assert.equal(onStep5[0].reachable, true); // can jump to Step 1
  const onStep1 = reachability(1, state);
  assert.equal(onStep1[4].reachable, true); // and straight back to Step 5
  assert.equal(onStep1[8].reachable, true); // optional steps never block, so even Step 9
});

test("the current step is never a link", () => {
  const info = reachability(3, complete());
  assert.equal(info[2].status, "current");
  assert.equal(info[2].reachable, false);
});

test("an incomplete required step locks everything after it and names the blocker", () => {
  const state = complete();
  state.skills = [];
  const info = reachability(1, state);
  assert.equal(info[1].reachable, true); // step 2 is before the gap
  assert.equal(info[2].reachable, true); // step 3 itself is reachable (steps 1-2 complete)
  assert.equal(info[3].status, "locked");
  assert.equal(info[3].blockedBy, 3);
  assert.equal(info[8].blockedBy, 3);
});

test("optional steps 6 and 9 never lock later steps", () => {
  const state = complete();
  const info = reachability(1, state);
  assert.equal(info[6].reachable, true); // step 7 reachable though step 6 was never filled
});

test("editing step 1 into an incomplete state locks later steps again", () => {
  const state = complete();
  assert.equal(statuses(5, state)[7], "done");
  state.form.surname = "";
  const after = reachability(5, state);
  assert.equal(after[1].status, "locked");
  assert.equal(after[1].blockedBy, 1);
  assert.equal(earlierStepNeedingAttention(5, state), 1);
  assert.equal(earlierStepNeedingAttention(1, state), null);
});

test("completed required steps show as done; the first gap is available", () => {
  const state = complete();
  state.form.workExperience = "";
  const s = statuses(1, state);
  assert.equal(s[1], "done");
  assert.equal(s[4], "available"); // step 5 incomplete but reachable
  assert.equal(s[5], "locked"); // step 6 behind the incomplete step 5
  assert.equal(isStepComplete(5, state), false);
});

// ---- NSRP Form 1 Rev 3 fields ----

test("step 3: exactly five 21st Century Skills; 'Others' technical skill needs its text", () => {
  const state = complete();
  state.form.twentyFirstCenturySkills = ["Innovation", "Team Work", "Multitasking", "Work Ethics"];
  assert.equal(getStepErrors(3, state).twentyFirstCenturySkills.key, "wizardErrors.twentyFirstCenturySkills");
  state.form.twentyFirstCenturySkills = [];
  assert.ok(getStepErrors(3, state).twentyFirstCenturySkills);
  state.form.twentyFirstCenturySkills = ["Innovation", "Team Work", "Multitasking", "Work Ethics", "Self Motivation", "Problem Solving"];
  assert.ok(getStepErrors(3, state).twentyFirstCenturySkills);
  state.form.twentyFirstCenturySkills = ["Innovation", "Team Work", "Multitasking", "Work Ethics", "Self Motivation"];
  assert.deepEqual(getStepErrors(3, state), {});

  state.form.technicalSkillsInformal = ["Carpentry", "Others"];
  assert.equal(getStepErrors(3, state).technicalSkillsOther.key, "wizardErrors.technicalSkillsOther");
  state.form.technicalSkillsOther = "  ";
  assert.ok(getStepErrors(3, state).technicalSkillsOther);
  state.form.technicalSkillsOther = "Welding rods";
  assert.deepEqual(getStepErrors(3, state), {});
  // Stale text without "Others" ticked is not an error.
  state.form.technicalSkillsInformal = ["Carpentry"];
  state.form.technicalSkillsOther = "";
  assert.deepEqual(getStepErrors(3, state), {});
});

test("step 4: needs a job preference row with an occupation; an older draft's preferredOccupations still counts", () => {
  const state = complete();
  state.form.jobPreferences = [{ occupation: "", industry: "Government Services" }];
  assert.equal(getStepErrors(4, state).jobPreferences.key, "wizardErrors.occupations");
  state.form.jobPreferences = [];
  assert.ok(getStepErrors(4, state).jobPreferences);
  state.form.jobPreferences = [{ occupation: "  ", industry: "" }, { occupation: "Clerk", industry: "" }];
  assert.deepEqual(getStepErrors(4, state), {});

  const legacy = complete();
  delete legacy.form.jobPreferences;
  legacy.form.preferredOccupations = ["Clerk"];
  assert.deepEqual(getStepErrors(4, legacy), {});
  legacy.form.preferredOccupations = [];
  assert.ok(getStepErrors(4, legacy).jobPreferences);
});

test("step 4 still requires availability status", () => {
  const state = complete();
  state.form.availabilityStatus = "";
  assert.equal(getStepErrors(4, state).availabilityStatus.key, "wizardErrors.availability");
});

test("step 5: 'currently in school' must be answered (false is an answer)", () => {
  const state = complete();
  state.form.currentlyInSchool = undefined;
  assert.equal(getStepErrors(5, state).currentlyInSchool.key, "wizardErrors.currentlyInSchool");
  state.form.currentlyInSchool = null;
  assert.ok(getStepErrors(5, state).currentlyInSchool);
  state.form.currentlyInSchool = false;
  assert.deepEqual(getStepErrors(5, state), {});
  state.form.currentlyInSchool = true;
  assert.deepEqual(getStepErrors(5, state), {});
});

test("step 6: license number or expiry without an eligibility name is flagged on that row", () => {
  const state = complete();
  state.form.eligibilities = [
    { name: "CSE - Professional", licenseNumber: "123", expiryDate: "2030-01-01" },
    { name: "", licenseNumber: "A-1", expiryDate: "" },
    { name: " ", licenseNumber: "", expiryDate: "2031-05-01" },
    { name: "", licenseNumber: "", expiryDate: "" },
  ];
  const errors = getStepErrors(6, state);
  assert.deepEqual(Object.keys(errors).sort(), ["eligibilityName-1", "eligibilityName-2"]);
  assert.equal(errors["eligibilityName-1"].key, "wizardErrors.eligibilityName");
  state.form.eligibilities[1].name = "Driver License";
  state.form.eligibilities[2].name = "TESDA NC II";
  assert.deepEqual(getStepErrors(6, state), {});
});

test("step 6: 'Others' language test needs a label; 'Others' dialect needs its text", () => {
  const state = complete();
  state.form.languageCertifications = { tests: ["Test of English as a Foreign Language (TOEFL)", "Others"], othersLabel: "", validityDate: "" };
  assert.equal(getStepErrors(6, state).languageOthersLabel.key, "wizardErrors.languageOthersLabel");
  state.form.languageCertifications.othersLabel = "DELF";
  assert.deepEqual(getStepErrors(6, state), {});
  state.form.dialects = ["Tagalog", "Others"];
  assert.equal(getStepErrors(6, state).dialectOther.key, "wizardErrors.dialectOther");
  state.form.dialectOther = "Cebuano";
  assert.deepEqual(getStepErrors(6, state), {});
  // Step 6 stays optional: an empty/legacy form has no errors.
  const bare = complete();
  delete bare.form.languageCertifications;
  delete bare.form.dialects;
  delete bare.form.eligibilities;
  assert.deepEqual(getStepErrors(6, bare), {});
});

test("step 6 keeps the eligibility rating check", () => {
  const state = complete();
  state.form.eligibilities = [{ name: "CSE", rating: "120" }];
  assert.ok(getStepErrors(6, state)["eligibilityRating-0"]);
});

test("step 8: actively-looking and willing-to-work-immediately must be answered; availableWhen only when not willing", () => {
  const state = complete();
  state.form.activelyLookingForWork = undefined;
  state.form.willingToWorkImmediately = null;
  const errors = getStepErrors(8, state);
  assert.equal(errors.activelyLookingForWork.key, "wizardErrors.activelyLookingForWork");
  assert.equal(errors.willingToWorkImmediately.key, "wizardErrors.willingToWorkImmediately");
  assert.equal(errors.availableWhen, undefined);

  state.form.activelyLookingForWork = false; // a "No" answer is an answer; lookingDuration is not required
  state.form.lookingDuration = "";
  state.form.willingToWorkImmediately = true;
  assert.deepEqual(getStepErrors(8, state), {});

  state.form.willingToWorkImmediately = false;
  assert.equal(getStepErrors(8, state).availableWhen.key, "wizardErrors.availableWhen");
  state.form.availableWhen = "  ";
  assert.ok(getStepErrors(8, state).availableWhen);
  state.form.availableWhen = "March 2027";
  assert.deepEqual(getStepErrors(8, state), {});
});

test("step 8: actively looking = Yes needs a readable duration (number 1 to 99 plus a unit); No does not", () => {
  const state = complete();
  state.form.lookingDuration = "";
  assert.equal(getStepErrors(8, state).lookingDuration.key, "wizardErrors.lookingDuration");
  state.form.lookingDuration = "a few weeks"; // old free text that cannot be read counts as missing
  assert.ok(getStepErrors(8, state).lookingDuration);
  state.form.lookingDuration = "0 months";
  assert.ok(getStepErrors(8, state).lookingDuration);
  state.form.lookingDuration = "3 months";
  assert.deepEqual(getStepErrors(8, state), {});
  state.form.lookingDuration = "1 year";
  assert.deepEqual(getStepErrors(8, state), {});
  state.form.activelyLookingForWork = false;
  state.form.lookingDuration = "";
  assert.equal(getStepErrors(8, state).lookingDuration, undefined);
});

test("step 8: disability 'Others' needs its text", () => {
  const state = complete();
  state.form.disability = ["Visual", "Others"];
  assert.equal(getStepErrors(8, state).disabilityOther.key, "wizardErrors.disabilityOther");
  state.form.disabilityOther = "Chronic illness";
  assert.deepEqual(getStepErrors(8, state), {});
  state.form.disability = ["Visual"];
  state.form.disabilityOther = "";
  assert.deepEqual(getStepErrors(8, state), {});
});

test("consent is checked by getConsentError, not by step completeness", () => {
  const state = complete();
  assert.equal(getConsentError(state.form), null);
  state.form.nsrpConsent = false;
  assert.equal(getConsentError(state.form).key, "wizardErrors.nsrpConsent");
  state.form.nsrpConsent = undefined;
  assert.ok(getConsentError(state.form));
  assert.ok(getConsentError(undefined));
  // The photo step (10) stays optional and complete regardless of consent.
  assert.deepEqual(getStepErrors(10, state), {});
  assert.equal(firstIncompleteStep(state), null);
});

test("step 5 flags a future work-history FROM and a TO before FROM under the right row field", () => {
  const state = complete();
  state.form.workHistory = [
    { dateFrom: "2020-01", dateTo: "" },
    { dateFrom: "2999-01", dateTo: "" },
    { dateFrom: "2021-05", dateTo: "2021-02" },
  ];
  const errors = getStepErrors(5, state);
  assert.deepEqual(Object.keys(errors), ["workHistoryDateFrom-1", "workHistoryDateTo-2"]);
  assert.equal(errors["workHistoryDateFrom-1"].key, "wizardErrors.workHistoryFromFuture");
  assert.equal(errors["workHistoryDateTo-2"].key, "wizardErrors.workHistoryToBeforeFrom");
  state.form.workHistory = [{ dateFrom: "2020-01", dateTo: "" }, { dateFrom: "2020-01-15", dateTo: "2020-01" }];
  assert.deepEqual(getStepErrors(5, state), {});
});

test("step 6 flags a training TO before FROM; legacy yyyy-mm rows compare by month", () => {
  const state = complete();
  state.form.vocationalTrainings = [{ durationFrom: "2022-05-10", durationTo: "2022-05-01" }, { durationFrom: "2022-05", durationTo: "2022-05-31" }];
  assert.deepEqual(Object.keys(getStepErrors(6, state)), ["trainingDurationTo-0"]);
  assert.equal(getStepErrors(6, state)["trainingDurationTo-0"].key, "wizardErrors.trainingToBeforeFrom");
});

test("step 1 flags a date of birth in the future with its own message", () => {
  const state = complete();
  state.form.dateOfBirth = "2999-01-01";
  assert.equal(getStepErrors(1, state).dateOfBirth.key, "wizardErrors.dateOfBirthFuture");
});

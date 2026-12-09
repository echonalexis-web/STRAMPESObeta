import test from "node:test";
import assert from "node:assert/strict";
import { getStepErrors } from "./wizardSteps.js";
import { twentyFirstCenturySkillsErrors, lookingDurationErrors } from "./nsrpRev3Errors.js";
import { serializeDuration, parseDuration } from "./duration.js";
import { buildRev3Payload } from "./onboardingRev3.js";

// The form rules of the onboarding Steps 3, 4 and 8 in one place (pure, no DOM). The matching
// component behaviour (the sixth pill is blocked, switching to No clears the duration) is covered in
// components/nsrp/*.ui.test.jsx.

const FIVE = ["Innovation", "Team Work", "Multitasking", "Work Ethics", "Self Motivation"];
const SIX = [...FIVE, "Problem Solving"];

test("21st Century Skills: exactly five passes; 0 to 4 and 6 fail with the 'Pick 5' message key", () => {
  assert.deepEqual(twentyFirstCenturySkillsErrors({ twentyFirstCenturySkills: FIVE }), {});
  for (let count = 0; count <= 4; count += 1) {
    const errors = twentyFirstCenturySkillsErrors({ twentyFirstCenturySkills: FIVE.slice(0, count) });
    assert.equal(errors.twentyFirstCenturySkills.key, "wizardErrors.twentyFirstCenturySkills", `${count} picked`);
    assert.equal(errors.twentyFirstCenturySkills.params.count, 5);
  }
  assert.ok(twentyFirstCenturySkillsErrors({ twentyFirstCenturySkills: SIX }).twentyFirstCenturySkills);
  // duplicates do not count twice
  assert.ok(twentyFirstCenturySkillsErrors({ twentyFirstCenturySkills: [...FIVE.slice(0, 4), FIVE[0]] }).twentyFirstCenturySkills);
});

test("21st Century Skills on Edit profile: none is allowed, 1 to 4 is not", () => {
  assert.deepEqual(twentyFirstCenturySkillsErrors({ twentyFirstCenturySkills: [] }, { allowNone: true }), {});
  assert.ok(twentyFirstCenturySkillsErrors({ twentyFirstCenturySkills: FIVE.slice(0, 2) }, { allowNone: true }).twentyFirstCenturySkills);
});

test("job preferences: at least one occupation is required (the industry plays no part)", () => {
  const base = () => ({ form: { jobPreferences: [], availabilityStatus: "Actively Looking" } });
  assert.equal(getStepErrors(4, base()).jobPreferences.key, "wizardErrors.occupations");
  const blank = base();
  blank.form.jobPreferences = [{ occupation: "  ", industry: "" }];
  assert.ok(getStepErrors(4, blank).jobPreferences);
  const industryOnly = base();
  industryOnly.form.jobPreferences = [{ occupation: "", industry: "Retail" }];
  assert.ok(getStepErrors(4, industryOnly).jobPreferences);
  const one = base();
  one.form.jobPreferences = [{ occupation: "Welder", industry: "" }];
  assert.equal(getStepErrors(4, one).jobPreferences, undefined);
});

test("job preferences: a row loaded with an industry is sent with it unchanged; a new row is sent with ''", () => {
  const payload = buildRev3Payload({
    jobPreferences: [{ occupation: "Welder", industry: "Construction" }, { occupation: "Cook", industry: "" }],
  });
  assert.deepEqual(JSON.parse(payload.jobPreferences), [
    { occupation: "Welder", industry: "Construction" },
    { occupation: "Cook", industry: "" },
  ]);
});

test("duration of the job search serializes to '3 months' and reads back", () => {
  assert.equal(serializeDuration({ value: "3", unit: "months" }), "3 months");
  assert.equal(serializeDuration({ value: "1", unit: "years" }), "1 year");
  assert.equal(serializeDuration({ value: "", unit: "months" }), "");
  assert.deepEqual(parseDuration("3 months"), { value: "3", unit: "months" });
  assert.equal(parseDuration("a few weeks"), null);
});

test("duration is required when actively looking = Yes, and not when No", () => {
  assert.equal(lookingDurationErrors({ activelyLookingForWork: true, lookingDuration: "" }).lookingDuration.key, "wizardErrors.lookingDuration");
  assert.equal(lookingDurationErrors({ activelyLookingForWork: true, lookingDuration: "100 days" }).lookingDuration.key, "wizardErrors.lookingDuration");
  assert.deepEqual(lookingDurationErrors({ activelyLookingForWork: true, lookingDuration: "3 months" }), {});
  assert.deepEqual(lookingDurationErrors({ activelyLookingForWork: false, lookingDuration: "" }), {});
  assert.deepEqual(lookingDurationErrors({ activelyLookingForWork: null, lookingDuration: "" }), {});
});

// "Switching to No clears the duration" is a component transition, tested for real in
// components/nsrp/ActivelyLookingFields.ui.test.jsx (onChange patch carries lookingDuration "").

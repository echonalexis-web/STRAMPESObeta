import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRev3Payload,
  seedJobPreferences,
  educationOptionsFor,
  educationLabel,
  civilStatusOptionsFor,
  appointmentStatusOptionsFor,
  sortWorkHistory,
  endedOverTenYearsAgo,
  monthValue,
} from "./onboardingRev3.js";

const full = () => ({
  currentlyInSchool: false,
  currentlyInTraining: true,
  awardsHonors: " Dean's lister ",
  activelyLookingForWork: true,
  lookingDuration: "3 months",
  willingToWorkImmediately: false,
  availableWhen: "January",
  twentyFirstCenturySkills: ["Innovation", "Team Work", "Multitasking", "Work Ethics", "Self Motivation"],
  technicalSkillsInformal: ["Welding", "Others"],
  technicalSkillsOther: "Rewinding",
  dialects: ["Tagalog"],
  dialectOther: "",
  languageCertifications: { tests: ["Japanese Language Proficiency Test (JLPT)"], othersLabel: "", validityDate: "2027-05-01" },
  disabilityOther: "",
  jobPreferences: [],
  nsrpConsent: true,
});

test("payload sends every Rev 3 field as the server expects (JSON text, true/false)", () => {
  const p = buildRev3Payload(full());
  assert.equal(p.currentlyInSchool, "false");
  assert.equal(p.currentlyInTraining, "true");
  assert.equal(p.activelyLookingForWork, "true");
  assert.equal(p.willingToWorkImmediately, "false");
  assert.equal(p.availableWhen, "January");
  assert.equal(p.lookingDuration, "3 months");
  assert.equal(p.awardsHonors, "Dean's lister");
  assert.deepEqual(JSON.parse(p.twentyFirstCenturySkills), full().twentyFirstCenturySkills);
  assert.deepEqual(JSON.parse(p.technicalSkillsInformal), ["Welding", "Others"]);
  assert.equal(p.technicalSkillsOther, "Rewinding");
  assert.deepEqual(JSON.parse(p.dialects), ["Tagalog"]);
  assert.equal(p.dialectOther, "");
  assert.deepEqual(JSON.parse(p.languageCertifications), {
    tests: ["Japanese Language Proficiency Test (JLPT)"],
    othersLabel: "",
    validityDate: "2027-05-01",
  });
  assert.equal(p.nsrpConsent, "true");
});

test("payload omits jobPreferences when no row has text (so the server keeps legacy preferredOccupations)", () => {
  assert.equal("jobPreferences" in buildRev3Payload(full()), false);
  const blankRows = { ...full(), jobPreferences: [{ occupation: " ", industry: "" }] };
  assert.equal("jobPreferences" in buildRev3Payload(blankRows), false);
});

test("payload includes tidy jobPreferences when a row has text, dropping blank rows", () => {
  const p = buildRev3Payload({
    ...full(),
    jobPreferences: [{ occupation: " Welder ", industry: "Construction" }, { occupation: "", industry: "" }, { occupation: "", industry: "Retail" }],
  });
  assert.deepEqual(JSON.parse(p.jobPreferences), [
    { occupation: "Welder", industry: "Construction" },
    { occupation: "", industry: "Retail" },
  ]);
});

test("payload leaves nsrpConsent out until it is ticked, and sends '' for an unanswered yes/no", () => {
  const p = buildRev3Payload({ ...full(), nsrpConsent: false, currentlyInSchool: null });
  assert.equal("nsrpConsent" in p, false);
  assert.equal(p.currentlyInSchool, "");
});

test("payload tolerates a draft from an older build with none of the new fields", () => {
  const p = buildRev3Payload({});
  assert.equal(p.twentyFirstCenturySkills, "[]");
  assert.equal(p.languageCertifications, JSON.stringify({ tests: [], othersLabel: "", validityDate: "" }));
  assert.equal("jobPreferences" in p, false);
  assert.equal("nsrpConsent" in p, false);
});

test("seedJobPreferences turns legacy occupations into rows (industry blank), max three, only without rows", () => {
  assert.deepEqual(seedJobPreferences({ preferredOccupations: ["Cook", "Welder", "Driver", "Clerk"] }), [
    { occupation: "Cook", industry: "" },
    { occupation: "Welder", industry: "" },
    { occupation: "Driver", industry: "" },
  ]);
  assert.deepEqual(seedJobPreferences({ jobPreferences: [{ occupation: "A", industry: "B" }], preferredOccupations: ["Cook"] }), [
    { occupation: "A", industry: "B" },
  ]);
  assert.deepEqual(seedJobPreferences({}), []);
});

test("education options follow Rev 3 order; legacy values appear only when currently selected", () => {
  const values = (current) => educationOptionsFor(current).map((o) => o.value);
  assert.deepEqual(values(""), [
    "No formal education", "Elementary Level", "Elementary Graduate", "High School Level", "High School Graduate",
    "College Level", "Vocational / TESDA", "College Graduate", "Post Graduate",
  ]);
  assert.equal(values("Master's Degree").at(-1), "Master's Degree");
  assert.equal(values("Post Graduate").length, 9);
  assert.equal(educationLabel("Vocational / TESDA"), "Technical-vocational graduate");
  assert.equal(educationLabel("College Level"), "College Level");
});

test("civil status offers the five Rev 3 choices; a legacy value shows only when selected", () => {
  assert.deepEqual(civilStatusOptionsFor(""), ["Single", "Married", "Widowed", "Separated", "Other"]);
  assert.deepEqual(civilStatusOptionsFor("Divorced").at(-1), "Divorced");
  assert.equal(civilStatusOptionsFor("Married").length, 5);
});

test("appointment status offers the four Rev 3 choices; a legacy status stays visible", () => {
  assert.deepEqual(appointmentStatusOptionsFor(""), ["Permanent", "Contractual", "Part-time", "Probationary"]);
  assert.deepEqual(appointmentStatusOptionsFor("Casual").at(-1), "Casual");
});

test("sortWorkHistory puts the most recent first (ongoing first), undated last, and is stable", () => {
  const rows = [
    { companyName: "old", dateFrom: "2015-01", dateTo: "2016-01" },
    { companyName: "undated", dateFrom: "", dateTo: "" },
    { companyName: "current", dateFrom: "2023-02", dateTo: "" },
    { companyName: "mid", dateFrom: "2018-01", dateTo: "2020-06" },
    { companyName: "mid-b", dateFrom: "2019-01", dateTo: "2020-06" },
  ];
  assert.deepEqual(sortWorkHistory(rows).map((r) => r.companyName), ["current", "mid-b", "mid", "old", "undated"]);
  assert.equal(rows[0].companyName, "old", "does not mutate the input");
});

test("endedOverTenYearsAgo: only an end date more than ten years back counts", () => {
  const now = new Date("2026-12-08T00:00:00Z");
  assert.equal(endedOverTenYearsAgo({ dateTo: "2016-11" }, now), true);
  assert.equal(endedOverTenYearsAgo({ dateTo: "2016-12" }, now), false);
  assert.equal(endedOverTenYearsAgo({ dateTo: "2020-01" }, now), false);
  assert.equal(endedOverTenYearsAgo({ dateTo: "" }, now), false);
  assert.equal(endedOverTenYearsAgo({ dateTo: "2010-03-15" }, now), true);
});

test("monthValue keeps yyyy-mm from a legacy yyyy-mm-dd and blanks anything else", () => {
  assert.equal(monthValue("2020-03-15"), "2020-03");
  assert.equal(monthValue("2020-03"), "2020-03");
  assert.equal(monthValue("nonsense"), "");
  assert.equal(monthValue(undefined), "");
});

test("buildRev3Payload: clearJobPreferences sends [] only when asked and no row has text", () => {
  assert.equal("jobPreferences" in buildRev3Payload({ jobPreferences: [] }), false);
  assert.equal(buildRev3Payload({ jobPreferences: [] }, { clearJobPreferences: true }).jobPreferences, "[]");
  assert.equal(buildRev3Payload({ jobPreferences: [{ occupation: " ", industry: "" }] }, { clearJobPreferences: true }).jobPreferences, "[]");
  assert.deepEqual(
    JSON.parse(buildRev3Payload({ jobPreferences: [{ occupation: "Cook", industry: "" }] }, { clearJobPreferences: true }).jobPreferences),
    [{ occupation: "Cook", industry: "" }],
  );
});

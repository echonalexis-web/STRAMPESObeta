// NSRP Form 1 Rev 3 alignment, Task 1: schema, enums and the server save path.
// The controller tests use the same mocked models as authController.profile.whitebox.test.js;
// the schema and enum checks use the real Mongoose models (validateSync needs no database).

jest.mock("../models/User", () => require("../testUtils/authMocks").User);
jest.mock("../models/JobseekerProfile", () => require("../testUtils/authMocks").JobseekerProfile);
jest.mock("../models/EmployerProfile", () => require("../testUtils/authMocks").EmployerProfile);
jest.mock("../models/SystemSettings", () => require("../testUtils/authMocks").SystemSettings);
jest.mock("../models/ReservedUsername", () => require("../testUtils/authMocks").ReservedUsername);
jest.mock("bcryptjs", () => require("../testUtils/authMocks").bcrypt);
jest.mock("../services/systemOptionService", () => require("../testUtils/authMocks").systemOptionService);
jest.mock("../services/bannerTemplateService", () => require("../testUtils/authMocks").bannerTemplateService);
jest.mock("../services/avatarPresetService", () => require("../testUtils/authMocks").avatarPresetService);
jest.mock("../services/storageService", () => require("../testUtils/authMocks").storageService);
jest.mock("../services/auditService", () => require("../testUtils/authMocks").auditService);
jest.mock("../services/notificationService", () => require("../testUtils/authMocks").notificationService);
jest.mock("../services/sessionService", () => require("../testUtils/authMocks").sessionService);
jest.mock("../services/mailService", () => require("../testUtils/authMocks").mailService);
jest.mock("../services/loginLockService", () => require("../testUtils/authMocks").loginLock);
jest.mock("../services/accountAlertService", () => require("../testUtils/authMocks").accountAlerts);
jest.mock("../services/idOcrService", () => require("../testUtils/authMocks").idOcr);
jest.mock("../utils/logger", () => require("../testUtils/authMocks").logger);
jest.mock("../utils/passwordPolicy", () => require("../testUtils/authMocks").passwordPolicy);
jest.mock("../utils/phone", () => require("../testUtils/authMocks").phone);
jest.mock("../utils/username", () => require("../testUtils/authMocks").usernameUtil);
jest.mock("../utils/usernameSignup", () => require("../testUtils/authMocks").usernameSignup);
jest.mock("../utils/sessionUser", () => require("../testUtils/authMocks").sessionUser);
jest.mock("../utils/age", () => require("../testUtils/authMocks").age);
jest.mock("../utils/clientUrl", () => require("../testUtils/authMocks").clientUrl);
jest.mock("google-auth-library", () => require("../testUtils/authMocks").google);
// natural's barrel pulls in a native-ESM dependency Jest cannot parse; see semanticService.dimensions.test.js.
jest.mock("natural", () => ({
  PorterStemmer: require("natural/lib/natural/stemmers/porter_stemmer"),
  JaroWinklerDistance: require("natural/lib/natural/distance/jaro-winkler_distance"),
  TfIdf: require("natural/lib/natural/tfidf/tfidf"),
}));

const mocks = require("../testUtils/authMocks");
const { User, JobseekerProfile } = mocks;
const ctl = require("../controllers/authController");
const { validateUserUpdate } = require("../middleware/validation");
const { makeReq, query, call } = require("../testUtils/httpMocks");
const options = require("../data/nsrpOptions");
const { computeChecklistMatch } = require("../services/semanticService");

const RealUser = jest.requireActual("../models/User");
const RealJobseekerProfile = jest.requireActual("../models/JobseekerProfile");

const mkCurrent = (o = {}) => ({ _id: "u1", role: "jobseeker", email: "a@x.com", name: "Ann", password: "h:x", verificationStatus: "unverified", ...o });
const setup = (current = mkCurrent(), updated = { _id: "u1", role: "jobseeker" }) => {
  let calls = 0;
  User.findById.mockImplementation(() => query(calls++ === 0 ? current : updated));
};
const run = (body) => call(ctl.updateProfile, makeReq({ user: { id: "u1", _id: "u1", role: "jobseeker" }, body }));
const profileSet = () => JobseekerProfile.findOneAndUpdate.mock.calls[0][1].$set;
const userUpdate = () => User.findByIdAndUpdate.mock.calls[0][1];

const validate = (body) => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  const next = jest.fn();
  validateUserUpdate({ body, user: { role: "jobseeker" } }, res, next);
  return { res, next, payload: res.json.mock.calls[0]?.[0] };
};

const FIVE = options.TWENTY_FIRST_CENTURY_SKILLS.slice(0, 5);

let errSpy;
beforeEach(() => {
  jest.resetAllMocks();
  mocks.resetAuthMocks();
  errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errSpy.mockRestore());

describe("nsrpOptions constants", () => {
  test("lists follow the Rev 3 form wording", () => {
    expect(options.TWENTY_FIRST_CENTURY_SKILLS).toHaveLength(15);
    expect(options.TWENTY_FIRST_CENTURY_SKILLS).toEqual(expect.arrayContaining(["Innovation", "Math Functional Skill", "Social Perceptiveness"]));
    expect(options.TECHNICAL_SKILLS_INFORMAL).toEqual(expect.arrayContaining(["Carpentry", "Auto Mechanic", "Baking", "Others"]));
    expect(options.DIALECTS).toEqual(["Tagalog", "Ilocano", "Ilonggo", "Bikol", "Others"]);
    expect(options.PESO_PROGRAMS).toEqual(["SPES", "GIP", "TUPAD", "JobStart", "Others"]);
    expect(options.APPOINTMENT_STATUSES).toEqual(["Permanent", "Contractual", "Part-time", "Probationary"]);
    expect(options.LANGUAGE_TESTS).toHaveLength(6);
    expect(options.LANGUAGE_TESTS[options.LANGUAGE_TESTS.length - 1]).toBe("Others");
    expect(options.EDUCATION_LEVELS_REV3).toHaveLength(9);
    expect(options.EDUCATION_LEVELS_REV3[0]).toBe("No formal education");
    expect(options.EDUCATION_LEVELS_REV3[8]).toBe("Post Graduate");
  });
});

describe("twentyFirstCenturySkills", () => {
  test("saves 5 twenty-first-century skills", async () => {
    setup();
    const r = await run({ twentyFirstCenturySkills: JSON.stringify(FIVE) });
    expect(r.status).not.toBe(400);
    expect(profileSet().twentyFirstCenturySkills).toEqual(FIVE);
  });

  test("saves 0 skills (an unanswered question)", async () => {
    setup();
    const r = await run({ twentyFirstCenturySkills: "[]" });
    expect(r.status).not.toBe(400);
    expect(profileSet().twentyFirstCenturySkills).toEqual([]);
  });

  test.each([1, 4, 6])("rejects %i skills with 400 and field twentyFirstCenturySkills", async (n) => {
    setup();
    const r = await run({ twentyFirstCenturySkills: JSON.stringify(options.TWENTY_FIRST_CENTURY_SKILLS.slice(0, n)) });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("twentyFirstCenturySkills");
    expect(JobseekerProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test("rejects a skill that is not on the list, and a duplicate that makes the count wrong", async () => {
    setup();
    let r = await run({ twentyFirstCenturySkills: JSON.stringify([...FIVE.slice(0, 4), "Telepathy"]) });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("twentyFirstCenturySkills");
    setup();
    r = await run({ twentyFirstCenturySkills: JSON.stringify([...FIVE.slice(0, 4), FIVE[0]]) });
    expect(r.status).toBe(400);
  });

  test("validateUserUpdate also rejects 6 with field twentyFirstCenturySkills", () => {
    const { next, res, payload } = validate({ twentyFirstCenturySkills: options.TWENTY_FIRST_CENTURY_SKILLS.slice(0, 6) });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(payload.field).toBe("twentyFirstCenturySkills");
  });
});

describe("technical skills, dialects and language tests", () => {
  test("rejects a technical skill not in TECHNICAL_SKILLS_INFORMAL", async () => {
    setup();
    const r = await run({ technicalSkillsInformal: JSON.stringify(["Carpentry", "Brain Surgery"]) });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("technicalSkillsInformal");
  });

  test("saves technical skills and clears stale technicalSkillsOther when Others is not ticked", async () => {
    setup();
    await run({ technicalSkillsInformal: JSON.stringify(["Carpentry", "Baking"]), technicalSkillsOther: "stale" });
    expect(profileSet().technicalSkillsInformal).toEqual(["Carpentry", "Baking"]);
    expect(profileSet().technicalSkillsOther).toBeNull();
  });

  test("technical skill Others needs text, and keeps it when given", async () => {
    setup();
    let r = await run({ technicalSkillsInformal: JSON.stringify(["Others"]), technicalSkillsOther: "   " });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("technicalSkillsOther");
    setup();
    r = await run({ technicalSkillsInformal: JSON.stringify(["Others"]), technicalSkillsOther: " Welding of drums " });
    expect(r.status).not.toBe(400);
    expect(profileSet().technicalSkillsOther).toBe("Welding of drums");
  });

  test("dialect Others needs text; stale dialectOther is cleared; unknown dialect is rejected", async () => {
    setup();
    let r = await run({ dialects: JSON.stringify(["Tagalog", "Others"]) });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("dialectOther");
    setup();
    r = await run({ dialects: JSON.stringify(["Tagalog"]), dialectOther: "Waray" });
    expect(profileSet().dialects).toEqual(["Tagalog"]);
    expect(profileSet().dialectOther).toBeNull();
    setup();
    r = await run({ dialects: JSON.stringify(["Klingon"]) });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("dialects");
  });

  test("language certifications: Others needs a label, stale label is cleared, unknown test is rejected", async () => {
    const ielts = options.LANGUAGE_TESTS[0];
    setup();
    let r = await run({ languageCertifications: JSON.stringify({ tests: ["Others"], othersLabel: "", validityDate: "2027-01-31" }) });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("languageCertifications.othersLabel");
    setup();
    r = await run({ languageCertifications: JSON.stringify({ tests: [ielts], othersLabel: "stale", validityDate: "2027-01-31" }) });
    expect(profileSet().languageCertifications).toEqual({ tests: [ielts], othersLabel: null, validityDate: "2027-01-31" });
    setup();
    r = await run({ languageCertifications: JSON.stringify({ tests: ["Duolingo"] }) });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("languageCertifications");
  });

  test("validateUserUpdate rejects a technical skill outside the list", () => {
    const { next, payload } = validate({ technicalSkillsInformal: ["Carpentry", "Brain Surgery"] });
    expect(next).not.toHaveBeenCalled();
    expect(payload.field).toBe("technicalSkillsInformal");
  });
});

describe("legacy values keep saving", () => {
  test('keeps legacy civilStatus "Divorced" on unrelated save', async () => {
    setup();
    const r = await run({ civilStatus: "Divorced", awardsHonors: "Dean's lister" });
    expect(r.status).not.toBe(400);
    expect(profileSet()).toMatchObject({ civilStatus: "Divorced", awardsHonors: "Dean's lister" });
    expect(validate({ civilStatus: "Divorced", awardsHonors: "x" }).next).toHaveBeenCalled();
    expect(validate({ civilStatus: "Live-in" }).next).toHaveBeenCalled();
    expect(validate({ civilStatus: "Prefer not to say" }).next).toHaveBeenCalled();
  });

  test('accepts educationalAttainment "College Level" and "Post Graduate" (and the legacy "Master\'s Degree")', () => {
    for (const value of ["No formal education", "Elementary Level", "High School Level", "College Level", "Post Graduate", "Master's Degree", "Elementary Graduate"]) {
      const err = new RealUser({ educationalAttainment: value }).validateSync(["educationalAttainment"]);
      expect(err).toBeUndefined();
    }
    expect(new RealUser({ educationalAttainment: "Kindergarten" }).validateSync(["educationalAttainment"])).toBeDefined();
  });
});

describe("disability Others", () => {
  test('clears disabilityOther when "Others" is unticked', async () => {
    setup();
    await run({ disability: JSON.stringify(["Visual"]), disabilityOther: "stale" });
    expect(profileSet().disabilityOther).toBeNull();
  });
});

describe("yes/no questions and plain fields", () => {
  test("stores the four Rev 3 yes/no answers as booleans and the free text next to them", async () => {
    setup();
    await run({
      activelyLookingForWork: "true", lookingDuration: " 3 months ",
      willingToWorkImmediately: "false", availableWhen: "January",
      currentlyInSchool: "false", currentlyInTraining: "true", awardsHonors: "Cum Laude",
    });
    expect(profileSet()).toMatchObject({
      activelyLookingForWork: true, lookingDuration: "3 months",
      willingToWorkImmediately: false, availableWhen: "January",
      currentlyInSchool: false, currentlyInTraining: true, awardsHonors: "Cum Laude",
    });
  });

  test("a blank yes/no answer stores null (unanswered), a nonsense one is rejected", async () => {
    setup();
    await run({ activelyLookingForWork: "" });
    expect(profileSet().activelyLookingForWork).toBeNull();
    setup();
    const r = await run({ currentlyInSchool: "maybe" });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("currentlyInSchool");
  });

  test("training rows keep completed, eligibility rows keep licenseNumber and expiryDate", async () => {
    setup();
    await run({
      vocationalTrainings: JSON.stringify([{ course: "Welding NC II", completed: true }]),
      eligibilities: JSON.stringify([{ name: "  Civil   Service ", licenseNumber: "123", expiryDate: "2030-01-01" }]),
    });
    expect(profileSet().vocationalTrainings[0]).toMatchObject({ completed: true });
    expect(profileSet().eligibilities[0]).toEqual({ name: "Civil Service", licenseNumber: "123", expiryDate: "2030-01-01" });
  });

  test("schema carries the new paths with unanswered defaults", () => {
    const doc = new RealJobseekerProfile({ userId: "507f1f77bcf86cd799439011" });
    expect(doc.activelyLookingForWork).toBeNull();
    expect(doc.currentlyInSchool).toBeNull();
    expect(doc.twentyFirstCenturySkills).toEqual([]);
    expect(doc.jobPreferences).toEqual([]);
    expect(doc.languageCertifications.tests).toEqual([]);
    expect(doc.pesoAssessment.eligibleFor).toEqual([]);
    expect(doc.nsrpConsentAt).toBeNull();
    const bad = new RealJobseekerProfile({ userId: "507f1f77bcf86cd799439011", pesoAssessment: { eligibleFor: ["Nope"] } });
    expect(bad.validateSync()).toBeDefined();
    const four = new RealJobseekerProfile({ userId: "507f1f77bcf86cd799439011", jobPreferences: [1, 2, 3, 4].map((n) => ({ occupation: `o${n}`, industry: "i" })) });
    expect(four.validateSync()).toBeDefined();
  });
});

describe("jobPreferences", () => {
  test("jobPreferences max 3; derives preferredOccupations", async () => {
    setup();
    await run({
      jobPreferences: JSON.stringify([
        { occupation: " Clerk ", industry: "IT-BPM" },
        { occupation: "Call center agent", industry: "IT-BPM" },
        { occupation: "Saleslady", industry: "Retail" },
        { occupation: "Fourth", industry: "Retail" },
      ]),
      preferredOccupations: JSON.stringify(["ignored"]),
    });
    expect(profileSet().jobPreferences).toEqual([
      { occupation: "Clerk", industry: "IT-BPM" },
      { occupation: "Call center agent", industry: "IT-BPM" },
      { occupation: "Saleslady", industry: "Retail" },
    ]);
    expect(profileSet().preferredOccupations).toEqual(["Clerk", "Call center agent", "Saleslady"]);
    // desiredJobTitle (used by matching) follows the first derived occupation.
    expect(userUpdate().desiredJobTitle).toBe("Clerk");
  });

  test("rows with neither field are dropped; a row with only an industry keeps the industry but adds no occupation", async () => {
    setup();
    await run({ jobPreferences: JSON.stringify([{ occupation: "", industry: "" }, { occupation: "", industry: "Retail" }, { occupation: "Driver", industry: "" }]) });
    expect(profileSet().jobPreferences).toEqual([{ occupation: "", industry: "Retail" }, { occupation: "Driver", industry: "" }]);
    expect(profileSet().preferredOccupations).toEqual(["Driver"]);
  });

  test("a non-list or a non-object row is rejected", async () => {
    setup();
    let r = await run({ jobPreferences: JSON.stringify({ occupation: "x" }) });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("jobPreferences");
    setup();
    r = await run({ jobPreferences: JSON.stringify(["Clerk"]) });
    expect(r.status).toBe(400);
  });
});

describe("consent and PESO-only fields", () => {
  test("pesoAssessment is ignored when a jobseeker submits it", async () => {
    setup();
    await run({
      name: "Ann",
      awardsHonors: "x",
      pesoAssessment: JSON.stringify({ eligibleFor: ["SPES"], assessedBy: "Me" }),
    });
    expect(profileSet()).not.toHaveProperty("pesoAssessment");
    expect(Object.keys(profileSet()).some((k) => k.startsWith("pesoAssessment"))).toBe(false);
    expect(userUpdate()).not.toHaveProperty("pesoAssessment");
  });

  test("nsrpConsentAt from the client is ignored; nsrpConsent=true stamps it on the server", async () => {
    setup();
    await run({ awardsHonors: "x", nsrpConsentAt: "2001-01-01", nsrpConsentVersion: "client-says" });
    expect(profileSet()).not.toHaveProperty("nsrpConsentAt");
    expect(profileSet()).not.toHaveProperty("nsrpConsentVersion");
    JobseekerProfile.findOneAndUpdate.mockClear();
    setup();
    const before = Date.now();
    await run({ nsrpConsent: "true", nsrpConsentAt: "2001-01-01" });
    const set = profileSet();
    expect(set.nsrpConsentAt).toBeInstanceOf(Date);
    expect(set.nsrpConsentAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(set.nsrpConsentVersion).toBe(options.NSRP_FORM_VERSION);
  });

  test("employers cannot write jobseeker fields", async () => {
    User.findById.mockImplementation(() => query(mkCurrent({ role: "employer" })));
    await call(ctl.updateProfile, makeReq({ user: { id: "u1", _id: "u1", role: "employer" }, body: { twentyFirstCenturySkills: JSON.stringify(["x"]), tradeName: "T" } }));
    expect(JobseekerProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });
});


describe("education rank", () => {
  const checklist = (minEducationLevel, educationalAttainment) =>
    computeChecklistMatch({ minEducationLevel, qualifications: [] }, { user: { educationalAttainment }, profile: {} }).basicEligibility.education;
  const meets = (applicant, required) => checklist(required, applicant).met;

  // Lowest to highest. Entries in the same inner array share a rank.
  const ORDER = [
    ["No formal education"],
    ["Elementary Level"],
    ["Elementary Graduate"],
    ["High School Level"],
    ["High School Graduate"],
    ["Senior High School Graduate"],
    ["Vocational / TESDA"],
    ["College Level", "College Undergraduate"],
    ["College Graduate"],
    ["Post Graduate", "Master's Degree"],
    ["Doctorate"],
  ];

  test("every level is ranked pairwise in the required order (legacy order is kept)", () => {
    for (let i = 0; i < ORDER.length; i += 1) {
      for (let j = 0; j < ORDER.length; j += 1) {
        for (const applicant of ORDER[i]) {
          for (const required of ORDER[j]) {
            expect([applicant, required, meets(applicant, required)]).toEqual([applicant, required, i >= j]);
          }
        }
      }
    }
  });

  test("the eight legacy values keep their original relative order and ties", () => {
    const legacy = ["Elementary Graduate", "High School Graduate", "Senior High School Graduate", "Vocational / TESDA", "College Undergraduate", "College Graduate", "Master's Degree", "Doctorate"];
    for (let i = 1; i < legacy.length; i += 1) {
      expect(meets(legacy[i - 1], legacy[i])).toBe(false); // lower does not satisfy higher
      expect(meets(legacy[i], legacy[i - 1])).toBe(true);
    }
    expect(meets("High School Graduate", "Senior High School Graduate")).toBe(false);
    expect(meets("Vocational / TESDA", "College Undergraduate")).toBe(false);
    expect(meets("College Undergraduate", "Vocational / TESDA")).toBe(true);
  });

  test("Post Graduate satisfies a Master's requirement, College Level satisfies College Undergraduate", () => {
    expect(meets("Post Graduate", "Master's Degree")).toBe(true);
    expect(meets("Master's Degree", "Post Graduate")).toBe(true);
    expect(meets("College Level", "College Undergraduate")).toBe(true);
    expect(meets("College Undergraduate", "College Level")).toBe(true);
  });

  test("0 stays unknown: an unrecognised level does not count as No formal education", () => {
    expect(meets("Kindergarten", "Elementary Level")).toBe(false);
    expect(meets("No formal education", "Elementary Level")).toBe(false);
    expect(meets("No formal education", "No formal education")).toBe(true);
  });

  test("free-text fallbacks agree with the exact map", () => {
    expect(meets("Bachelor of Science in Nursing", "College Graduate")).toBe(true);
    expect(meets("Bachelor of Science in Nursing", "Master's Degree")).toBe(false);
    expect(meets("Grade 12", "Senior High School Graduate")).toBe(true);
    expect(meets("Grade 12", "Vocational / TESDA")).toBe(false);
    expect(meets("Some college", "College Undergraduate")).toBe(true);
    expect(meets("PhD", "Doctorate")).toBe(true);
  });

  test("a named course with a graduation year implies a College Graduate", () => {
    const edu = computeChecklistMatch(
      { minEducationLevel: "College Graduate", qualifications: [] },
      { user: { educationalAttainment: "High School Graduate" }, profile: { course: "BSIT", yearGraduated: "2020" } }
    ).basicEligibility.education;
    expect(edu.met).toBe(true);
    const higher = computeChecklistMatch(
      { minEducationLevel: "Master's Degree", qualifications: [] },
      { user: { educationalAttainment: "High School Graduate" }, profile: { course: "BSIT", yearGraduated: "2020" } }
    ).basicEligibility.education;
    expect(higher.met).toBe(false);
  });
});

describe("legacy values at controller level (real updateProfile, mocked models)", () => {
  test("educationalAttainment \"Master's Degree\" saves without a 400 and is stored", async () => {
    setup();
    const r = await run({ educationalAttainment: "Master's Degree", awardsHonors: "x" });
    expect(r.status).not.toBe(400);
    expect(userUpdate().educationalAttainment).toBe("Master's Degree");
    expect(profileSet().awardsHonors).toBe("x");
  });

  test('civilStatus "Divorced" saves without a 400 and is stored', async () => {
    setup();
    const r = await run({ civilStatus: "Divorced", awardsHonors: "x" });
    expect(r.status).not.toBe(400);
    expect(profileSet()).toMatchObject({ civilStatus: "Divorced", awardsHonors: "x" });
  });
});

describe("orphan companion text", () => {
  test("dialectOther and technicalSkillsOther sent without their list are not stored", async () => {
    setup();
    const r = await run({ dialectOther: "Waray", technicalSkillsOther: "Roofing", awardsHonors: "x" });
    expect(r.status).not.toBe(400);
    expect(profileSet()).not.toHaveProperty("dialectOther");
    expect(profileSet()).not.toHaveProperty("technicalSkillsOther");
    expect(profileSet().awardsHonors).toBe("x");
  });

  test("the companion is stored only when its list includes Others", async () => {
    setup();
    await run({ dialects: JSON.stringify(["Others"]), dialectOther: "Waray", technicalSkillsInformal: JSON.stringify(["Others"]), technicalSkillsOther: "Roofing" });
    expect(profileSet()).toMatchObject({ dialectOther: "Waray", technicalSkillsOther: "Roofing" });
  });

  test("language certification othersLabel is stored only inside a tests list that includes Others", async () => {
    setup();
    await run({ languageCertifications: JSON.stringify({ tests: [options.LANGUAGE_TESTS[0]], othersLabel: "DELF" }) });
    expect(profileSet().languageCertifications.othersLabel).toBeNull();
  });
});

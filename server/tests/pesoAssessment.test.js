// Staff-only "For use of PESO only" block of NSRP Form 1 Rev 3:
// PATCH /admin/jobseekers/:id/peso-assessment.
jest.mock("../models/User", () => ({ findById: jest.fn() }));
jest.mock("../models/JobseekerProfile", () => ({ findOneAndUpdate: jest.fn(), findOne: jest.fn() }));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn() }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const JobseekerProfile = require("../models/JobseekerProfile");
const { logAuditEvent } = require("../services/auditService");
const { PESO_PROGRAMS } = require("../data/nsrpOptions");
const { projectJobseeker, projectApplicant } = require("../services/profileProjection");

const ACTOR = "222222222222222222222222";
const TARGET = "333333333333333333333333";
const URL = `/admin/jobseekers/${TARGET}/peso-assessment`;

const app = express();
app.use(express.json());
app.use("/admin", require("../routes/adminRoutes"));

let users;
const auth = (role) => {
  users = { [ACTOR]: { role, isActive: true, verificationStatus: "verified", tokenVersion: 0 }, [TARGET]: { _id: TARGET, role: "jobseeker" } };
  return "Bearer " + jwt.sign({ id: ACTOR }, process.env.JWT_SECRET);
};
const patch = (role, body) => request(app).patch(URL).set("Authorization", auth(role)).send(body);
const setOf = () => JobseekerProfile.findOneAndUpdate.mock.calls[0][1].$set;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.JWT_SECRET = "local-test-secret";
  users = {};
  User.findById.mockImplementation((id) => ({ select: jest.fn().mockResolvedValue(users[String(id)] || null) }));
  JobseekerProfile.findOneAndUpdate.mockResolvedValue({ pesoAssessment: { eligibleFor: ["GIP"] } });
  logAuditEvent.mockResolvedValue();
});

describe("PATCH /admin/jobseekers/:id/peso-assessment", () => {
  test.each(["admin", "superadmin"])("%s saves the assessment, stamps assessedAt on the server and audits it", async (role) => {
    const before = Date.now();
    const res = await patch(role, {
      eligibleFor: ["SPES", "Others", "SPES"],
      othersLabel: "  Kabataan   program ",
      assessedBy: "  Maria Santos ",
      assessedAt: "2001-01-01T00:00:00.000Z",
    });
    expect(res.status).toBe(200);
    expect(res.body.pesoAssessment).toMatchObject({ eligibleFor: ["SPES", "Others"], othersLabel: "Kabataan program", assessedBy: "Maria Santos" });
    const stamped = new Date(res.body.pesoAssessment.assessedAt).getTime();
    expect(stamped).toBeGreaterThanOrEqual(before);
    expect(stamped).toBeLessThanOrEqual(Date.now());

    const [filter, update, options] = JobseekerProfile.findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ userId: TARGET });
    expect(options).toMatchObject({ upsert: true });
    expect(update.$set).toEqual({
      "pesoAssessment.eligibleFor": ["SPES", "Others"],
      "pesoAssessment.othersLabel": "Kabataan program",
      "pesoAssessment.assessedBy": "Maria Santos",
      "pesoAssessment.assessedAt": expect.any(Date),
    });
    expect(update.$set["pesoAssessment.assessedAt"].getFullYear()).toBeGreaterThan(2020);

    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    expect(logAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      actorId: ACTOR,
      actorRole: role,
      action: "admin.peso_assessment.updated",
      targetUserId: TARGET,
      targetType: "user",
      targetId: TARGET,
      severity: "info",
      metadata: { eligibleFor: ["SPES", "Others"], othersLabel: "Kabataan program", previousEligibleFor: ["GIP"] },
    }));
  });

  test("accepts every listed program, in any order", async () => {
    const picked = ["TUPAD", "JobStart", "GIP", "SPES"];
    expect(picked.every((p) => PESO_PROGRAMS.includes(p))).toBe(true);
    const res = await patch("admin", { eligibleFor: picked, assessedBy: "A. Staff" });
    expect(res.status).toBe(200);
    expect(setOf()["pesoAssessment.eligibleFor"]).toEqual(picked);
  });

  test("othersLabel is cleared when Others is not selected", async () => {
    const res = await patch("admin", { eligibleFor: ["GIP"], othersLabel: "left over", assessedBy: "A. Staff" });
    expect(res.status).toBe(200);
    expect(setOf()["pesoAssessment.othersLabel"]).toBeNull();
    expect(res.body.pesoAssessment.othersLabel).toBeNull();
  });

  test("an empty list clears the eligibility; assessor is optional then", async () => {
    JobseekerProfile.findOneAndUpdate.mockResolvedValue(null);
    const res = await patch("admin", { eligibleFor: [] });
    expect(res.status).toBe(200);
    expect(setOf()).toMatchObject({ "pesoAssessment.eligibleFor": [], "pesoAssessment.othersLabel": null, "pesoAssessment.assessedBy": null });
    expect(logAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ eligibleFor: [], previousEligibleFor: [] }) }));
  });

  test.each([
    ["an unknown program", { eligibleFor: ["SPES", "Nope"], assessedBy: "A" }, "ENUM_INVALID", "eligibleFor"],
    ["a non-string program", { eligibleFor: [{ $gt: "" }], assessedBy: "A" }, "ENUM_INVALID", "eligibleFor"],
    ["a missing list", { assessedBy: "A" }, "ENUM_INVALID", "eligibleFor"],
    ["a list sent as text", { eligibleFor: "SPES", assessedBy: "A" }, "ENUM_INVALID", "eligibleFor"],
    ["Others without a label", { eligibleFor: ["Others"], othersLabel: "   ", assessedBy: "A" }, "OTHER_REQUIRED", "othersLabel"],
    ["an over-long label", { eligibleFor: ["Others"], othersLabel: "x".repeat(81), assessedBy: "A" }, "TEXT_TOO_LONG", "othersLabel"],
    ["a missing assessor", { eligibleFor: ["GIP"] }, "ASSESSOR_REQUIRED", "assessedBy"],
    ["a blank assessor", { eligibleFor: ["GIP"], assessedBy: "   " }, "ASSESSOR_REQUIRED", "assessedBy"],
    ["a non-text assessor", { eligibleFor: ["GIP"], assessedBy: { name: "x" } }, "ASSESSOR_REQUIRED", "assessedBy"],
    ["an over-long assessor", { eligibleFor: ["GIP"], assessedBy: "x".repeat(121) }, "TEXT_TOO_LONG", "assessedBy"],
  ])("rejects %s with 400", async (_name, body, code, field) => {
    const res = await patch("admin", body);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code, field });
    expect(JobseekerProfile.findOneAndUpdate).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  test.each(["jobseeker", "employer"])("%s gets 403 and nothing is written", async (role) => {
    const res = await patch(role, { eligibleFor: ["SPES"], assessedBy: "Me" });
    expect(res.status).toBe(403);
    expect(JobseekerProfile.findOneAndUpdate).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  test("no token gets 401", async () => {
    const res = await request(app).patch(URL).send({ eligibleFor: ["SPES"], assessedBy: "Me" });
    expect(res.status).toBe(401);
    expect(JobseekerProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test("an invalid id gets 400 before any lookup", async () => {
    const res = await request(app).patch("/admin/jobseekers/not-an-id/peso-assessment").set("Authorization", auth("admin")).send({ eligibleFor: [] });
    expect(res.status).toBe(400);
    expect(JobseekerProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test("404 when the user does not exist or is not a jobseeker", async () => {
    const authorization = auth("admin");
    users[TARGET] = null;
    expect((await request(app).patch(URL).set("Authorization", authorization).send({ eligibleFor: [] })).status).toBe(404);
    users[TARGET] = { _id: TARGET, role: "employer" };
    expect((await request(app).patch(URL).set("Authorization", authorization).send({ eligibleFor: [] })).status).toBe(404);
    expect(JobseekerProfile.findOneAndUpdate).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  test("a failing audit write does not fail the saved assessment", async () => {
    logAuditEvent.mockRejectedValue(new Error("audit down"));
    const res = await patch("admin", { eligibleFor: ["TUPAD"], assessedBy: "A. Staff" });
    expect(res.status).toBe(200);
  });
});

describe("pesoAssessment stays out of employer and public views", () => {
  const employer = { id: "emp1", role: "employer" };
  const peer = { id: "peer1", role: "jobseeker" };
  const target = { _id: "seeker1", role: "jobseeker", name: "Ana Cruz", isActive: true, privacy: { profileVisibility: "public" }, dateOfBirth: new Date("1995-01-01") };
  const profile = { skills: ["pos"], course: "BSBA", pesoAssessment: { eligibleFor: ["SPES"], assessedBy: "Maria Santos", assessedAt: new Date() } };

  test("employer view of a jobseeker has no pesoAssessment", () => {
    const out = projectJobseeker({ viewer: employer, target, profile, relationship: { appliedActive: true } });
    expect(out.mode).toBe("hiring");
    expect("pesoAssessment" in out.profile).toBe(false);
    expect(JSON.stringify(out)).not.toMatch(/pesoAssessment|Maria Santos/);
  });

  test("peer view has no pesoAssessment", () => {
    const out = projectJobseeker({ viewer: peer, target, profile, relationship: {} });
    expect(JSON.stringify(out)).not.toMatch(/pesoAssessment|Maria Santos/);
  });

  test("applicant list shape has no pesoAssessment", () => {
    const out = projectApplicant({ user: target, profile });
    expect(JSON.stringify(out)).not.toMatch(/pesoAssessment|Maria Santos/);
  });

  test("staff view still carries it (admin page reads it from the profile)", () => {
    const out = projectJobseeker({ viewer: { id: "adm1", role: "admin" }, target, profile, relationship: {} });
    expect(out.profile.pesoAssessment.eligibleFor).toEqual(["SPES"]);
  });
});

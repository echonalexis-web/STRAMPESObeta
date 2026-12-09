// Ending a hire's employment: by the employer, or by the applicant. The application stays "hired"; it gets an
// end date and a reason, stops filling a slot, and no longer blocks applying to other jobs.

jest.mock("../models/JobVacancy", () => ({ find: jest.fn(), findById: jest.fn() }));
jest.mock("../models/JobApplication", () => ({ find: jest.fn(), findById: jest.fn(), findOne: jest.fn(), exists: jest.fn(), updateOne: jest.fn(), countDocuments: jest.fn() }));
jest.mock("../models/Message", () => ({ create: jest.fn() }));
jest.mock("../models/JobseekerProfile", () => ({ find: jest.fn(), findOne: jest.fn(), updateOne: jest.fn() }));
jest.mock("../models/Follow", () => ({ exists: jest.fn() }));
jest.mock("../models/SystemSettings", () => ({ getSingleton: jest.fn() }));
jest.mock("../controllers/messageController", () => ({ ensureConversationBetweenUsers: jest.fn() }));
jest.mock("../services/notificationService", () => ({ createNotificationForUser: jest.fn() }));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn() }));
jest.mock("../services/profileProjection", () => ({ resolveRelationship: jest.fn(), projectJobseeker: jest.fn(), projectApplicant: jest.fn() }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const JobApplication = require("../models/JobApplication");
const JobVacancy = require("../models/JobVacancy");
const JobseekerProfile = require("../models/JobseekerProfile");
const { createNotificationForUser } = require("../services/notificationService");
const { logAuditEvent } = require("../services/auditService");
const employer = require("../controllers/employerController");
const jobs = require("../controllers/jobController");
const { parseEnd } = require("../services/employmentEndService");
const { fillState } = require("../services/jobFillService");
const { makeReq, call } = require("../testUtils/httpMocks");

const EMP = "emp1";
const USER = "u1";
const ereq = (o = {}) => makeReq({ user: { id: EMP, _id: EMP, role: "employer" }, app: { get: jest.fn(() => null) }, ...o });
const ureq = (o = {}) => makeReq({ user: { id: USER, _id: USER, role: "jobseeker", name: "Ann" }, app: { get: jest.fn(() => null) }, ...o });

const hiredApp = (o = {}) => ({
  _id: "app1",
  status: "hired",
  applicant: { _id: USER, name: "Ann" },
  vacancy: { _id: "j1", title: "Welder", employer: EMP },
  hiredAt: new Date("2026-01-01"),
  employmentEndedAt: null,
  ...o,
});
// findById(...).populate(...).populate(...) for the employer path, .populate(...) for the applicant path.
const wire = (app) => {
  const chain = { populate: jest.fn(() => chain), then: (resolve) => resolve(app) };
  JobApplication.findById.mockReturnValue(chain);
};

beforeEach(() => {
  jest.resetAllMocks();
  createNotificationForUser.mockResolvedValue();
  logAuditEvent.mockResolvedValue();
  JobApplication.updateOne.mockResolvedValue({ matchedCount: 1 });
  JobApplication.exists.mockResolvedValue(null);
  JobseekerProfile.updateOne.mockResolvedValue({});
});

describe("parseEnd", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  test("needs one of the listed reasons", () => {
    expect(parseEnd({ reason: "fired!" }, null, now).error).toBeTruthy();
    expect(parseEnd({}, null, now).error).toBeTruthy();
    expect(parseEnd({ reason: "resigned" }, null, now)).toMatchObject({ reason: "resigned", endedAt: now });
  });
  test("an end date cannot be in the future or before the hire", () => {
    expect(parseEnd({ reason: "resigned", endedAt: "2026-07-01" }, null, now).error).toMatch(/future/);
    expect(parseEnd({ reason: "resigned", endedAt: "2025-01-01" }, new Date("2026-01-01"), now).error).toMatch(/before the hire/);
    expect(parseEnd({ reason: "resigned", endedAt: "2026-03-01" }, new Date("2026-01-01"), now).error).toBeUndefined();
  });
});

describe("the employer ends a hire's employment", () => {
  const run = (body) => call(employer.endEmployment, ereq({ params: { applicationId: "app1" }, body }));

  test("is saved against a hired, not-yet-ended application, then the profile and the applicant follow", async () => {
    wire(hiredApp());
    const r = await run({ reason: "resigned" });
    expect(r.status).toBe(200);
    expect(JobApplication.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: "app1", employmentEndedAt: null }),
      { $set: expect.objectContaining({ employmentEndReason: "resigned", employmentEndedBy: "employer" }) }
    );
    expect(JobseekerProfile.updateOne).toHaveBeenCalledWith({ userId: USER }, { $set: { employmentStatus: "unemployed", unemploymentReason: "resigned" } });
    expect(createNotificationForUser).toHaveBeenCalledWith(expect.objectContaining({ recipientId: USER, title: "Employment ended" }));
  });

  test("a reason with no profile equivalent leaves the profile reason alone", async () => {
    wire(hiredApp());
    await run({ reason: "terminated" });
    expect(JobseekerProfile.updateOne).toHaveBeenCalledWith({ userId: USER }, { $set: { employmentStatus: "unemployed" } });
  });

  test("the profile is left as it is when they are still hired somewhere else", async () => {
    wire(hiredApp());
    JobApplication.exists.mockResolvedValue({ _id: "other" });
    await run({ reason: "resigned" });
    expect(JobseekerProfile.updateOne).not.toHaveBeenCalled();
  });

  test("400 without a valid reason; 409 when not hired or already ended; 403 for another employer's job", async () => {
    wire(hiredApp());
    expect((await run({ reason: "nope" })).status).toBe(400);

    wire(hiredApp({ status: "shortlisted" }));
    const notHired = await run({ reason: "resigned" });
    expect(notHired.status).toBe(409);
    expect(notHired.body.code).toBe("NOT_HIRED");

    wire(hiredApp({ employmentEndedAt: new Date() }));
    expect((await run({ reason: "resigned" })).body.code).toBe("ALREADY_ENDED");

    wire(hiredApp({ vacancy: { _id: "j1", title: "Welder", employer: "someone-else" } }));
    expect((await run({ reason: "resigned" })).status).toBe(403);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test("two people ending it at once: the second write matches nothing and gets a 409", async () => {
    wire(hiredApp());
    JobApplication.updateOne.mockResolvedValue({ matchedCount: 0 });
    const r = await run({ reason: "resigned" });
    expect(r.status).toBe(409);
    expect(JobseekerProfile.updateOne).not.toHaveBeenCalled();
  });
});

describe("the applicant ends their own employment", () => {
  const run = (body) => call(jobs.endMyEmployment, ureq({ params: { applicationId: "app1" }, body }));

  test("is saved, and the employer is told", async () => {
    wire(hiredApp({ applicant: USER }));
    const r = await run({ reason: "contract_ended" });
    expect(r.status).toBe(200);
    expect(JobApplication.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ employmentEndedBy: "applicant", employmentEndReason: "contract_ended" }) });
    expect(JobseekerProfile.updateOne).toHaveBeenCalledWith({ userId: USER }, { $set: { employmentStatus: "unemployed", unemploymentReason: "finished_contract" } });
    expect(createNotificationForUser).toHaveBeenCalledWith(expect.objectContaining({ recipientId: EMP }));
  });

  test("someone else's application is a 404", async () => {
    wire(hiredApp({ applicant: "another-user" }));
    expect((await run({ reason: "resigned" })).status).toBe(404);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });
});

describe("an ended hire no longer counts", () => {
  test("it does not fill a slot", async () => {
    JobVacancy.findById.mockReturnValue({ select: jest.fn().mockResolvedValue({ _id: "j1", slots: 1, archived: false }) });
    JobApplication.countDocuments.mockResolvedValue(0);
    await fillState("j1");
    expect(JobApplication.countDocuments).toHaveBeenCalledWith(expect.objectContaining({ vacancy: "j1", employmentEndedAt: null }));
  });

  test("it no longer blocks applying to another job", async () => {
    JobApplication.exists.mockResolvedValue({ _id: "app-hired" });
    await call(jobs.applyToJob, makeReq({ user: { id: USER, _id: USER, role: "jobseeker", dateOfBirth: "1990-01-01" }, method: "POST", params: { id: "507f1f77bcf86cd799439011" }, body: {} }));
    expect(JobApplication.exists).toHaveBeenCalledWith(expect.objectContaining({ applicant: USER, employmentEndedAt: null }));
  });
});

// Application status flow (server/data/applicationTransitions.js), enforced by the employer
// status endpoint, and the rule that a hired applicant cannot apply to another job.

jest.mock("../models/JobVacancy", () => ({ find: jest.fn(), findById: jest.fn() }));
jest.mock("../models/JobApplication", () => ({ find: jest.fn(), findById: jest.fn(), findOne: jest.fn(), exists: jest.fn(), updateOne: jest.fn() }));
jest.mock("../models/Message", () => ({ create: jest.fn() }));
jest.mock("../models/JobseekerProfile", () => ({ find: jest.fn(), findOne: jest.fn() }));
jest.mock("../models/Follow", () => ({ exists: jest.fn() }));
jest.mock("../models/SystemSettings", () => ({ getSingleton: jest.fn() }));
jest.mock("../controllers/messageController", () => ({ ensureConversationBetweenUsers: jest.fn() }));
jest.mock("../services/notificationService", () => ({ createNotificationForUser: jest.fn() }));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn() }));
jest.mock("../services/profileProjection", () => ({ resolveRelationship: jest.fn(), projectJobseeker: jest.fn(), projectApplicant: jest.fn() }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const JobApplication = require("../models/JobApplication");
const Message = require("../models/Message");
const JobseekerProfile = require("../models/JobseekerProfile");
const { ensureConversationBetweenUsers } = require("../controllers/messageController");
const { createNotificationForUser } = require("../services/notificationService");
const { logAuditEvent } = require("../services/auditService");
const employer = require("../controllers/employerController");
const jobs = require("../controllers/jobController");
const { canTransition, transitionError, canonicalStatus, nextStatuses } = require("../data/applicationTransitions");
const { makeReq, call } = require("../testUtils/httpMocks");

const EMP = "emp1";
const ereq = (o = {}) => makeReq({ user: { id: EMP, _id: EMP, role: "employer" }, app: { get: jest.fn(() => null) }, ...o });

beforeEach(() => {
  jest.resetAllMocks();
  createNotificationForUser.mockResolvedValue();
  logAuditEvent.mockResolvedValue();
  JobApplication.updateOne.mockResolvedValue({ matchedCount: 1 });
});

describe("transition map", () => {
  test.each([
    ["under_review", "shortlisted"],
    ["shortlisted", "interview_scheduled"],
    ["interview_scheduled", "interviewed"],
    ["interviewed", "hired"],
    ["interview_scheduled", "rejected"],
    ["interviewed", "rejected"],
    ["under_review", "rejected"],
    ["shortlisted", "rejected"],
  ])("%s -> %s is allowed", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(transitionError(from, to)).toBeNull();
  });

  test("pending -> hired is rejected", () => {
    expect(canTransition("pending", "hired")).toBe(false);
    expect(transitionError("pending", "hired")).toMatchObject({ code: "INVALID_TRANSITION" });
  });

  test.each(["hired", "rejected"])("%s is final: nothing can follow it", (from) => {
    expect(nextStatuses(from)).toEqual([]);
    for (const to of ["pending", "shortlisted", "hired", "rejected"]) {
      expect(canTransition(from, to)).toBe(false);
    }
    expect(transitionError(from, "shortlisted")).toMatchObject({ code: "STATUS_FINAL" });
  });

  test("older status names are read as the step they stood for", () => {
    expect(canonicalStatus("Applied")).toBe("pending");
    expect(canonicalStatus("under_review")).toBe("under_review");
    expect(canonicalStatus("Reviewed")).toBe("under_review");
    expect(canonicalStatus("approved")).toBe("shortlisted");
    expect(canonicalStatus("Accepted")).toBe("hired");
    expect(canTransition("approved", "interview_scheduled")).toBe(true);
  });

  test("under review moves on to shortlisted or rejected, never back or straight to hired", () => {
    expect(nextStatuses("under_review")).toEqual(["shortlisted", "rejected"]);
    expect(canTransition("under_review", "shortlisted")).toBe(true);
    expect(canTransition("under_review", "rejected")).toBe(true);
    expect(canTransition("under_review", "pending")).toBe(false);
    expect(canTransition("under_review", "hired")).toBe(false);
    // pending has no moves by hand: it becomes under review only by the employer opening it
    expect(nextStatuses("pending")).toEqual([]);
    expect(canTransition("pending", "shortlisted")).toBe(false);
    expect(canTransition("pending", "rejected")).toBe(false);
    expect(canTransition("pending", "under_review")).toBe(false);
    expect(transitionError("pending", "shortlisted")).toMatchObject({ code: "INVALID_TRANSITION", message: expect.stringContaining("Open this application") });
  });
});

describe("employer opens an application (under review)", () => {
  const mkApp = (o = {}) => ({
    _id: "app1", status: "pending", vacancy: { title: "Welder", employer: EMP }, applicant: { _id: "app-user", name: "Ann" }, ...o,
  });
  const wire = (application) => {
    JobApplication.findById.mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue(application) })) });
  };
  const open = () => call(employer.markUnderReview, ereq({ params: { applicationId: "app1" }, method: "PUT" }));

  test("the first open moves pending to under review and tells the applicant", async () => {
    wire(mkApp());
    const r = await open();
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ changed: true, status: "under_review" });
    expect(JobApplication.updateOne).toHaveBeenCalledWith(
      { _id: "app1", status: "pending" },
      { $set: expect.objectContaining({ status: "under_review" }) }
    );
    expect(createNotificationForUser).toHaveBeenCalledTimes(1);
    expect(createNotificationForUser.mock.calls[0][0]).toMatchObject({
      recipientId: "app-user",
      type: "application_status",
      message: "Your application for Welder is now under review.",
    });
    expect(logAuditEvent.mock.calls[0][0]).toMatchObject({ action: "employer.application.under_review" });
  });

  test.each(["under_review", "shortlisted", "rejected", "hired"])("opening a %s application changes nothing", async (status) => {
    wire(mkApp({ status }));
    const r = await open();
    expect(r.status).toBe(200);
    expect(r.body.changed).toBe(false);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
    expect(createNotificationForUser).not.toHaveBeenCalled();
  });

  test("two tabs opening it at once: the second write matches nothing and notifies no one", async () => {
    wire(mkApp());
    JobApplication.updateOne.mockResolvedValue({ matchedCount: 0 });
    const r = await open();
    expect(r.status).toBe(200);
    expect(r.body.changed).toBe(false);
    expect(createNotificationForUser).not.toHaveBeenCalled();
  });

  test("only the job's own employer can open it", async () => {
    wire(mkApp({ vacancy: { title: "Welder", employer: "someone-else" } }));
    const r = await open();
    expect(r.status).toBe(403);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test("a status change cannot set under review by hand", async () => {
    wire(mkApp());
    const r = await call(employer.updateApplicationStatus, ereq({ params: { applicationId: "app1" }, body: { status: "under_review", expectedStatus: "pending" } }));
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("INVALID_TRANSITION");
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });
});

describe("employer status endpoint", () => {
  const mkApp = (o = {}) => ({
    _id: "app1", status: "under_review", vacancy: { title: "Welder", employer: EMP }, applicant: { _id: "app-user", name: "Ann" }, ...o,
  });
  const wire = (application) => {
    JobApplication.findById
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue(application) })) })
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue({ toObject: () => ({ applicant: null }) }) })) });
    ensureConversationBetweenUsers.mockResolvedValue({ _id: "c1", save: jest.fn().mockResolvedValue() });
    Message.create.mockResolvedValue({ _id: "m1", content: "x", createdAt: "t" });
    JobseekerProfile.findOne.mockResolvedValue({});
  };
  const run = (body) => call(employer.updateApplicationStatus, ereq({ params: { applicationId: "app1" }, body }));

  test("a valid move is saved against the status the page saw", async () => {
    wire(mkApp());
    const r = await run({ status: "shortlisted", expectedStatus: "under_review" });
    expect(r.status).toBe(200);
    expect(JobApplication.updateOne).toHaveBeenCalledWith(
      { _id: "app1", status: "under_review" },
      { $set: expect.objectContaining({ status: "shortlisted" }) }
    );
  });

  test("under review -> hired is refused and nothing is saved", async () => {
    wire(mkApp());
    const r = await run({ status: "hired", expectedStatus: "under_review" });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("INVALID_TRANSITION");
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test.each(["hired", "rejected"])("a %s application cannot be moved anywhere", async (final) => {
    wire(mkApp({ status: final }));
    const r = await run({ status: "shortlisted", expectedStatus: final });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("STATUS_FINAL");
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test("a stale page is refused: the status it saw is no longer the stored one", async () => {
    wire(mkApp({ status: "shortlisted" }));
    const r = await run({ status: "rejected", expectedStatus: "under_review" });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("STATUS_CONFLICT");
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test("two employers: the second write matches nothing and gets a 409", async () => {
    wire(mkApp());
    JobApplication.updateOne.mockResolvedValue({ matchedCount: 0 });
    const r = await run({ status: "shortlisted", expectedStatus: "under_review" });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("STATUS_CONFLICT");
    expect(createNotificationForUser).not.toHaveBeenCalled();
  });

  test("the expected status is required", async () => {
    const r = await run({ status: "shortlisted" });
    expect(r.status).toBe(400);
    expect(JobApplication.findById).not.toHaveBeenCalled();
  });
});

describe("hired: the applicant's other applications", () => {
  const { withdrawOthersAfterHire } = require("../services/hireFollowUpService");
  const hired = { _id: "h1", applicant: { _id: "u1", name: "Ann" }, vacancy: { title: "Welder", employer: EMP } };
  const other = (id, status, employerId, title) => ({ _id: id, status, vacancy: { title, employer: employerId } });
  const wireOthers = (list) => JobApplication.find.mockReturnValue({ populate: jest.fn().mockResolvedValue(list) });

  test("each open one is withdrawn with the reason, guarded on the status it had", async () => {
    wireOthers([other("o1", "pending", "emp2", "Cook"), other("o2", "shortlisted", "emp3", "Driver"), other("o3", "under_review", "emp2", "Cashier")]);
    const count = await withdrawOthersAfterHire({ hired, actorId: EMP });
    expect(count).toBe(3);
    expect(JobApplication.find).toHaveBeenCalledWith(expect.objectContaining({
      applicant: "u1", _id: { $ne: "h1" }, status: { $in: expect.arrayContaining(["pending", "under_review", "shortlisted"]) },
    }));
    expect(JobApplication.find.mock.calls[0][0].status.$in).not.toEqual(expect.arrayContaining(["rejected", "withdrawn", "hired"]));
    expect(JobApplication.updateOne).toHaveBeenCalledTimes(3);
    expect(JobApplication.updateOne).toHaveBeenCalledWith(
      { _id: "o2", status: "shortlisted" },
      { $set: expect.objectContaining({ status: "withdrawn", withdrawalReason: "Hired by another employer" }) }
    );
  });

  test("the applicant gets one message; every employer concerned gets one", async () => {
    wireOthers([other("o1", "pending", "emp2", "Cook"), other("o2", "shortlisted", "emp3", "Driver")]);
    await withdrawOthersAfterHire({ hired, actorId: EMP });
    const sent = createNotificationForUser.mock.calls.map(([n]) => n);
    expect(sent).toHaveLength(3);
    expect(sent[0]).toMatchObject({ recipientId: "u1" });
    expect(sent[0].message).toContain("You were hired for Welder");
    expect(sent[0].message).toContain("Cook, Driver");
    expect(sent.slice(1).map((n) => n.recipientId).sort()).toEqual(["emp2", "emp3"]);
    expect(sent[1].message).toContain("Ann was hired by another employer");
    expect(logAuditEvent.mock.calls[0][0]).toMatchObject({ action: "employer.application.auto_withdrawn" });
  });

  test("an application that moved in the meantime is left alone and nobody is told about it", async () => {
    wireOthers([other("o1", "pending", "emp2", "Cook")]);
    JobApplication.updateOne.mockResolvedValue({ matchedCount: 0 });
    expect(await withdrawOthersAfterHire({ hired, actorId: EMP })).toBe(0);
    expect(createNotificationForUser).not.toHaveBeenCalled();
  });

  test("no other open application: nothing saved, nobody told", async () => {
    wireOthers([]);
    expect(await withdrawOthersAfterHire({ hired, actorId: EMP })).toBe(0);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
    expect(createNotificationForUser).not.toHaveBeenCalled();
  });

  test("hiring someone who already holds a hire elsewhere is refused", async () => {
    JobApplication.findById.mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue({
      _id: "app9", status: "interviewed", vacancy: { _id: "v9", title: "Welder", employer: EMP }, applicant: { _id: "u1", name: "Ann" },
    }) })) });
    JobApplication.exists.mockResolvedValue({ _id: "other-hire" });
    const r = await call(employer.updateApplicationStatus, ereq({ params: { applicationId: "app9" }, body: { status: "hired", expectedStatus: "interviewed" } }));
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("ALREADY_HIRED_ELSEWHERE");
    expect(JobApplication.exists).toHaveBeenCalledWith(expect.objectContaining({ applicant: "u1", _id: { $ne: "app9" }, employmentEndedAt: null }));
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });
});

describe("a hired applicant cannot apply", () => {
  const applicant = { id: "u1", _id: "u1", role: "jobseeker", dateOfBirth: "1990-01-01" };
  const run = () => call(jobs.applyToJob, makeReq({ user: applicant, method: "POST", params: { id: "507f1f77bcf86cd799439011" }, body: {} }));

  test("403 ALREADY_HIRED when any application of theirs is hired", async () => {
    JobApplication.exists.mockResolvedValue({ _id: "app-hired" });
    const r = await run();
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "ALREADY_HIRED", message: "You're already hired and can't apply to other jobs." });
    expect(JobApplication.exists).toHaveBeenCalledWith({ applicant: "u1", status: { $in: expect.arrayContaining(["hired", "Accepted"]) }, employmentEndedAt: null });
  });
});

describe("employer bulk status endpoint", () => {
  const mkApp = (id, status) => ({
    _id: id, status, vacancy: { title: "Welder", employer: EMP }, applicant: { _id: `u-${id}`, name: `N${id}` },
  });
  const wire = (apps) => {
    JobApplication.find
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue(apps) })) })
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue([]) })) });
    ensureConversationBetweenUsers.mockResolvedValue({ _id: "c1", save: jest.fn().mockResolvedValue() });
    Message.create.mockResolvedValue({ _id: "m1", content: "x", createdAt: "t" });
    JobseekerProfile.find.mockResolvedValue([]);
  };
  const run = (body) => call(employer.bulkUpdateApplicationStatuses, ereq({ body }));

  test("applications that cannot take the move are skipped and reported, the rest are moved", async () => {
    wire([mkApp("a1", "under_review"), mkApp("a2", "hired")]);
    const r = await run({ applicationIds: ["a1", "a2"], status: "shortlisted", expectedStatuses: { a1: "under_review", a2: "hired" } });
    expect(r.status).toBe(200);
    expect(JobApplication.updateOne).toHaveBeenCalledTimes(1);
    expect(JobApplication.updateOne.mock.calls[0][0]).toEqual({ _id: "a1", status: "under_review" });
    expect(r.body.skipped).toEqual([expect.objectContaining({ id: "a2", code: "STATUS_FINAL" })]);
  });

  test("pending -> hired in bulk is refused with a 409 and nothing is saved", async () => {
    wire([mkApp("a1", "pending")]);
    const r = await run({ applicationIds: ["a1"], status: "hired", expectedStatuses: { a1: "pending" } });
    expect(r.status).toBe(409);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test("a stale selection is skipped: the status it saw is no longer the stored one", async () => {
    wire([mkApp("a1", "shortlisted"), mkApp("a2", "under_review")]);
    const r = await run({ applicationIds: ["a1", "a2"], status: "rejected", expectedStatuses: { a1: "under_review", a2: "under_review" } });
    expect(r.status).toBe(200);
    expect(JobApplication.updateOne).toHaveBeenCalledTimes(1);
    expect(r.body.skipped).toEqual([expect.objectContaining({ id: "a1", code: "STATUS_CONFLICT" })]);
  });
});

describe("the interview stages: shortlisted > interview scheduled > interviewed > hired", () => {
  const future = () => new Date(Date.now() + 86400000).toISOString();
  const past = () => new Date(Date.now() - 3600000);
  const mkApp = (o = {}) => ({
    _id: "app1", status: "shortlisted", vacancy: { _id: "v1", title: "Welder", employer: EMP }, applicant: { _id: "app-user", name: "Ann" },
    save: jest.fn().mockResolvedValue(), ...o,
  });
  const wireSchedule = (application) => {
    JobApplication.findById.mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue(application) })) });
    ensureConversationBetweenUsers.mockResolvedValue({ _id: "c1", save: jest.fn().mockResolvedValue() });
    Message.create.mockResolvedValue({ _id: "m1", content: "x", createdAt: "t" });
  };
  const schedule = () => call(employer.scheduleInterview, ereq({
    params: { applicationId: "app1" },
    body: { scheduledAt: future(), mode: "online", location: "https://meet.example/x" },
  }));
  const wireStatus = (application) => {
    JobApplication.findById
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue(application) })) })
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue({ toObject: () => ({ applicant: null }) }) })) });
    ensureConversationBetweenUsers.mockResolvedValue({ _id: "c1", save: jest.fn().mockResolvedValue() });
    Message.create.mockResolvedValue({ _id: "m1", content: "x", createdAt: "t" });
    JobseekerProfile.findOne.mockResolvedValue({});
  };
  const setStatus = (body) => call(employer.updateApplicationStatus, ereq({ params: { applicationId: "app1" }, body }));

  test("the map: each stage has one way on, and hiring comes only after the interview", () => {
    expect(nextStatuses("shortlisted")).toEqual(["interview_scheduled", "rejected"]);
    expect(nextStatuses("interview_scheduled")).toEqual(["interviewed", "rejected"]);
    expect(nextStatuses("interviewed")).toEqual(["hired", "rejected"]);
    for (const from of ["under_review", "shortlisted", "interview_scheduled"]) expect(canTransition(from, "hired")).toBe(false);
    expect(transitionError("shortlisted", "hired")).toMatchObject({ code: "INVALID_TRANSITION", message: expect.stringContaining("after the interview") });
  });

  test("scheduling the first interview moves a shortlisted application to interview scheduled, guarded on the old status", async () => {
    const app = mkApp();
    wireSchedule(app);
    const r = await schedule();
    expect(r.status).toBe(200);
    expect(JobApplication.updateOne).toHaveBeenCalledWith(
      { _id: "app1", status: "shortlisted" },
      { $set: expect.objectContaining({ status: "interview_scheduled", interview: expect.objectContaining({ mode: "online", noShow: false }) }) }
    );
    expect(app.save).not.toHaveBeenCalled();
  });

  test("a lost race on the first interview is a 409 and the applicant is not told", async () => {
    wireSchedule(mkApp());
    JobApplication.updateOne.mockResolvedValue({ matchedCount: 0 });
    const r = await schedule();
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("STATUS_CONFLICT");
    expect(createNotificationForUser).not.toHaveBeenCalled();
  });

  test("rescheduling keeps the status and only saves the interview", async () => {
    const app = mkApp({ status: "interview_scheduled", interview: { scheduledAt: new Date() } });
    wireSchedule(app);
    const r = await schedule();
    expect(r.status).toBe(200);
    expect(app.save).toHaveBeenCalledTimes(1);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test.each(["pending", "under_review", "interviewed"])("a %s application cannot be scheduled for an interview", async (status) => {
    wireSchedule(mkApp({ status }));
    const r = await schedule();
    expect(r.status).toBe(409);
    expect(r.body.message).toContain("Only shortlisted");
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test("interview scheduled cannot be picked from the status list, only by scheduling", async () => {
    wireStatus(mkApp());
    const r = await setStatus({ status: "interview_scheduled", expectedStatus: "shortlisted" });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("USE_SCHEDULE_INTERVIEW");
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test("interviewed is refused until the interview time has passed, then it is saved", async () => {
    wireStatus(mkApp({ status: "interview_scheduled", interview: { scheduledAt: new Date(Date.now() + 3600000) } }));
    const early = await setStatus({ status: "interviewed", expectedStatus: "interview_scheduled" });
    expect(early.status).toBe(409);
    expect(early.body.code).toBe("INTERVIEW_NOT_HELD");
    expect(JobApplication.updateOne).not.toHaveBeenCalled();

    JobApplication.findById.mockReset(); // the refused request never used its second lookup
    wireStatus(mkApp({ status: "interview_scheduled", interview: { scheduledAt: past() } }));
    const late = await setStatus({ status: "interviewed", expectedStatus: "interview_scheduled" });
    expect(late.status).toBe(200);
    expect(JobApplication.updateOne).toHaveBeenCalledWith(
      { _id: "app1", status: "interview_scheduled" },
      { $set: expect.objectContaining({ status: "interviewed" }) }
    );
    expect(createNotificationForUser.mock.calls[0][0].message).toBe("Your application for Welder is now interviewed.");
  });

  test("a shortlisted applicant cannot be hired straight away", async () => {
    wireStatus(mkApp());
    const r = await setStatus({ status: "hired", expectedStatus: "shortlisted" });
    expect(r.status).toBe(409);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test.each(["interview_scheduled", "interviewed"])("%s cannot be a bulk target", async (status) => {
    const r = await call(employer.bulkUpdateApplicationStatuses, ereq({ body: { applicationIds: ["a1"], status, expectedStatuses: { a1: "shortlisted" } } }));
    expect(r.status).toBe(400);
  });

  test("the no-show reject belongs to a scheduled interview, not an interviewed applicant", async () => {
    wireSchedule(mkApp({ status: "interviewed", interview: { scheduledAt: past() } }));
    const r = await call(employer.markInterviewNoShow, ereq({ params: { applicationId: "app1" } }));
    expect(r.status).toBe(400);
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });
});

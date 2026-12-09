// Rejection / withdrawal reasons (mock-defense revision item 8).

jest.mock("../models/JobVacancy", () => ({ find: jest.fn(), findById: jest.fn() }));
jest.mock("../models/JobApplication", () => ({ find: jest.fn(), findById: jest.fn(), updateOne: jest.fn() }));
jest.mock("../models/Message", () => ({ create: jest.fn() }));
jest.mock("../models/JobseekerProfile", () => ({ find: jest.fn(), findOne: jest.fn() }));
jest.mock("../models/User", () => ({ findById: jest.fn(), find: jest.fn() }));
jest.mock("../models/Follow", () => ({ exists: jest.fn() }));
jest.mock("../models/SystemSettings", () => ({ getSingleton: jest.fn() }));
jest.mock("../controllers/messageController", () => ({ ensureConversationBetweenUsers: jest.fn() }));
jest.mock("../services/notificationService", () => ({ createNotificationForUser: jest.fn() }));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn() }));
jest.mock("../services/profileProjection", () => ({ resolveRelationship: jest.fn(), projectJobseeker: jest.fn(), projectApplicant: jest.fn() }));
jest.mock("../services/bannerTemplateService", () => ({ resolveCover: jest.fn() }));
jest.mock("../services/archivedJobsService", () => ({ FILTERS: [], SORTS: [], HIRED_STATUSES: ["hired"] }));
jest.mock("../utils/qualificationRules", () => ({ normalizeQualificationList: jest.fn() }));
jest.mock("../utils/age", () => ({ MIN_ACCOUNT_AGE: 15, getAgeTier: jest.fn(), TIERS: {} }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const JobApplication = require("../models/JobApplication");
const Message = require("../models/Message");
const JobseekerProfile = require("../models/JobseekerProfile");
const { ensureConversationBetweenUsers } = require("../controllers/messageController");
const { createNotificationForUser } = require("../services/notificationService");
const { logAuditEvent } = require("../services/auditService");
const employer = require("../controllers/employerController");
const { resolveReason, REJECTION_REASONS, WITHDRAWAL_REASONS, OTHER_REASON } = require("../data/applicationReasons");
const { makeReq, call } = require("../testUtils/httpMocks");

const EMP = "emp1";
const ereq = (o = {}) => makeReq({ user: { id: EMP, _id: EMP, role: "employer" }, app: { get: jest.fn(() => null) }, ...o });

beforeEach(() => {
  jest.resetAllMocks();
  createNotificationForUser.mockResolvedValue();
  logAuditEvent.mockResolvedValue();
  JobApplication.updateOne.mockResolvedValue({ matchedCount: 1 });
});

describe("resolveReason", () => {
  test("blank is fine unless required", () => {
    expect(resolveReason(REJECTION_REASONS, "", "")).toEqual({ ok: true, reason: "", reasonOther: "" });
    expect(resolveReason(REJECTION_REASONS, undefined, undefined).ok).toBe(true);
    expect(resolveReason(REJECTION_REASONS, "", "", { required: true }).ok).toBe(false);
  });

  test("a listed reason passes and drops stray free text", () => {
    expect(resolveReason(WITHDRAWAL_REASONS, "No longer interested", "ignored")).toEqual({
      ok: true, reason: "No longer interested", reasonOther: "",
    });
  });

  test("an unknown reason is rejected", () => {
    expect(resolveReason(REJECTION_REASONS, "Because I said so", "").ok).toBe(false);
  });

  test("Other needs text and the text is trimmed and capped", () => {
    expect(resolveReason(REJECTION_REASONS, OTHER_REASON, "  ").ok).toBe(false);
    const ok = resolveReason(REJECTION_REASONS, OTHER_REASON, `  ${"x".repeat(500)}  `);
    expect(ok.ok).toBe(true);
    expect(ok.reasonOther).toHaveLength(200);
  });

  test("both lists are alphabetical with Other last", () => {
    for (const list of [REJECTION_REASONS, WITHDRAWAL_REASONS]) {
      const head = list.slice(0, -1);
      expect(list[list.length - 1]).toBe(OTHER_REASON);
      expect([...head].sort((a, b) => a.localeCompare(b))).toEqual(head);
    }
  });
});

describe("employer rejection reason", () => {
  const mkApp = (o = {}) => ({
    _id: "app1", status: "under_review", vacancy: { title: "Welder", employer: EMP }, applicant: { _id: "app-user", name: "Ann" },
    save: jest.fn().mockResolvedValue(), ...o,
  });
  const wire = (application) => {
    JobApplication.findById
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue(application) })) })
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue({ toObject: () => ({ applicant: null }) }) })) });
    ensureConversationBetweenUsers.mockResolvedValue({ _id: "c1", save: jest.fn().mockResolvedValue() });
    Message.create.mockResolvedValue({ _id: "m1", content: "x", createdAt: "t" });
    JobseekerProfile.findOne.mockResolvedValue({});
  };
  const run = (body) => call(employer.updateApplicationStatus, ereq({ params: { applicationId: "app1" }, body: { expectedStatus: "under_review", ...body } }));

  test("a rejection stores the reason and tells the applicant", async () => {
    const app = mkApp();
    wire(app);
    const r = await run({ status: "rejected", rejectionReason: "Position already filled" });
    expect(r.status).toBe(200);
    expect(app.rejectionReason).toBe("Position already filled");
    expect(createNotificationForUser).toHaveBeenCalledWith(expect.objectContaining({
      message: "Your application for Welder is now rejected. Reason: Position already filled.",
      metadata: expect.objectContaining({ reason: "Position already filled" }),
    }));
  });

  test("Other uses the typed text", async () => {
    const app = mkApp();
    wire(app);
    await run({ status: "rejected", rejectionReason: "Other", rejectionReasonOther: "Role was cancelled" });
    expect(app.rejectionReasonOther).toBe("Role was cancelled");
    expect(createNotificationForUser.mock.calls[0][0].message).toContain("Reason: Role was cancelled.");
  });

  test("a bad reason is 400 and nothing is saved", async () => {
    const app = mkApp();
    wire(app);
    const r = await run({ status: "rejected", rejectionReason: "nope" });
    expect(r.status).toBe(400);
    expect(app.save).not.toHaveBeenCalled();
  });

  test("rejecting with no reason is still allowed", async () => {
    const app = mkApp();
    wire(app);
    expect((await run({ status: "rejected" })).status).toBe(200);
    expect(app.rejectionReason).toBeUndefined();
  });

  test("editing only the note of a rejected application keeps its stored reason", async () => {
    const app = mkApp({ status: "rejected", rejectionReason: "Position already filled" });
    wire(app);
    const r = await call(employer.updateApplicationStatus, ereq({ params: { applicationId: "app1" }, body: { status: "rejected", expectedStatus: "rejected", employerNote: "Thanks for applying" } }));
    expect(r.status).toBe(200);
    expect(app.rejectionReason).toBe("Position already filled");
    expect(app.employerNote).toBe("Thanks for applying");
    expect(createNotificationForUser).not.toHaveBeenCalled();
  });});

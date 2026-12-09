// A job whose slots are all hired is closed and archived as filled, and takes no more hires.

jest.mock("../models/JobVacancy", () => ({ find: jest.fn(), findById: jest.fn() }));
jest.mock("../models/JobApplication", () => ({ find: jest.fn(), findById: jest.fn(), findOne: jest.fn(), exists: jest.fn(), updateOne: jest.fn(), countDocuments: jest.fn() }));
jest.mock("../models/Message", () => ({ create: jest.fn() }));
jest.mock("../models/JobseekerProfile", () => ({ find: jest.fn(), findOne: jest.fn() }));
jest.mock("../models/Follow", () => ({ exists: jest.fn() }));
jest.mock("../models/SystemSettings", () => ({ getSingleton: jest.fn() }));
jest.mock("../controllers/messageController", () => ({ ensureConversationBetweenUsers: jest.fn() }));
jest.mock("../services/notificationService", () => ({ createNotificationForUser: jest.fn() }));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn() }));
jest.mock("../services/profileProjection", () => ({ resolveRelationship: jest.fn(), projectJobseeker: jest.fn(), projectApplicant: jest.fn() }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../controllers/jobController", () => ({ archiveJobRecord: jest.fn().mockResolvedValue({}) }));

const JobVacancy = require("../models/JobVacancy");
const JobApplication = require("../models/JobApplication");
const Message = require("../models/Message");
const JobseekerProfile = require("../models/JobseekerProfile");
const { ensureConversationBetweenUsers } = require("../controllers/messageController");
const { createNotificationForUser } = require("../services/notificationService");
const { logAuditEvent } = require("../services/auditService");
const { archiveJobRecord } = require("../controllers/jobController");
const employer = require("../controllers/employerController");
const { fillState, closeJobIfFilled } = require("../services/jobFillService");
const { isFilledJob } = require("../utils/jobDisplay");
const { makeReq, call } = require("../testUtils/httpMocks");

const EMP = "emp1";
const ereq = (o = {}) => makeReq({ user: { id: EMP, _id: EMP, role: "employer" }, app: { get: jest.fn(() => null) }, ...o });
const job = (o = {}) => ({ _id: "j1", slots: 2, archived: false, ...o });

beforeEach(() => {
  jest.resetAllMocks();
  createNotificationForUser.mockResolvedValue();
  logAuditEvent.mockResolvedValue();
  JobApplication.updateOne.mockResolvedValue({ matchedCount: 1 });
  archiveJobRecord.mockResolvedValue({});
});

const withJob = (j, hired) => {
  JobVacancy.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(j) });
  JobApplication.countDocuments.mockResolvedValue(hired);
};

describe("fill state", () => {
  test("full when hires reach the slots", async () => {
    withJob(job({ slots: 2 }), 2);
    expect(await fillState("j1")).toMatchObject({ slots: 2, hired: 2, full: true });
  });
  test("not full below the slots, or when no slots are set", async () => {
    withJob(job({ slots: 2 }), 1);
    expect((await fillState("j1")).full).toBe(false);
    withJob(job({ slots: 0 }), 5);
    expect((await fillState("j1")).full).toBe(false);
  });
  test("closeJobIfFilled archives a filled job as quota_reached, and leaves others alone", async () => {
    withJob(job({ slots: 1 }), 1);
    expect(await closeJobIfFilled("j1")).toBe(true);
    expect(archiveJobRecord).toHaveBeenCalledWith(expect.objectContaining({ _id: "j1" }), "quota_reached", null, { closedBy: "employer" });
    archiveJobRecord.mockClear();
    withJob(job({ slots: 3 }), 1);
    expect(await closeJobIfFilled("j1")).toBe(false);
    expect(archiveJobRecord).not.toHaveBeenCalled();
  });
  test("a job with every slot hired is off the feed", () => {
    expect(isFilledJob({ slots: 2, remainingSlots: 0 })).toBe(true);
    expect(isFilledJob({ slots: 2, remainingSlots: 1 })).toBe(false);
    expect(isFilledJob({ slots: 0, remainingSlots: 0 })).toBe(false);
  });
});

describe("hiring into a full job", () => {
  const mkApp = () => ({ _id: "app1", status: "shortlisted", vacancy: { _id: "j1", title: "Welder", employer: EMP }, applicant: { _id: "u1", name: "Ann" } });
  const wire = () => {
    JobApplication.findById
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue(mkApp()) })) })
      .mockReturnValueOnce({ populate: jest.fn(() => ({ populate: jest.fn().mockResolvedValue({ toObject: () => ({ applicant: null }) }) })) });
    ensureConversationBetweenUsers.mockResolvedValue({ _id: "c1", save: jest.fn().mockResolvedValue() });
    Message.create.mockResolvedValue({ _id: "m1", content: "x", createdAt: "t" });
    JobseekerProfile.findOne.mockResolvedValue({});
  };
  const hire = () => call(employer.updateApplicationStatus, ereq({ params: { applicationId: "app1" }, body: { status: "hired", expectedStatus: "shortlisted" } }));

  test("409 SLOTS_FULL when every slot is already taken, and nothing is saved", async () => {
    wire();
    withJob(job({ slots: 1 }), 1);
    const r = await hire();
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("SLOTS_FULL");
    expect(JobApplication.updateOne).not.toHaveBeenCalled();
  });

  test("the hire that takes the last slot closes the job as filled", async () => {
    wire();
    JobVacancy.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(job({ slots: 2 })) });
    JobApplication.countDocuments.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const r = await hire();
    expect(r.status).toBe(200);
    expect(archiveJobRecord).toHaveBeenCalledWith(expect.anything(), "quota_reached", null, { closedBy: "employer" });
  });
});

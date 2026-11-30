// Permanent delete of employer / jobseeker accounts: validation, the cascade, the
// partial-failure path and the scheduled purge that finishes it.

jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn().mockResolvedValue() }));
jest.mock("../services/storageService", () => ({ remove: jest.fn() }));
jest.mock("../models/User", () => ({ findById: jest.fn(), findOneAndUpdate: jest.fn(), deleteOne: jest.fn(), find: jest.fn() }));
jest.mock("../models/SystemSettings", () => ({ getSingleton: jest.fn() }));
jest.mock("../models/JobVacancy", () => ({ find: jest.fn(), deleteMany: jest.fn() }));
jest.mock("../models/JobApplication", () => ({ aggregate: jest.fn(), find: jest.fn(), deleteMany: jest.fn() }));
jest.mock("../models/AccountRecoveryRequest", () => ({ find: jest.fn(), deleteMany: jest.fn() }));
jest.mock("../models/Conversation", () => ({ find: jest.fn(), deleteMany: jest.fn() }));
jest.mock("../models/Message", () => ({ deleteMany: jest.fn() }));
jest.mock("../models/JobseekerDocument", () => ({ find: jest.fn(), deleteMany: jest.fn(), countDocuments: jest.fn() }));
jest.mock("../models/SpesApplication", () => ({ find: jest.fn(), deleteMany: jest.fn(), countDocuments: jest.fn() }));
jest.mock("../models/Appeal", () => ({ deleteMany: jest.fn() }));
["JobseekerProfile", "EmployerProfile", "JobLike", "NewsLike", "NewsComment", "Follow", "Notification", "ContactShare", "EmailOutbox", "QualificationTemplate", "MatchWeightProfile", "ResumePhoto"].forEach((name) => {
  jest.mock(`../models/${name}`, () => ({ deleteMany: jest.fn(), updateMany: jest.fn() }));
});

const User = require("../models/User");
const SystemSettings = require("../models/SystemSettings");
const JobVacancy = require("../models/JobVacancy");
const JobApplication = require("../models/JobApplication");
const AccountRecoveryRequest = require("../models/AccountRecoveryRequest");
const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const JobseekerDocument = require("../models/JobseekerDocument");
const SpesApplication = require("../models/SpesApplication");
const Appeal = require("../models/Appeal");
const JobLike = require("../models/JobLike");
const MatchWeightProfile = require("../models/MatchWeightProfile");
const Notification = require("../models/Notification");
const storage = require("../services/storageService");
const { logAuditEvent } = require("../services/auditService");
const svc = require("../services/userDeletionService");
const { runPurgeCycle } = require("../services/purgeWorker");

// Thenable chain standing in for a Mongoose query.
const query = (value) => {
  const q = { select: () => q, sort: () => q, limit: () => q, lean: () => q, then: (res, rej) => Promise.resolve(value).then(res, rej) };
  return q;
};

const ACTOR = "aaaaaaaaaaaaaaaaaaaaaaaa";
const TARGET = "bbbbbbbbbbbbbbbbbbbbbbbb";

const account = (over = {}) => ({ _id: TARGET, role: "jobseeker", isActive: true, accountStatus: "active", deletedAt: null, username: "juan.dc", email: "juan@example.com", ...over });
const erase = (over = {}) => ({ actorId: ACTOR, targetId: TARGET, reason: "other", confirm: "juan.dc", acknowledge: true, storage, ...over });
const rejects = (promise, status, code) => expect(promise).rejects.toMatchObject({ status, code });

beforeEach(() => {
  jest.resetAllMocks();
  logAuditEvent.mockResolvedValue();
  SystemSettings.getSingleton.mockResolvedValue({});
  JobApplication.aggregate.mockResolvedValue([]);
  JobseekerDocument.countDocuments.mockResolvedValue(0);
  SpesApplication.countDocuments.mockResolvedValue(0);
  JobVacancy.find.mockReturnValue(query([]));
  JobVacancy.deleteMany.mockResolvedValue({ deletedCount: 0 });
  JobApplication.find.mockReturnValue(query([]));
  JobApplication.deleteMany.mockResolvedValue({ deletedCount: 0 });
  JobseekerDocument.find.mockReturnValue(query([]));
  JobseekerDocument.deleteMany.mockResolvedValue({ deletedCount: 0 });
  SpesApplication.find.mockReturnValue(query([]));
  SpesApplication.deleteMany.mockResolvedValue({ deletedCount: 0 });
  Appeal.deleteMany.mockResolvedValue({ deletedCount: 0 });
  AccountRecoveryRequest.find.mockReturnValue(query([]));
  AccountRecoveryRequest.deleteMany.mockResolvedValue({ deletedCount: 0 });
  Conversation.find.mockReturnValue(query([]));
  Conversation.deleteMany.mockResolvedValue({ deletedCount: 0 });
  Message.deleteMany.mockResolvedValue({ deletedCount: 0 });
  ["JobseekerProfile", "EmployerProfile", "JobLike", "NewsLike", "NewsComment", "Follow", "Notification", "ContactShare", "EmailOutbox", "QualificationTemplate", "MatchWeightProfile", "ResumePhoto"].forEach((name) => {
    const model = require(`../models/${name}`);
    model.deleteMany.mockResolvedValue({ deletedCount: 0 });
    model.updateMany.mockResolvedValue({ modifiedCount: 0 });
  });
  storage.remove.mockResolvedValue();
  User.deleteOne.mockResolvedValue({ deletedCount: 1 });
  User.findOneAndUpdate.mockResolvedValue({ _id: TARGET, role: "jobseeker" });
  // First read validates the target; later reads (inside the erase) see the deleted marker.
  User.findById.mockImplementation(() => query(account()));
});

describe("hardDeleteUser validation", () => {
  test("refuses your own account", async () => {
    await rejects(svc.hardDeleteUser(erase({ targetId: ACTOR })), 400, "DELETE_SELF");
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test("refuses staff accounts", async () => {
    for (const role of ["admin", "superadmin"]) {
      User.findById.mockImplementation(() => query(account({ role })));
      await rejects(svc.hardDeleteUser(erase()), 403, "DELETE_STAFF");
    }
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test("refuses a missing or already deleted account", async () => {
    User.findById.mockImplementation(() => query(null));
    await rejects(svc.hardDeleteUser(erase()), 404, "NOT_FOUND");
    User.findById.mockImplementation(() => query(account({ deletedAt: new Date() })));
    await rejects(svc.hardDeleteUser(erase()), 409, "ALREADY_DELETED");
  });

  test("needs a listed reason, the typed username or email, and the acknowledgement", async () => {
    await rejects(svc.hardDeleteUser(erase({ reason: "because" })), 400, "REASON_REQUIRED");
    await rejects(svc.hardDeleteUser(erase({ confirm: "someone.else" })), 400, "CONFIRMATION_MISMATCH");
    await rejects(svc.hardDeleteUser(erase({ acknowledge: undefined })), 400, "ACKNOWLEDGE_REQUIRED");
    await rejects(svc.hardDeleteUser(erase({ acknowledge: "true" })), 400, "ACKNOWLEDGE_REQUIRED");
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
    expect(User.deleteOne).not.toHaveBeenCalled();
  });

  test("an active account can be deleted directly (typed email also works)", async () => {
    let reads = 0;
    User.findById.mockImplementation(() => query(account(reads++ === 0 ? {} : { deletedAt: new Date() })));
    const result = await svc.hardDeleteUser(erase({ confirm: "JUAN@example.com" }));
    expect(result.completed).toBe(true);
  });

  test("two racing deletes: the loser gets a conflict and erases nothing", async () => {
    User.findOneAndUpdate.mockResolvedValue(null);
    await rejects(svc.hardDeleteUser(erase()), 409, "CONFLICT");
    expect(User.deleteOne).not.toHaveBeenCalled();
    expect(JobseekerDocument.find).not.toHaveBeenCalled();
  });

  test("the marker closes the account and is due for the scheduled purge at once", async () => {
    await svc.hardDeleteUser(erase());
    const [filter, update] = User.findOneAndUpdate.mock.calls[0];
    expect(filter).toMatchObject({ deletedAt: null });
    expect(update.$set).toMatchObject({ isActive: false, deletedBy: ACTOR, deleteReason: "other" });
    expect(update.$set.purgeAfter).toBeInstanceOf(Date);
    expect(update.$inc).toEqual({ tokenVersion: 1 });
  });
});

describe("hardDeleteUser cascade", () => {
  // After the marker the erase reads the account again, now with deletedAt set.
  const deletedAccount = (over = {}) => {
    let reads = 0;
    User.findById.mockImplementation(() => query(reads++ === 0 ? account(over) : account({ ...over, deletedAt: new Date() })));
  };

  test("employer: removes postings, their applications and application files, likes, weights, then the user", async () => {
    deletedAccount({ role: "employer" });
    JobVacancy.find.mockReturnValue(query([{ _id: "v1" }, { _id: "v2" }]));
    JobApplication.find.mockReturnValue(query([
      { _id: "a1", resume: "resumes/a1.pdf", coverLetterFile: "covers/a1.pdf" },
      { _id: "a2", resume: "docs/shared.pdf", resumeDocumentId: "d9", coverLetterFile: "" },
    ]));
    JobApplication.deleteMany.mockResolvedValue({ deletedCount: 2 });
    JobVacancy.deleteMany.mockResolvedValue({ deletedCount: 2 });

    const result = await svc.hardDeleteUser(erase({ confirm: "juan.dc" }));

    expect(result.completed).toBe(true);
    expect(JobApplication.find).toHaveBeenCalledWith({ vacancy: { $in: ["v1", "v2"] } });
    expect(JobApplication.deleteMany).toHaveBeenCalledWith({ _id: { $in: ["a1", "a2"] } });
    // The file that belongs to the applicant's own document is not touched.
    const removed = storage.remove.mock.calls.map((c) => c[0]);
    expect(removed).toEqual(expect.arrayContaining(["resumes/a1.pdf", "covers/a1.pdf"]));
    expect(removed).not.toContain("docs/shared.pdf");
    expect(JobLike.deleteMany).toHaveBeenCalledWith({ jobId: { $in: ["v1", "v2"] } });
    expect(MatchWeightProfile.deleteMany).toHaveBeenCalledWith({ vacancy: { $in: ["v1", "v2"] } });
    expect(JobVacancy.deleteMany).toHaveBeenCalledWith({ employer: TARGET });
    expect(User.deleteOne).toHaveBeenCalledWith({ _id: TARGET, deletedAt: { $ne: null } });
    expect(result.counts.JobVacancy).toBe(2);
  });

  test("jobseeker: removes applications, SPES applications with their files, appeals, recovery proofs, documents", async () => {
    deletedAccount();
    JobseekerDocument.find.mockReturnValue(query([{ _id: "d1", storedValue: "docs/d1.pdf" }]));
    JobApplication.find.mockReturnValue(query([{ _id: "a1", resume: "", coverLetterFile: "" }]));
    SpesApplication.find.mockReturnValue(query([{ _id: "s1", documents: [{ fileUrl: "spes/s1-a.pdf" }, { fileUrl: "spes/s1-b.pdf" }] }]));
    AccountRecoveryRequest.find.mockReturnValue(query([{ _id: "r1", governmentIdFile: "rec/id.jpg", selfieFile: "rec/self.jpg" }]));

    const result = await svc.hardDeleteUser(erase());

    expect(result.completed).toBe(true);
    expect(JobApplication.find).toHaveBeenCalledWith({ applicant: TARGET });
    expect(JobApplication.deleteMany).toHaveBeenCalledWith({ _id: { $in: ["a1"] } });
    expect(SpesApplication.deleteMany).toHaveBeenCalledWith({ _id: { $in: ["s1"] } });
    expect(Appeal.deleteMany).toHaveBeenCalledWith({ user: TARGET });
    expect(AccountRecoveryRequest.deleteMany).toHaveBeenCalledWith({ _id: { $in: ["r1"] } });
    expect(JobseekerDocument.deleteMany).toHaveBeenCalledWith({ _id: { $in: ["d1"] } });
    expect(storage.remove.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(["docs/d1.pdf", "spes/s1-a.pdf", "spes/s1-b.pdf", "rec/id.jpg", "rec/self.jpg"])
    );
    expect(JobVacancy.deleteMany).not.toHaveBeenCalled();
    expect(Notification.updateMany).toHaveBeenCalledWith({ actor: TARGET }, { $set: { actor: null } });
  });

  test("a failed file removal keeps that row, the postings and the user, and reports partial", async () => {
    deletedAccount({ role: "employer" });
    JobVacancy.find.mockReturnValue(query([{ _id: "v1" }]));
    JobApplication.find.mockReturnValue(query([{ _id: "a1", resume: "resumes/a1.pdf" }, { _id: "a2", resume: "resumes/a2.pdf" }]));
    storage.remove.mockImplementation(async (value) => {
      if (value === "resumes/a2.pdf") throw new Error("storage down");
    });

    const result = await svc.hardDeleteUser(erase());

    expect(result.completed).toBe(false);
    expect(result.status).toBe("partial");
    expect(JobApplication.deleteMany).toHaveBeenCalledWith({ _id: { $in: ["a1"] } });
    expect(JobVacancy.deleteMany).not.toHaveBeenCalled();
    expect(User.deleteOne).not.toHaveBeenCalled();
  });

  test("an unexpected error mid-way is reported as partial, never thrown after the marker", async () => {
    deletedAccount();
    Message.deleteMany.mockRejectedValue(new Error("db down"));
    const result = await svc.hardDeleteUser(erase());
    expect(result.completed).toBe(false);
    expect(User.deleteOne).not.toHaveBeenCalled();
  });
});

describe("eraseUser", () => {
  test("only works on an account already marked deleted, and only employer / jobseeker", async () => {
    User.findById.mockImplementation(() => query(account()));
    expect(await svc.eraseUser(TARGET, { storage })).toEqual({ status: "not_deleted" });
    User.findById.mockImplementation(() => query(account({ role: "admin", deletedAt: new Date() })));
    expect(await svc.eraseUser(TARGET, { storage })).toEqual({ status: "skipped_role" });
    User.findById.mockImplementation(() => query(null));
    expect(await svc.eraseUser(TARGET, { storage })).toEqual({ status: "missing" });
    expect(User.deleteOne).not.toHaveBeenCalled();
  });

  test("a second run after a partial one finishes the job", async () => {
    User.findById.mockImplementation(() => query(account({ deletedAt: new Date() })));
    Message.deleteMany.mockRejectedValueOnce(new Error("db down"));
    expect((await svc.eraseUser(TARGET, { storage })).status).toBe("partial");
    expect(User.deleteOne).not.toHaveBeenCalled();
    expect((await svc.eraseUser(TARGET, { storage })).status).toBe("erased");
    expect(User.deleteOne).toHaveBeenCalledTimes(1);
  });
});

describe("scheduled purge", () => {
  test("erases accounts that are due, writes an audit entry with counts only, and counts partials", async () => {
    User.find.mockReturnValue(query([{ _id: "u1", role: "jobseeker" }, { _id: "u2", role: "employer" }]));
    User.findById.mockImplementation(() => query(account({ deletedAt: new Date() })));
    Message.deleteMany.mockResolvedValueOnce({ deletedCount: 0 }).mockRejectedValueOnce(new Error("db down"));

    const totals = await runPurgeCycle();

    expect(totals).toMatchObject({ due: 2, erased: 1, partial: 1 });
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    const entry = logAuditEvent.mock.calls[0][0];
    expect(entry).toMatchObject({ action: "admin.user.hard_deleted", actorRole: "system" });
    expect(JSON.stringify(entry.metadata)).not.toMatch(/juan|@example/);
  });

  test("a dry run changes nothing", async () => {
    User.find.mockReturnValue(query([{ _id: "u1", role: "jobseeker" }]));
    const totals = await runPurgeCycle({ dryRun: true });
    expect(totals.due).toBe(1);
    expect(User.deleteOne).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  test("only soft-deleted, unpurged employer / jobseeker accounts past purgeAfter are selected", async () => {
    User.find.mockReturnValue(query([]));
    await runPurgeCycle();
    const filter = User.find.mock.calls[0][0];
    expect(filter).toMatchObject({ deletedAt: { $ne: null }, purgedAt: null, role: { $in: ["employer", "jobseeker"] } });
    expect(filter.purgeAfter.$lte).toBeInstanceOf(Date);
  });
});

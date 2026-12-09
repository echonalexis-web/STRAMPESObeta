// The ONE place that changes a JobApplication's status. Every path that moves an
// application (employer update, employer bulk update, no-show reject, applicant withdraw,
// applicant re-apply) goes through here, so the dates the reports rely on are always set:
//
//   statusUpdatedAt   the last change (kept as before)
//   hiredAt           when the application became "hired"; cleared if the hire is undone
//   firstResponseAt   when the employer first acted on it (first move out of pending), set once
//
// server/tests/applicationStatusPaths.test.js proves every path uses this helper, and
// fails if code assigns application.status directly again.

const PENDING_VALUES = ["pending", "applied"];
const HIRED_VALUES = ["hired", "accepted"];
// Moves that count as the employer responding. Withdrawing is the applicant's own act.
const RESPONSE_VALUES = ["under_review", "reviewed", "shortlisted", "interview_scheduled", "interviewed", "approved", "rejected", "hired", "accepted"];

const norm = (status) => String(status || "").trim().toLowerCase();

// Applies a new status and the dates that go with it. `application` is a Mongoose document
// (or any object with the same fields); the caller saves it.
const setApplicationStatus = (application, nextStatus, { now = new Date() } = {}) => {
  const previous = norm(application.status);
  const next = norm(nextStatus);

  application.status = nextStatus;
  application.statusUpdatedAt = now;

  // Any state that is not yet a response (pending, a legacy Applied, an empty status) can be
  // answered; a withdrawn application is not answered by the employer.
  const unanswered = !RESPONSE_VALUES.includes(previous) && previous !== "withdrawn";
  if (!application.firstResponseAt && unanswered && RESPONSE_VALUES.includes(next)) {
    application.firstResponseAt = now;
  }

  const wasHired = HIRED_VALUES.includes(previous);
  const isHired = HIRED_VALUES.includes(next);
  if (isHired && !wasHired) {
    application.hiredAt = now;
    application.hiredAtApproximate = false;
  } else if (!isHired && wasHired) {
    // The hire was undone: it is no longer a hire, so it has no hire date.
    application.hiredAt = null;
    application.hiredAtApproximate = false;
  }
  return application;
};

// The fields that reset a row when a withdrawn application is re-submitted: it is a fresh
// application, so response and hire dates start over. Used inside `application.set({...})`.
const reactivationFields = () => ({
  status: "pending",
  rejectionReason: "",
  rejectionReasonOther: "",
  withdrawalReason: "",
  withdrawalReasonOther: "",
  statusUpdatedAt: null,
  hiredAt: null,
  hiredAtApproximate: false,
  firstResponseAt: null,
});

// The fields a status change touches (setApplicationStatus plus the reason and note an employer sends with it).
const STATUS_FIELDS = [
  "status", "statusUpdatedAt", "hiredAt", "hiredAtApproximate", "firstResponseAt",
  "rejectionReason", "rejectionReasonOther", "employerNote",
];

// Saves a status change only if the stored status is still `previousStatus` (the value read when
// the change was decided). Two employers acting on the same applicant cannot overwrite each other:
// the second write matches nothing and the caller answers 409. Returns true when it was saved.
// `extra` is added to the $set (for example { "interview.noShow": true }).
const saveStatusChange = async (application, previousStatus, extra = {}) => {
  const JobApplication = require("../models/JobApplication");
  const $set = { ...extra };
  for (const field of STATUS_FIELDS) if (application[field] !== undefined) $set[field] = application[field];
  const result = await JobApplication.updateOne({ _id: application._id, status: previousStatus }, { $set });
  return Number(result?.matchedCount ?? result?.n ?? 0) > 0;
};

// The one write that ends a hire's employment (the application stays hired). Matches only a hired,
// not-yet-ended application, so it cannot be written twice. Returns true when it was saved.
const recordEmploymentEnd = async (applicationId, { by, reason, endedAt, note }) => {
  const JobApplication = require("../models/JobApplication");
  const result = await JobApplication.updateOne(
    { _id: applicationId, status: { $in: HIRED_VALUES }, employmentEndedAt: null },
    { $set: { employmentEndedAt: endedAt, employmentEndReason: reason, employmentEndedBy: by, employmentEndNote: note || "" } }
  );
  return Number(result?.matchedCount ?? result?.n ?? 0) > 0;
};

// Statuses of an application that is still in play (not rejected, withdrawn or hired).
const OPEN_VALUES = ["pending", "applied", "under_review", "reviewed", "shortlisted", "interview_scheduled", "interviewed", "approved", "Applied", "Reviewed"];
// The reason written on an application that was withdrawn because its applicant got hired elsewhere.
const HIRED_ELSEWHERE_REASON = "Hired by another employer";

// True when the applicant holds a hire that has not ended, on an application other than `exceptApplicationId`.
const hasActiveHire = async (applicantId, exceptApplicationId = null) => {
  const JobApplication = require("../models/JobApplication");
  const filter = { applicant: applicantId, status: { $in: HIRED_VALUES }, employmentEndedAt: null };
  if (exceptApplicationId) filter._id = { $ne: exceptApplicationId };
  return Boolean(await JobApplication.exists(filter));
};

// An applicant was hired: every other application of theirs that is still in play is withdrawn, with the
// reason HIRED_ELSEWHERE_REASON. Each one is saved with the same guard as any status change, so an
// application that moved in the meantime is left alone. Returns the withdrawn applications (vacancy populated
// with title and employer) so the caller can tell the people involved.
const withdrawOtherApplications = async (applicantId, hiredApplicationId, { now = new Date() } = {}) => {
  const JobApplication = require("../models/JobApplication");
  const others = await JobApplication.find({
    applicant: applicantId,
    _id: { $ne: hiredApplicationId },
    status: { $in: OPEN_VALUES },
  }).populate("vacancy", "title employer");

  const withdrawn = [];
  for (const application of others || []) {
    const previousStatus = application.status;
    setApplicationStatus(application, "withdrawn", { now });
    const extra = { withdrawalReason: HIRED_ELSEWHERE_REASON, withdrawalReasonOther: "" };
    if (await saveStatusChange(application, previousStatus, extra)) withdrawn.push(application);
  }
  return withdrawn;
};

module.exports = {
  setApplicationStatus, reactivationFields, saveStatusChange, recordEmploymentEnd,
  hasActiveHire, withdrawOtherApplications,
  PENDING_VALUES, HIRED_VALUES, RESPONSE_VALUES, OPEN_VALUES, HIRED_ELSEWHERE_REASON,
};

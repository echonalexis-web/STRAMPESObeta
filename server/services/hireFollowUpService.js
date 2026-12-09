// What happens to the rest of an applicant's applications once they are hired: each one still in play is
// withdrawn ("Hired by another employer"), and the applicant and the employers concerned are told.
// Called after the hire is saved; the caller wraps it in runPostCommit, so a failure here never undoes the hire.
const { withdrawOtherApplications, HIRED_ELSEWHERE_REASON } = require("./applicationStatusService");
const { createNotificationForUser } = require("./notificationService");
const { logAuditEvent } = require("./auditService");

// `hired` is the application that was just saved as hired (vacancy populated with title; applicant populated or an id).
// Returns the number of applications withdrawn.
const withdrawOthersAfterHire = async ({ hired, actorId, io, req }) => {
  const applicantId = hired.applicant?._id || hired.applicant;
  const hiredTitle = hired.vacancy?.title || "another job";
  const withdrawn = await withdrawOtherApplications(applicantId, hired._id);
  if (!withdrawn.length) return 0;

  const name = hired.applicant?.name || "The applicant";
  const titles = withdrawn.map((application) => application.vacancy?.title || "a job");

  await createNotificationForUser({
    recipientId: applicantId,
    actorId,
    type: "application_status",
    title: "Other applications withdrawn",
    message: `You were hired for ${hiredTitle}, so your other ${withdrawn.length === 1 ? "application was" : `${withdrawn.length} applications were`} withdrawn: ${titles.join(", ")}.`,
    relatedEntityType: "application",
    relatedEntityId: hired._id,
    actionUrl: "/applications",
    metadata: { status: "withdrawn", reason: HIRED_ELSEWHERE_REASON, count: withdrawn.length },
    io,
    preferenceKey: "notifyApplicationUpdate",
  });

  for (const application of withdrawn) {
    const employerId = application.vacancy?.employer;
    if (!employerId) continue;
    try {
      await createNotificationForUser({
        recipientId: employerId,
        actorId,
        type: "application_status",
        title: "Application withdrawn",
        message: `${name} was hired by another employer, so their application for ${application.vacancy?.title || "your job"} was withdrawn.`,
        relatedEntityType: "application",
        relatedEntityId: application._id,
        actionUrl: "/employer",
        metadata: { status: "withdrawn", reason: HIRED_ELSEWHERE_REASON, jobTitle: application.vacancy?.title || null },
        io,
        preferenceKey: "notifyApplicationUpdate",
      });
    } catch {
      // One employer's notification failing must not stop the others.
    }
  }

  await logAuditEvent({
    req,
    actorId,
    actorRole: "employer",
    action: "employer.application.auto_withdrawn",
    targetType: "application",
    targetId: String(hired._id),
    severity: "info",
    metadata: { reason: HIRED_ELSEWHERE_REASON, withdrawnApplicationIds: withdrawn.map((application) => String(application._id)) },
  });
  return withdrawn.length;
};

module.exports = { withdrawOthersAfterHire };

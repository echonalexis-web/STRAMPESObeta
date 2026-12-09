// client/src/constants/governmentIdStatus.js
// Review status of an applicant's government ID. Mirrors
// User.governmentIdVerificationStatus on the server.
export const GOVERNMENT_ID_STATUS_LABELS = {
  not_submitted: "Not submitted",
  pending_review: "Pending review",
  verified: "Verified",
  rejected: "Rejected",
};

// An ID uploaded before the status existed reads "not_submitted" while the file is there:
// that is a pending review. No file means nothing was submitted.
// Accepts a user ({ validIdFile, governmentIdVerificationStatus }) or the
// /profile/government-id metadata ({ hasFront, status }).
export function effectiveGovernmentIdStatus(source) {
  const hasFile = Boolean(source?.validIdFile || source?.hasFront);
  if (!hasFile) return "not_submitted";
  const status = source.status || source.governmentIdVerificationStatus;
  return !status || status === "not_submitted" ? "pending_review" : status;
}

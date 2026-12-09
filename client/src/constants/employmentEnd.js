// client/src/constants/employmentEnd.js
// Why a hire's employment ended. Mirrors server/data/employmentEnd.js (keep both in sync).
import { canonicalStatus } from "./applicationTransitions";

export const END_REASONS = [
  { value: "resigned", label: "Resigned" },
  { value: "terminated", label: "Terminated" },
  { value: "contract_ended", label: "Contract ended" },
  { value: "laid_off", label: "Laid off" },
  { value: "other", label: "Other" },
];

export const isEmploymentEnded = (application) => Boolean(application?.employmentEndedAt);

// A hired application whose employment is still going: the one "End employment" applies to.
export const canEndEmployment = (application) =>
  canonicalStatus(application?.status) === "hired" && !isEmploymentEnded(application);

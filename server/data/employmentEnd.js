// server/data/employmentEnd.js
// Why a hire's employment ended. Mirrors client/src/constants/employmentEnd.js (keep both in sync).
// Recorded on the hired application (employmentEndedAt, employmentEndReason, employmentEndedBy);
// the application itself stays "hired".

const END_REASONS = Object.freeze(["resigned", "terminated", "contract_ended", "laid_off", "other"]);

// What the applicant's profile reason becomes (the profile has its own list, utils/enumValues.js). A
// reason with no match (terminated, other) leaves the profile reason for the person to fill in.
const PROFILE_REASON = Object.freeze({
  resigned: "resigned",
  contract_ended: "finished_contract",
  laid_off: "laidoff_local",
});

const END_REASON_LABELS = Object.freeze({
  resigned: "resigned",
  terminated: "employment was terminated",
  contract_ended: "contract ended",
  laid_off: "laid off",
  other: "other reason",
});

module.exports = { END_REASONS, PROFILE_REASON, END_REASON_LABELS };

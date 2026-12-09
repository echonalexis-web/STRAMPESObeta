const mongoose = require("mongoose");

const jobApplicationSchema = new mongoose.Schema({
  applicant: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  vacancy: { type: mongoose.Schema.Types.ObjectId, ref: "JobVacancy", required: true },
  resume: { type: String, required: false },
  // Set only when `resume` was copied from a JobseekerDocument the applicant
  // saved earlier, instead of a one-off upload — see jobController.applyToJob.
  // Withdraw/update logic must never delete storage for a document-sourced
  // file, since the same library entry may still back other applications.
  resumeDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: "JobseekerDocument", default: null },
  coverLetter: { type: String, default: "", required: false },
  coverLetterFile: { type: String, default: "", required: false },
  coverLetterDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: "JobseekerDocument", default: null },
  // Canonical set going forward is the first 7: pending, under_review,
  // shortlisted, approved, rejected, hired, withdrawn. "under_review"
  // replaces the never-actually-settable "reviewed" (the employer UI never
  // offered it); "approved" and "withdrawn" are new. No controller ever
  // writes "Applied"/"Reviewed"/"Accepted"/"Rejected"/"reviewed" anymore —
  // they're kept in the enum ONLY so Mongoose's full-document validation
  // doesn't reject an unrelated save() (e.g. updateMyApplication editing a
  // resume) on a legacy document whose status hasn't been migrated yet via
  // server/scripts/migrateApplicationStatuses.js. Once that migration has
  // been run in every environment, these five can be removed.
  status: {
    type: String,
    enum: [
      "pending",
      "under_review",
      "shortlisted",
      "interview_scheduled",
      "interviewed",
      "approved",
      "rejected",
      "hired",
      "withdrawn",
      "Applied",
      "Reviewed",
      "Accepted",
      "Rejected",
      "reviewed",
    ],
    default: "pending"
  },
  employerNote: { type: String, default: "" },
  // Why the employer rejected the application / why the applicant withdrew it
  // (preset lists in server/data/applicationReasons.js). The "...Other" text is
  // filled only when the reason is "Other". Cleared when the status moves on.
  rejectionReason: { type: String, default: "" },
  rejectionReasonOther: { type: String, default: "" },
  withdrawalReason: { type: String, default: "" },
  withdrawalReasonOther: { type: String, default: "" },
  // "Include my photo in this application". Only meaningful when the applicant's
  // profile is hidden: it lets the employer see the avatar (never the cover) while
  // this application is active. Read-side rules live in services/profileProjection.js.
  includePhoto: { type: Boolean, default: false },
  statusUpdatedAt: { type: Date, default: null },
  // When the application became "hired". Set only by services/applicationStatusService.js on
  // the transition, cleared if the hire is undone. hiredAtApproximate marks a value filled in
  // from statusUpdatedAt by scripts/backfillApplicationDates.js; reports say "approximate".
  hiredAt: { type: Date, default: null },
  hiredAtApproximate: { type: Boolean, default: false },
  // The hire ended (resigned, terminated, contract ended...). The application stays "hired"; these say it is
  // over, so it stops counting against the vacancy's slots and no longer blocks applying elsewhere.
  // Set only by services/employmentEndService.js, by the employer or by the applicant.
  employmentEndedAt: { type: Date, default: null },
  employmentEndReason: { type: String, enum: ["", "resigned", "terminated", "contract_ended", "laid_off", "other"], default: "" },
  employmentEndedBy: { type: String, enum: ["", "employer", "applicant"], default: "" },
  employmentEndNote: { type: String, default: "", maxlength: 300 },
  // When the employer first acted on the application (the first move out of pending). Set once.
  firstResponseAt: { type: Date, default: null },
  appliedAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
  interview: {
    scheduledAt: { type: Date, default: null },
    mode: { type: String, enum: ["onsite", "online", null], default: null },
    location: { type: String, default: "" },
    notes: { type: String, default: "" },
    scheduledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedAt: { type: Date, default: null },
    noShow: { type: Boolean, default: false },
  },
});

// Prevents the same applicant from ending up with two applications to the
// same vacancy under concurrent requests — the pre-insert findOne check in
// jobController.applyToJob narrows the window but can't close it alone; this
// index is what actually rejects the second of two truly-simultaneous inserts.
// It also serves every "my applications" lookup (`{applicant}`), since that's
// this compound index's leftmost field — but NOT a vacancy-only lookup (the
// "applicants for this job" queries below need their own index for that).
jobApplicationSchema.index({ applicant: 1, vacancy: 1 }, { unique: true });
jobApplicationSchema.index({ vacancy: 1 });
// Daily application cap (middleware/applyGuards.js): count one applicant recent applications.
jobApplicationSchema.index({ applicant: 1, createdAt: -1 });

module.exports = mongoose.model("JobApplication", jobApplicationSchema);

const mongoose = require("mongoose");
const { getActiveValues } = require("../services/systemOptionService");

// Qualification sub-schema
const qualificationSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ["education", "experience", "skill", "certification", "license", "other"],
    required: true,
  },
  value: {
    type: String,
    required: true,
    trim: true,
  },
  // Shared skills catalog (utils/skillCatalog.js): the catalog id, or "custom:<normalized label>" for a typed
  // skill that is not in the catalog (then custom is true). value stays the display label. Absent on older
  // postings: they are read through utils/skillRefs.js and filled in by scripts/migrateSkillRefs.js.
  skillId: { type: String, default: undefined },
  custom: { type: Boolean, default: undefined },
  // Which document step a certification or licence belongs to (client form only).
  group: { type: String, enum: ["tesda", "clearance"], default: undefined },
  optional: {
    type: Boolean,
    default: false,
  },
  order: {
    type: Number,
    default: 0,
  },
}, { _id: false });

const jobVacancySchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String, required: true },
  location: { type: String, required: true },
  salary: { type: String, default: "", required: false },
  salaryMin: {
    type: Number,
    default: null,
  },
  salaryMax: {
    type: Number,
    default: null,
  },
  
  // NEW: Structured qualifications
  qualifications: {
    type: [qualificationSchema],
    default: [],
    required: false,
  },
  
  // DEPRECATED: Kept for backward compatibility
  requirements: {
    type: String,
    default: "",
    required: false,
  },
  
  applicationDeadline: { type: Date, default: null, required: false },
  // Validated dynamically against the admin-maintainable SystemOption
  // catalog (category "jobType") rather than a static enum — item 11,
  // markdowns/MOCK_DEFENSE_REVISION_STATUS.md. "Remote" is a legacy value
  // kept valid here but not admin-managed — see server/data/jobTypes.js
  // (still the seed source, server/scripts/seedSystemOptions.js) for why.
  jobType: {
    type: String,
    default: "Full-time",
    validate: {
      validator: async function (value) {
        if (!value || value === "Remote") return true;
        const active = await getActiveValues("jobType");
        // An empty catalog means "not configured yet" (e.g. the seed script
        // hasn't run) or "an admin deactivated everything" — either way,
        // reject nothing rather than locking out every job posting.
        if (active.size === 0) return true;
        return active.has(value);
      },
      message: (props) => `"${props.value}" is not a valid or active job type.`,
    },
  },
  slots: { type: Number, default: 1 },
  employer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  isActive: { type: Boolean, default: true },
  status: { type: String, enum: ["active", "closed", "draft"], default: "active" },
  isFeatured: { type: Boolean, default: false },
  featuredOrder: { type: Number, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },

  // ===== NEW: Fields for filtering (semantic recommendation) =====
  // Array as of the multi-industry change — an employer can operate in (and
  // tag a vacancy with) more than one industry. Legacy documents may still
  // have this stored as a plain string until the migration script
  // (server/scripts/migrateIndustryToArray.js) runs; code reading this field
  // elsewhere normalizes defensively rather than assuming the migration has
  // already happened everywhere.
  // Validated dynamically against the admin-maintainable SystemOption
  // catalog (category "industry") — item 11.
  industry: {
    type: [String],
    default: [],
    validate: {
      validator: async function (values) {
        if (!Array.isArray(values) || values.length === 0) return true;
        const active = await getActiveValues("industry");
        if (active.size === 0) return true; // see jobType validator above
        return values.every((v) => active.has(v));
      },
      message: "Contains an invalid or inactive industry.",
    },
  },
  workNature: {
    type: String,
    enum: ["remote", "onsite", "hybrid"],
    default: null,
  },
  // Optional name of the person applications are addressed to. Plain text, used only to greet
  // the applicant's cover letter ("Dear <name>,"). Older vacancies simply have none.
  hiringManagerName: { type: String, trim: true, maxlength: 80, default: "" },

  // ===== NEW: Structured "basic requirements" =====
  // Edited in the Qualifications & Requirements modal and read directly by the
  // matcher, so it no longer has to keyword-parse free-text education /
  // experience strings. All default to "unspecified" (null / empty), which the
  // matcher treats as "no requirement on this axis" — not a zero.
  minAge: { type: Number, default: null },
  maxAge: { type: Number, default: null },
  minEducationLevel: {
    type: String,
    enum: [
      "Elementary Graduate",
      "High School Graduate",
      "Senior High School Graduate",
      "Vocational / TESDA",
      "College Undergraduate",
      "College Graduate",
      "Master's Degree",
      "Doctorate",
      null,
    ],
    default: null,
  },
  // "…or equivalent work experience" — lets a candidate who misses the paper
  // qualification still qualify by meeting the experience bar.
  educationOrEquivalentExperience: { type: Boolean, default: false },
  // 0 = fresh graduates welcome; null = experience not a factor.
  minExperienceYears: { type: Number, default: null },
  languageRequirements: {
    type: [
      {
        language: { type: String, default: "" },
        read: { type: Boolean, default: false },
        write: { type: Boolean, default: false },
        speak: { type: Boolean, default: false },
        understand: { type: Boolean, default: false },
        required: { type: Boolean, default: true },
        _id: false,
      },
    ],
    default: [],
  },

  // NEW: Job archival and closure tracking
  archived: {
    type: Boolean,
    default: false,
  },
  archivedAt: {
    type: Date,
    default: null,
  },
  archiveReason: {
    type: String,
    enum: ["quota_reached", "manual_close", "deadline_passed", null],
    default: null,
  },
  closedAt: {
    type: Date,
    default: null,
  },
  // How and by whom the posting closed (Archived tab). Additive: older jobs have neither
  // and are shown with a neutral "Closed" (see services/archivedJobsService.js).
  closeReason: {
    type: String,
    enum: ["filled", "manual", "expired", "inactivity", "admin", null],
    default: null,
  },
  closedBy: {
    type: String,
    enum: ["employer", "system", "admin", null],
    default: null,
  },
  // Set once an "about to auto-close" warning notification has been sent to
  // the employer (see employerController.applyInactivityAutoCloseForEmployer),
  // so the lazy sweep doesn't re-notify every time the employer's dashboard
  // loads. Cleared when a fresh application comes in (see jobController.applyToJob).
  expiryWarnedAt: {
    type: Date,
    default: null,
  },
  archivedMetrics: {
    totalApplicants: { type: Number, default: 0 },
    qualifiedCount: { type: Number, default: 0 },
    shortlistedCount: { type: Number, default: 0 },
    hiredCount: { type: Number, default: 0 },
    hiredCandidateIds: [{ type: String, default: [] }],
    hiredCandidateNames: [{ type: String, default: [] }],
    qualifiedRate: { type: Number, default: 0 },
    shortlistedRate: { type: Number, default: 0 },
    hireRate: { type: Number, default: 0 },
    daysActive: { type: Number, default: 0 },
    archiveReason: {
      type: String,
      enum: ["quota_reached", "manual_close", "deadline_passed", null],
      default: null,
    },
    archivedAt: { type: Date, default: null },
  },
});

// Indexes for performance
jobVacancySchema.index({ "qualifications.type": 1 });
jobVacancySchema.index({ status: 1 });
jobVacancySchema.index({ industry: 1 });
jobVacancySchema.index({ workNature: 1 });
jobVacancySchema.index({ location: 1 });
jobVacancySchema.index({ salaryMin: 1, salaryMax: 1 });
jobVacancySchema.index({ archived: 1 });
jobVacancySchema.index({ closedAt: 1 });

module.exports = mongoose.model("JobVacancy", jobVacancySchema);
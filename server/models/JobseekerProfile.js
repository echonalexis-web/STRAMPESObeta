const mongoose = require("mongoose");
const { getActiveValues } = require("../services/systemOptionService");
const { EMPLOYMENT_STATUS_VALUES, EMPLOYMENT_TYPE_VALUES, UNEMPLOYMENT_REASON_VALUES } = require("../utils/enumValues");
const { TWENTY_FIRST_CENTURY_SKILLS, TECHNICAL_SKILLS_INFORMAL, LANGUAGE_TESTS, DIALECTS, PESO_PROGRAMS } = require("../data/nsrpOptions");

const jobseekerProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Personal Identity
    civilStatus: {
      type: String,
      enum: ["Divorced", "Live-in", "Married", "Other", "Separated", "Single", "Widowed", "Prefer not to say"],
      default: null,
    },
    // Free text shown only when civilStatus is "Other" — items 14/15's
    // "Other, please specify" fallback, mirroring governmentIdTypeOther
    // (server/models/User.js) exactly.
    civilStatusOther: { type: String, default: null },
    placeOfBirth: { type: String, default: null },
    citizenship: { type: String, default: null },
    height: { type: Number, default: null },
    // [mock-defense item 3] height/weight are stored canonically in cm/kg
    // (same as before); these record which unit the user last chose to
    // *display*/enter in, so the explicit selector round-trips on reload
    // instead of always resetting to cm/kg. Existing records predating this
    // field get the metric default via Mongoose's hydrate-time default fill —
    // same mechanism already used for civilStatusOther/disability above.
    heightUnit: { type: String, enum: ["cm", "ft_in"], default: "cm" },
    weight: { type: Number, default: null },
    weightUnit: { type: String, enum: ["kg", "lb"], default: "kg" },
    religion: { type: String, default: null },
    // Government IDs (optional)
    tin: { type: String, default: null },
    sssGsisNo: { type: String, default: null },
    pagibigNo: { type: String, default: null },
    philhealthNo: { type: String, default: null },
    // Contact
    landline: { type: String, default: null },
    mobileSecondary: { type: String, default: null },
    // Addresses (structured)
    presentAddress: {
      street: { type: String, default: "" },
      barangay: { type: String, default: "" },
      municipality: { type: String, default: "" },
      province: { type: String, default: "" },
      region: { type: String, default: "" },
    },
    permanentAddress: {
      street: { type: String, default: "" },
      barangay: { type: String, default: "" },
      municipality: { type: String, default: "" },
      province: { type: String, default: "" },
      region: { type: String, default: "" },
    },
    // Demographic Trackers
    // "None" and "Prefer not to say" are explicit sentinels so an empty
    // array (never asked / draft not saved yet) stays distinguishable from
    // "asked and the answer was no disability" or "asked and declined" —
    // the UI (EditProfile.jsx) enforces these two as mutually exclusive
    // with the actual disability types and with each other.
    disability: {
      type: [String],
      enum: ["Hearing", "Physical", "Speech", "Visual", "Others", "None", "Prefer not to say"],
      default: [],
    },
    // "Others" is no longer offered (revision item 4) but stays in the enum above so legacy
    // profiles that already carry it still validate; the forms drop it on the next save, and
    // authController clears this text whenever "Others" is not in the saved list.
    disabilityOther: { type: String, default: null },
    is4psBeneficiary: { type: Boolean, default: false },
    _4psHouseholdId: { type: String, default: null },
    isOfw: { type: Boolean, default: false },
    isRepatriated: { type: Boolean, default: false },
    repatriationIntent: { type: String, default: null },
    passportNo: { type: String, default: null },
    passportExpiryDate: { type: Date, default: null },
    // Current Status
    employmentStatus: {
      type: String,
      enum: EMPLOYMENT_STATUS_VALUES,
      default: null,
    },
    employmentType: {
      type: String,
      enum: EMPLOYMENT_TYPE_VALUES,
      default: null,
    },
    unemploymentReason: {
      type: String,
      enum: UNEMPLOYMENT_REASON_VALUES,
      default: null,
    },
    laidoffCountry: { type: String, default: null },

    // ===== NSRP Form 1 Rev 3 additions. Every field is optional; null / [] means "not answered". =====
    // Yes/No questions: null until answered (utils/nsrpRev3Guard.js writes true/false/null).
    activelyLookingForWork: { type: Boolean, default: null },
    lookingDuration: { type: String, default: null },
    willingToWorkImmediately: { type: Boolean, default: null },
    availableWhen: { type: String, default: null },
    currentlyInSchool: { type: Boolean, default: null },
    awardsHonors: { type: String, default: null },
    currentlyInTraining: { type: Boolean, default: null },
    // Language proficiency certification (IELTS, TOEFL, ...) and its validity date.
    languageCertifications: {
      tests: { type: [String], enum: LANGUAGE_TESTS, default: [] },
      othersLabel: { type: String, default: null },
      validityDate: { type: String, default: null },
    },
    dialects: { type: [String], enum: DIALECTS, default: [] },
    dialectOther: { type: String, default: null },
    // Self-assessed: none yet, or exactly five (the guard enforces it).
    twentyFirstCenturySkills: { type: [String], enum: TWENTY_FIRST_CENTURY_SKILLS, default: [] },
    technicalSkillsInformal: { type: [String], enum: TECHNICAL_SKILLS_INFORMAL, default: [] },
    technicalSkillsOther: { type: String, default: null },
    // Certification / authorization. Stamped by the server when the jobseeker
    // ticks the consent on the final step; never taken from the request body.
    nsrpConsentAt: { type: Date, default: null },
    nsrpConsentVersion: { type: String, default: null },
    // "For use of PESO only". Staff-written; the jobseeker save path ignores it.
    pesoAssessment: {
      eligibleFor: { type: [String], enum: PESO_PROGRAMS, default: [] },
      othersLabel: { type: String, default: null },
      assessedBy: { type: String, default: null },
      assessedAt: { type: Date, default: null },
    },

    // ===== NEW: Skills & Preferences for semantic matching =====
    skills: {
      type: [String],
      default: [],
    },
    // The same skills as shared catalog ids (utils/skillCatalog.js), one per entry of `skills`; custom entries are
    // "custom:<normalized label>". `skills` stays the display labels so every older reader keeps working.
    skillIds: {
      type: [String],
      default: undefined,
    },
    preferredIndustries: {
      type: [String],
      default: [],
      validate: {
        validator: function (v) {
          return v.length <= 10; // Prevent users from selecting unlimited industries
        },
        message: "You can select a maximum of 10 preferred industries.",
      },
    },
    // Validated dynamically against the admin-maintainable SystemOption
    // catalog (category "jobType") — item 11,
    // markdowns/MOCK_DEFENSE_REVISION_STATUS.md. Deliberately does not
    // accept "Remote" — see server/data/jobTypes.js: that's expressed via
    // preferredWorkNature instead.
    preferredJobTypes: {
      type: [String],
      default: [],
      validate: {
        validator: async function (values) {
          if (!Array.isArray(values) || values.length === 0) return true;
          const active = await getActiveValues("jobType");
          if (active.size === 0) return true; // see JobVacancy.jobType for why
          return values.every((v) => active.has(v));
        },
        message: "Contains an invalid or inactive job type.",
      },
    },
    preferredWorkNature: {
      type: [String],
      enum: ["Remote", "Onsite", "Hybrid"],
      default: [],
    },
    industrySelectionStep: {
      type: Boolean,
      default: false,
    },

    // ===== Job Preference (NSRP Form 1, Section II) =====
    preferredOccupations: {
      type: [String],
      default: [],
      validate: {
        validator: (v) => v.length <= 4,
        message: "You can list a maximum of 4 preferred occupations.",
      },
    },
    preferredWorkLocationLocal: {
      type: [String],
      default: [],
      validate: {
        validator: (v) => v.length <= 3,
        message: "You can list a maximum of 3 local work locations.",
      },
    },
    preferredWorkLocationOverseas: {
      type: [String],
      default: [],
      validate: {
        validator: (v) => v.length <= 3,
        message: "You can list a maximum of 3 overseas work locations.",
      },
    },
    // Rev 3 "Preferred occupation and industry": up to three rows. The save path derives
    // preferredOccupations from the occupations here, so matching reads the same data as before.
    jobPreferences: {
      type: [
        {
          occupation: { type: String, default: "" },
          industry: { type: String, default: "" },
          _id: false,
        },
      ],
      default: [],
      validate: {
        validator: (v) => v.length <= 3,
        message: "You can list a maximum of 3 job preferences.",
      },
    },
    expectedSalaryMin: { type: Number, default: null },
    expectedSalaryMax: { type: Number, default: null },

    // ===== Educational Background details (NSRP Form 1, Section IV) =====
    schoolAttended: { type: String, default: null },
    schoolAttendedOther: { type: String, default: null },
    course: { type: String, default: null },
    yearGraduated: { type: String, default: null },

    // ===== Language / Dialect Proficiency (NSRP Form 1, Section III) =====
    languageProficiency: {
      English: {
        read: { type: Boolean, default: false },
        write: { type: Boolean, default: false },
        speak: { type: Boolean, default: false },
        understand: { type: Boolean, default: false },
      },
      Filipino: {
        read: { type: Boolean, default: false },
        write: { type: Boolean, default: false },
        speak: { type: Boolean, default: false },
        understand: { type: Boolean, default: false },
      },
      Others: {
        read: { type: Boolean, default: false },
        write: { type: Boolean, default: false },
        speak: { type: Boolean, default: false },
        understand: { type: Boolean, default: false },
      },
    },
    languageOthersLabel: { type: String, default: null },
    // Added languages and dialects, one row each. `default: undefined` on purpose: an absent field means
    // "not migrated yet" (see utils/languageRows.js migrateLegacyLanguages). The Others row, languageOthersLabel
    // and dialects/dialectOther are kept in step on save for old readers and the NSRP export.
    otherLanguages: {
      type: [{
        name: { type: String, required: true, maxlength: 60 },
        read: { type: Boolean, default: false },
        write: { type: Boolean, default: false },
        speak: { type: Boolean, default: false },
        understand: { type: Boolean, default: false },
        _id: false,
      }],
      default: undefined,
    },

    // ===== Work History detail (NSRP Form 1, Section VII) — supplements `workExperience` bucket on User =====
    workHistory: {
      type: [
        {
          companyName: { type: String, default: "" },
          address: { type: String, default: "" },
          position: { type: String, default: "" },
          dateFrom: { type: String, default: "" },
          dateTo: { type: String, default: "" },
          // Employment type (Contractual / Part-time / Permanent / Probationary).
          status: { type: String, default: "" },
          // Revision item 10: industry (picked or typed), main duties and skills used.
          industry: { type: String, default: "", maxlength: 120 },
          responsibilities: { type: String, default: "", maxlength: 1000 },
          relevantSkills: { type: String, default: "", maxlength: 300 },
          _id: false,
        },
      ],
      default: [],
    },

    // ===== Technical/Vocational Training (NSRP Form 1, Section V) =====
    vocationalTrainings: {
      type: [
        {
          course: { type: String, default: "" },
          institution: { type: String, default: "" },
          institutionOther: { type: String, default: "" },
          durationFrom: { type: String, default: "" },
          durationTo: { type: String, default: "" },
          certificate: { type: String, default: "" },
          // Rev 3 "Completed" column; null when not answered.
          completed: { type: Boolean, default: null },
          _id: false,
        },
      ],
      default: [],
    },

    // ===== Eligibility / Professional License (NSRP Form 1, Section VI) =====
    eligibilities: {
      type: [
        {
          name: { type: String, default: "" },
          rating: { type: String, default: "" },
          examDate: { type: String, default: "" },
          // Rev 3 adds the license number and its expiry date to each eligibility row.
          licenseNumber: { type: String, default: "" },
          expiryDate: { type: String, default: "" },
          _id: false,
        },
      ],
      default: [],
    },
    professionalLicenses: {
      type: [
        {
          name: { type: String, default: "" },
          validUntil: { type: String, default: "" },
          _id: false,
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

jobseekerProfileSchema.index({ userId: 1 }, { unique: true });
// Performance index for querying by preferred industries
jobseekerProfileSchema.index({ preferredIndustries: 1 });

module.exports = mongoose.model("JobseekerProfile", jobseekerProfileSchema);
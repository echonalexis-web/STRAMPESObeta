const mongoose = require("mongoose");
const { getActiveValues } = require("../services/systemOptionService");
const governmentIdOcrSchema = require("./schemas/governmentIdOcr");
const { WORK_EXPERIENCE_VALUES } = require("../utils/enumValues");

const emptyToUndefined = (value) => {
  if (typeof value !== "string") return value;
  return value.trim() === "" ? undefined : value;
};

const userSchema = new mongoose.Schema(
  {
    // ===== Authentication =====
    name: { type: String, required: true },
    surname: { type: String, default: null },
    firstName: { type: String, default: null },
    middleName: { type: String, default: null },
    suffix: { type: String, default: null },
    // trim/lowercase are a data-layer backstop: application code (see
    // server/utils/normalizeEmail.js) is expected to normalize email before
    // it ever reaches here, but any write path that forgets still can't
    // persist a non-canonical value that would otherwise slip past the
    // (case-sensitive) unique index below.
    //
    // Email is optional ONLY for a jobseeker that signed up with a username
    // (USERNAME_SIGNUP_ENABLED). `email` always means a proven address: an
    // unverified one lives in `pendingEmail`. The setter turns an empty or
    // whitespace value into `undefined` so an empty string is never stored
    // (it would collide on the unique index). Uniqueness is the partial
    // index `email_unique_ci` at the bottom of this file; `unique: true` is
    // deliberately NOT set here, or autoIndex would recreate the full
    // `email_1` index that rejects two email-less accounts.
    email: {
      type: String,
      required: function () {
        // Update validators (findByIdAndUpdate + runValidators) call this with a
        // Query or no context, not a document: stay strict there, so an update
        // can never remove an email.
        if (!this || typeof this.get !== "function" || typeof this.isNew !== "boolean") return true;
        return !(this.role === "jobseeker" && this.username);
      },
      trim: true,
      lowercase: true,
      set: emptyToUndefined,
    },
    // Optional second sign-in identifier (see login() — resolved by email
    // when the identifier contains "@", by username otherwise). Format
    // rules (charset, reserved words, confusable normalization) are
    // enforced in utils/username.js at the point a user sets/changes one,
    // not here — this field only records the result. `null` (not required)
    // for every account that hasn't set one; the index below is sparse so
    // that's any number of accounts, not just one.
    //
    // NOTE (supersedes the sparse-index remark above): the default is now
    // `undefined` (field absent), not null, and the unique index below is
    // PARTIAL on `$type: "string"`. A sparse index skips only absent fields,
    // so an explicit null would be indexed and collide.
    username: {
      type: String,
      default: undefined,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 30,
      set: emptyToUndefined,
    },
    // 30-day change cooldown (see utils/username.js) is enforced against
    // this at the point of a change request.
    usernameChangedAt: { type: Date, default: null },
    // Not required for accounts created through Google sign-in (they have no
    // password until the user sets one via "Forgot password?").
    password: {
      type: String,
      required: function () {
        return !this.googleId;
      },
    },
    // Bumped on every password change/reset; embedded in each issued JWT so a
    // token signed before the bump fails verification afterward — the
    // mechanism that invalidates other active sessions when a password
    // changes. Mongoose applies this default even to documents that predate
    // the field, so no data migration is needed.
    tokenVersion: { type: Number, default: 0 },
    // Per-account login lockout (username sign-up feature; see
    // services/loginLockService.js). Absent on every legacy account.
    loginLock: {
      type: new mongoose.Schema(
        {
          failures: { type: Number, default: 0 },
          lastFailureAt: { type: Date },
          lockedUntil: { type: Date },
          level: { type: Number, default: 0 },
        },
        { _id: false }
      ),
      default: undefined,
    },
    // Hashes of coarse browser+OS labels this account has signed in from
    // (capped at 10, no IP) for the "new sign-in" in-app alert. select:false.
    knownDevices: { type: [String], default: undefined, select: false },
    // Pending six-digit email code (see controllers/emailCodeController.js).
    // `hash` is an HMAC with a server pepper, never the code itself.
    // select:false so it is never returned by ordinary reads.
    emailCode: {
      type: new mongoose.Schema(
        {
          hash: { type: String },
          target: { type: String },
          expiresAt: { type: Date },
          attempts: { type: Number, default: 0 },
          lastSentAt: { type: Date },
          windowStart: { type: Date },
          sendCount: { type: Number, default: 0 },
        },
        { _id: false }
      ),
      default: undefined,
      select: false,
    },
    // ===== Google sign-in =====
    // Google's stable account id (the ID token `sub`). Uniqueness is enforced
    // in the controller (find-by-googleId) rather than a partial index, to keep
    // the existing Atlas indexes untouched.
    googleId: { type: String, default: null },
    authProvider: { type: String, enum: ["local", "google"], default: "local" },
    // "admin"     – LMDPESO / PESO office staff (day-to-day operations)
    // "superadmin" – the maintainer. Superset of admin, and the ONLY role that
    //               can create, disable, or reset admin accounts. Never created
    //               through the app — only by scripts/seedSuperadmin.js.
    role: {
      type: String,
      enum: ["jobseeker", "employer", "admin", "superadmin"],
      default: "jobseeker",
    },
    phone: { type: String, default: null },

    // ===== Staff account provisioning (superadmin-managed admin accounts) =====
    // Set when a superadmin provisions an admin with a temporary password; the
    // account is forced through the change-password screen on first sign-in.
    mustChangePassword: { type: Boolean, default: false },
    // The superadmin who provisioned this admin account (audit trail / "whose
    // account is this" six months later).
    createdBySuperadmin: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Free-text note the superadmin records per admin: real name + PESO position.
    staffNote: { type: String, default: null },
    // One-time activation invite for a provisioned staff account. Only the
    // SHA-256 hash of the link token is stored (select:false, so no ordinary read
    // returns it); the token itself exists only inside the emailed link.
    // Absent on every account that was not provisioned this way.
    staffInvite: {
      tokenHash: { type: String, select: false },
      status: { type: String, enum: ["pending", "activated"] },
      expiresAt: { type: Date },
      sentAt: { type: Date },
      lastSentAt: { type: Date },
      resendCount: { type: Number, default: undefined },
      activatedAt: { type: Date },
      // The outbox row of the latest invite email, and whether even queuing it failed.
      outboxId: { type: mongoose.Schema.Types.ObjectId, ref: "EmailOutbox" },
      queueFailed: { type: Boolean, default: undefined },
    },
    // Updated on every successful login so the superadmin console can show which
    // admin accounts are dormant.
    lastLoginAt: { type: Date, default: null },
    // Last moment this user was really active in the app (see
    // services/activeStatusService.js). Written on state changes and at most
    // about once a minute, never on every heartbeat. null = never active.
    lastActiveAt: { type: Date, default: null },

    // ===== Common profile fields =====
    about: { type: String, default: "" },
    address: { type: String, default: null },
    profileImage: { type: String, default: null },

    // Profile banner (COVER_PHOTO_PLAN.md). Absent on every existing account,
    // which then renders the built-in default. Jobseekers can only hold
    // kind "template"; verified employers may also hold an uploaded image.
    cover: {
      kind: { type: String, enum: ["template", "image"], default: undefined },
      templateId: { type: mongoose.Schema.Types.ObjectId, ref: "BannerTemplate", default: undefined },
      image: {
        url: String,
        thumbUrl: String,
        storedValue: String,
        thumbStoredValue: String,
        width: Number,
        height: Number,
        bytes: Number,
        cropData: { x: Number, y: Number, zoom: Number, rotation: Number, aspect: Number },
        placeholderColor: String,
        uploadedAt: Date,
        // No default: a default here would add cover.image to every account.
        status: { type: String, enum: ["published", "removed_by_staff"] },
        removedAt: Date,
        removedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        removedReason: String,
      },
      updatedAt: Date,
    },
    // Moderation removals of an uploaded cover; the second one ends the upload
    // right until an admin restores it with a reason.
    // The preset avatar a jobseeker picked (AvatarPreset id). Absent on every account
    // until one is chosen; the uploaded photo (profileImage) is left as it is.
    avatar: {
      presetId: { type: mongoose.Schema.Types.ObjectId, ref: "AvatarPreset", default: undefined },
      updatedAt: Date,
    },
    coverRemovalCount: { type: Number, default: 0 },
    coverUploadRevoked: { type: Boolean, default: false },

    // ===== Jobseeker-specific fields =====
    // Calendar date stored as UTC midnight; age is computed on the server
    // (utils/age.js, Asia/Manila). Once dobLockedAt is set the owner can no
    // longer change it; only an admin with documentary proof (audit-logged).
    dateOfBirth: { type: Date, default: null },
    dobLockedAt: { type: Date, default: null },
    dobSource: {
      type: String,
      enum: ["registration", "google_pending", "onboarding", "legacy_prompt", "admin", null],
      default: null,
    },
    // Set for legacy accounts found to be under the minimum age. Account is
    // restricted pending admin review; nothing is deleted automatically.
    ageReviewRequired: { type: Boolean, default: false },
    gender: {
      type: String,
      enum: ["Male", "Female", "Prefer not to say"],
      default: null,
    },
    desiredJobTitle: { type: String, default: null },
    skills: { type: [String], default: [] },
    
    // ===== NEW: Industry Preferences (Mirrored from JobseekerProfile for quick access) =====
    preferredIndustries: { type: [String], default: [] },
    industryPreferenceLevel: {
      type: String,
      enum: ["strict", "flexible"],
      default: "flexible",
    },

    workExperience: {
      type: String,
      enum: WORK_EXPERIENCE_VALUES,
      default: null,
    },
    educationalAttainment: {
      type: String,
      enum: [
        // Rev 3 levels (NSRP Form 1 Rev 3 "Highest educational level"); the older values stay valid.
        "No formal education",
        "Elementary Level",
        "Elementary Graduate",
        "High School Level",
        "High School Graduate",
        "Senior High School Graduate",
        "Vocational / TESDA",
        "College Level",
        "College Undergraduate",
        "College Graduate",
        "Post Graduate",
        "Master's Degree",
        "Doctorate",
      ],
      default: null,
    },
    availabilityStatus: {
      type: String,
      enum: ["Actively Looking", "Open to Offers", "Currently Employed"],
      default: null,
    },

    // ===== Employer-specific fields =====
    companyName: { type: String, default: "" },
    industry: { type: String, default: "" },
    // Headcount band. Uses the same NSRP / DOLE MSME classification as
    // EmployerProfile.totalWorkforceSize so the two attributes stay in sync.
    companySize: {
      type: String,
      enum: ["", "micro", "small", "medium", "large"],
      default: "",
    },
    website: { type: String, default: "" },
    companyDescription: { type: String, default: "" },
    businessAddress: { type: String, default: "" },

    // ===== Verification & status =====
    // under_review: an admin has started actively reviewing (distinct from
    // "pending" = submitted, not yet looked at). resubmission_required: a
    // fixable issue was found — distinct from "rejected" for audit-trail
    // clarity on a government system; both still allow the employer to
    // resubmit (see verificationController.js's resubmission gate).
    verificationStatus: {
      type: String,
      enum: ["unverified", "pending", "under_review", "verified", "resubmission_required", "rejected"],
      default: "unverified",
    },
    businessPermitUrl: { type: String, default: null },
    registrationDocUrl: { type: String, default: null },
    // Review trail for the employer document verification flow.
    verificationNote: { type: String, default: null },
    verificationSubmittedAt: { type: Date, default: null },
    verificationReviewedAt: { type: Date, default: null },
    verificationReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resumeFile: { type: String, default: null },
    validIdFile: { type: String, default: null },
    // Metadata describing validIdFile above — which government ID the
    // applicant submitted and its number. submittedAt is set server-side
    // whenever a new validIdFile is uploaded, never from client input; the
    // review status lives in governmentIdVerificationStatus below.
    // Validated dynamically against the admin-maintainable SystemOption
    // catalog (category "governmentIdType") rather than a static enum —
    // item 11, markdowns/MOCK_DEFENSE_REVISION_STATUS.md.
    governmentIdType: {
      type: String,
      default: null,
      validate: {
        validator: async function (value) {
          if (!value) return true;
          const active = await getActiveValues("governmentIdType");
          if (active.size === 0) return true; // see JobVacancy.jobType for why
          return active.has(value);
        },
        message: (props) => `"${props.value}" is not a valid or active government ID type.`,
      },
    },
    governmentIdNumber: { type: String, default: null },
    // Free text shown only when governmentIdType is the catalog's "Other"
    // entry — items 14/15's "Other, please specify" fallback.
    governmentIdTypeOther: { type: String, default: null },
    governmentIdSubmittedAt: { type: Date, default: null },
    // ----- Government ID verification (controllers/governmentIdController.js) -----
    // validIdFile above is the FRONT of the ID; the back is optional (none for a passport).
    governmentIdBackFile: { type: String, default: null },
    // Last 4 characters only, for display ("•••• 6789").
    governmentIdNumberMasked: { type: String, default: null },
    // Keyed HMAC of the normalized number (services/idVerification/numberHash.js). Deterministic
    // on purpose so the same number on two accounts can be found; never reversible.
    governmentIdNumberHash: { type: String, default: null, select: false },
    // SHA-256 of each uploaded file as received, to spot the same image on another account.
    governmentIdFileHashes: { type: [String], default: undefined, select: false },
    // Review status. Automated checks only ever set "pending_review"; only an admin sets
    // "verified" or "rejected". Accounts that uploaded an ID before this field existed keep
    // "not_submitted" — clients read that as "pending_review" while a file exists.
    governmentIdVerificationStatus: {
      type: String,
      enum: ["not_submitted", "pending_review", "verified", "rejected"],
      default: "not_submitted",
    },
    governmentIdRejectionReason: { type: String, default: null },
    // Result of services/idVerification: flags for the reviewing officer and a 0-100 score.
    governmentIdAutoCheck: {
      flags: { type: [String], default: undefined },
      score: { type: Number, default: null },
      checkedAt: { type: Date, default: null },
    },
    governmentIdReviewedAt: { type: Date, default: null },
    governmentIdReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Plan §2: OCR suggestions never replace the user's authoritative fields.
    governmentIdOcr: { type: governmentIdOcrSchema, default: () => ({ status: "none" }) },
    // Per-account compute budget, shared across upload aliases/instances (§2.6).
    idUploadWindowStartedAt: { type: Date, default: null, select: false },
    idUploadCount: { type: Number, default: 0, select: false },
    isActive: { type: Boolean, default: true },

    // ===== Moderation / suspension =====
    // `isActive` stays the runtime gate every existing check relies on.
    // `accountStatus` records *why* an account is inactive so the login wall
    // and the appeal flow can tell a temporary suspension from a permanent ban.
    // "deactivated" is a distinct, non-moderation reason: the user turned
    // their own account off from Settings → Danger Zone. It must never be
    // treated as "suspended" (no appeal path applies) — login() reactivates
    // it automatically once the owner's credentials check out again.
    accountStatus: {
      type: String,
      // "pending_activation": a staff account a superadmin has provisioned that
      // its owner has not activated yet (see services/staffInviteService.js).
      // Always stored with isActive:false so every existing gate fails closed.
      enum: ["active", "suspended", "banned", "deactivated", "pending_activation"],
      default: "active",
    },
    suspensionReason: { type: String, default: null },
    suspendedAt: { type: Date, default: null },
    suspendedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Set when the user deactivates their own account (see authController.deactivateAccount).
    deactivatedAt: { type: Date, default: null },

    // ===== Soft delete (superadmin, see services/userDeletionService.js) =====
    // A deleted account ALSO keeps isActive:false (so every existing gate still
    // blocks it) and leaves accountStatus alone, so a restore returns it to the
    // deactivated state it was in. `deletedAt` is the one marker that tells a
    // deleted account apart from a suspended or self-deactivated one.
    // `purgeAfter` is fixed at delete time from the grace period then in effect,
    // so changing the setting later never moves accounts already scheduled.
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    deleteReason: { type: String, default: null },
    deleteNote: { type: String, default: null },
    purgeAfter: { type: Date, default: null },
    // Internal note about the account, written by a superadmin (see
    // updateUserAdminNotes). select:false so no ordinary read of a user ever
    // returns it; only the insights endpoint asks for it by name.
    adminNotes: { type: String, default: "", maxlength: 2000, select: false },
    adminNotesUpdatedAt: { type: Date, default: null, select: false },
    adminNotesUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, select: false },
    // Set by the purge job once personal data is gone; the document stays as an
    // anonymized stub so applications, reports and counts keep their meaning.
    purgedAt: { type: Date, default: null },

    // ===== Settings: notification preferences =====
    // Every field defaults to true (opted in), matching the front-end draft
    // defaults that existed before this was wired to the server. A missing
    // sub-field on a legacy document reads back as `true` via this default,
    // so gating logic can safely treat "not explicitly false" as opted in.
    notificationPreferences: {
      notifyMessages: { type: Boolean, default: true },
      notifyJobMatch: { type: Boolean, default: true },
      notifyApplicationUpdate: { type: Boolean, default: true },
      notifyNewApplicant: { type: Boolean, default: true },
      notifyJobExpiring: { type: Boolean, default: true },
      notifyVerificationRequest: { type: Boolean, default: true },
      notifyUserReport: { type: Boolean, default: true },
      notifySpesSubmission: { type: Boolean, default: true },
      notifyAccountRecovery: { type: Boolean, default: true },
    },

    // ===== Settings: email notification preferences =====
    // A second, independent channel alongside notificationPreferences above
    // (same keys, same "missing/undefined reads as opted in" semantics, so a
    // legacy document with none of this yet still gets email unless the
    // owner explicitly turns a category off). notificationService checks
    // notificationPreferences FIRST — email for an event the user has
    // already turned off in-app is never sent, regardless of these — then
    // these, before queuing an email. `emailAll` is a single master
    // off-switch so "stop emailing me entirely" doesn't require toggling
    // every category.
    emailNotificationPreferences: {
      emailAll: { type: Boolean, default: true },
      notifyMessages: { type: Boolean, default: true },
      notifyJobMatch: { type: Boolean, default: true },
      notifyApplicationUpdate: { type: Boolean, default: true },
      notifyNewApplicant: { type: Boolean, default: true },
      notifyJobExpiring: { type: Boolean, default: true },
      notifyVerificationRequest: { type: Boolean, default: true },
      notifyUserReport: { type: Boolean, default: true },
      notifySpesSubmission: { type: Boolean, default: true },
      notifyAccountRecovery: { type: Boolean, default: true },
      // These 5 back notification `type`s that have no dedicated caller
      // preferenceKey — see TYPE_TO_EMAIL_CATEGORY in notificationService.js,
      // which must stay in sync with these field names.
      notifySystem: { type: Boolean, default: true },
      notifyAdminAction: { type: Boolean, default: true },
      notifyNews: { type: Boolean, default: true },
      notifyFollow: { type: Boolean, default: true },
      notifyLikes: { type: Boolean, default: true },
    },

    // ===== Settings: privacy =====
    privacy: {
      profileVisibility: {
        type: String,
        enum: ["public", "employers", "hidden"],
        default: "public",
      },
      allowMessagesFrom: {
        type: String,
        enum: ["anyone", "employers"],
        default: "anyone",
      },
      // "Show my active status" (Settings > Privacy). Missing = on, so existing
      // users need no migration. When off, others can't see this user's
      // status and this user can't see anyone else's (reciprocal).
      showActiveStatus: { type: Boolean, default: true },
    },

    // ===== Password reset =====
    // A SHA-256 hash of the token that was put in the reset link (never the raw
    // token), so a database leak can't be used to reset accounts.
    passwordResetToken: { type: String, default: null },
    // Plan §5: single-use staff capability, bound to the revoked session version.
    staffRecoveryToken: { type: String, default: null, select: false },
    staffRecoveryExpires: { type: Date, default: null, select: false },
    staffRecoveryRequest: { type: mongoose.Schema.Types.ObjectId, ref: "AccountRecoveryRequest", default: null, select: false },
    staffRecoveryVersion: { type: Number, default: null, select: false },
    // Prevent same-email Google auto-linking from undoing a staff unlink (§5.4).
    googleSignInDisabled: { type: Boolean, default: false },
    // Old credentials cannot reopen an account before approved recovery finishes.
    staffRecoveryPending: { type: Boolean, default: false },
    passwordResetExpires: { type: Date, default: null },

    // ===== Email verification (registration) =====
    // True once ownership of `email` has been proven — either by opening the
    // link sent at registration, or via Google sign-in (Google already
    // verified it; see authController.googleAuth). Deliberately has NO
    // schema-level default: authController explicitly sets this at every
    // account-creation site, so an existing document from before this field
    // existed reads back as `undefined`, not `false`. If it defaulted to
    // `false`, Mongoose would apply that default in memory to every legacy
    // document the moment it's loaded — which would lock every pre-existing
    // user out of login() the instant this shipped. login() below only
    // blocks on a literal `false`, so `undefined` (legacy accounts) and
    // `true` both pass.
    isEmailVerified: { type: Boolean },
    emailVerifiedAt: { type: Date, default: null },
    emailVerificationToken: { type: String, default: null },
    emailVerificationExpires: { type: Date, default: null },

    // ===== Email change (verification) =====
    // The requested new address, held here until the user opens the
    // confirmation link sent to it. `email` is only overwritten on confirm.
    pendingEmail: { type: String, default: null },
    emailChangeToken: { type: String, default: null },
    emailChangeExpires: { type: Date, default: null },

    // ===== Account recovery: recovery email =====
    // A second address that can receive a password-reset link when the
    // primary inbox (`email`) is itself unreachable — the scenario this
    // exists for is a Google-only account locked out of Google's own 2FA,
    // whose `email` effectively IS that Google account. Unlike pendingEmail
    // above, this is set directly (not held pending under a separate field)
    // since it never affects sign-in on its own — see
    // authController.requestRecoveryEmail. Only ever used by forgotPassword
    // once `recoveryEmailVerifiedAt` is set; an unconfirmed address is never
    // used for actual recovery.
    recoveryEmail: { type: String, default: null, lowercase: true, trim: true },
    recoveryEmailVerifiedAt: { type: Date, default: null },
    recoveryEmailToken: { type: String, default: null },
    recoveryEmailExpires: { type: Date, default: null },

    // ===== Account recovery: backup codes =====
    // One-time-use codes, bcrypt-hashed like a password (never stored or
    // logged in plaintext — the raw values exist only in the single
    // generate-response the owner is shown). Redeeming one (see
    // authController.redeemBackupCode) is the one recovery path that needs
    // neither the primary inbox nor a Google session to work at all.
    // Regenerating replaces the whole array, invalidating every old code.
    backupCodes: [
      {
        hash: { type: String, required: true },
        usedAt: { type: Date, default: null },
      },
    ],
    backupCodesGeneratedAt: { type: Date, default: null },

    // ===== Terms & community-guidelines acceptance =====
    acceptedTermsAt: { type: Date, default: null },
    termsVersion: { type: String, default: null },

    hasCompletedOnboarding: { type: Boolean, default: false },
    onboardingComplete: { type: Boolean, default: false },

    createdAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
  }
);

// Legacy headcount ranges ("11-50") were stored by an older build before the
// companySize enum moved to the NSRP / DOLE MSME bands. Normalise them before
// validation so an old value on an existing document — or from a stale client —
// can never block a save.
const LEGACY_COMPANY_SIZE = {
  "1-9": "micro",
  "1-10": "micro",
  "10-99": "small",
  "11-50": "small",
  "51-200": "medium",
  "100-199": "medium",
  "200+": "large",
  "201-500": "large",
  "500+": "large",
};

const VALID_COMPANY_SIZES = ["micro", "small", "medium", "large"];

userSchema.statics.normalizeCompanySize = function normalizeCompanySize(value) {
  const cleaned = String(value ?? "").trim();
  if (!cleaned) return "";

  if (VALID_COMPANY_SIZES.includes(cleaned)) return cleaned;

  const mapped = LEGACY_COMPANY_SIZE[cleaned];
  if (mapped) return mapped;

  const lower = Number((cleaned.match(/\d+/) || [])[0]);
  if (!Number.isFinite(lower)) return "";
  if (lower < 10) return "micro";
  if (lower < 100) return "small";
  if (lower < 200) return "medium";
  return "large";
};

userSchema.pre("validate", function normaliseCompanySize(next) {
  this.companySize = this.constructor.normalizeCompanySize(this.companySize);
  next();
});

// Disconnect open sockets whenever a session is revoked (tokenVersion bump,
// isActive:false, soft delete). See services/socketRevocation.js.
require("../services/socketRevocation").attachSocketRevocation(userSchema);

// Case-insensitive uniqueness. strength: 2 compares case-insensitively while
// still treating accented letters as distinct. Both indexes are PARTIAL on
// `$type: "string"`: a document with no email (or no username) is simply not
// in the index, so any number of email-less or username-less accounts can
// coexist while real values stay unique. These replace `email_1`, the old
// full `email_unique_ci` and the sparse `username_unique_ci`; the swap on an
// existing database is done by scripts/swapUserEmailUsernameIndexes.js.
// Usage counts for banner templates.
userSchema.index({ "cover.templateId": 1 }, { sparse: true });
// Employer account gate for public job queries (utils/jobVisibility.js): finds locked employers.
userSchema.index({ role: 1, isActive: 1, accountStatus: 1 });
// Directory filter and the purge job's "due" lookup.
userSchema.index({ deletedAt: 1, purgeAfter: 1 });
// Government ID duplicate checks (services/idVerification) and the admin ID review queue.
userSchema.index({ governmentIdNumberHash: 1 }, { partialFilterExpression: { governmentIdNumberHash: { $type: "string" } } });
userSchema.index({ governmentIdFileHashes: 1 }, { partialFilterExpression: { governmentIdFileHashes: { $type: "array" } } });
userSchema.index({ governmentIdVerificationStatus: 1, governmentIdSubmittedAt: 1 });
// Activation lookup by token hash; partial so accounts without an invite cost nothing.
userSchema.index(
  { "staffInvite.tokenHash": 1 },
  { partialFilterExpression: { "staffInvite.tokenHash": { $type: "string" } }, name: "staff_invite_token_hash" }
);

userSchema.index(
  { email: 1 },
  {
    unique: true,
    collation: { locale: "en", strength: 2 },
    partialFilterExpression: { email: { $type: "string" } },
    name: "email_unique_ci",
  }
);

userSchema.index(
  { username: 1 },
  {
    unique: true,
    collation: { locale: "en", strength: 2 },
    partialFilterExpression: { username: { $type: "string" } },
    name: "username_unique_ci",
  }
);

module.exports = mongoose.model("User", userSchema);

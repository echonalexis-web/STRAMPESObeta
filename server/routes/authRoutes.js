const router = require("express").Router();
const {
    documentsUpload,
    avatarUpload,
    validateFile,
    persistFields,
    persistUploads,
    cleanupUploadedFiles,
} = require("../middleware/upload");
const {
    register,
    login,
    forgotPassword,
    resetPassword,
    requestEmailChange,
    confirmEmailChange,
    googleAuth,
    googleComplete,
    resendEmailVerification,
    confirmEmailVerification,
    getMe,
    getProfile,
    updateProfile,
    updateAvatar,
    registerEmployer,
    acceptTerms,
    changePassword,
    setPassword,
    verifyAddPassword,
    checkUsernameAvailable,
    setUsername,
    requestRecoveryEmail,
    confirmRecoveryEmail,
    generateBackupCodes,
    redeemBackupCode,
    recoverSetPassword,
    getSettings,
    updateSettings,
    deactivateAccount
} = require("../controllers/authController");
const { verifyToken: protect, verifyRecoveryToken, isAdmin, isJobseeker } = require("../middleware/auth");
const { exportOwnForm1, exportOwnForm2 } = require("../controllers/nsrpFormController");
const { setTemplateCover } = require("../controllers/coverController");
const { chooseOwnPreset } = require("../controllers/avatarPresetController");
const {
  sanitizeRequestBody,
  sanitizeQueryParams,
  validateUserRegistration,
  validateUserLogin,
  validateRequest
} = require("../middleware/validation");
const { detectMaliciousPayload, sensitiveOperationLimiter } = require("../middleware/security");
const { rejectUsernameSignupWhenDisabled, requireUsernameSignupEnabled, flagSwitch } = require("../middleware/signupFlag");
const { uploadBudget, uploadBudgetForFiles, backupCodesBudget } = require("../middleware/budgets");
const { dbLimiter, positiveIntEnv } = require("../middleware/dbLimiter");
const { signupGuard } = require("../middleware/signupGuard");
const { issueToken: issueSignupToken } = require("../utils/signupToken");
const { forgotUsername } = require("../controllers/forgotUsernameController");
const { checkActivationToken, activateAccount } = require("../controllers/staffActivationController");
const { hashToken: hashInviteToken } = require("../services/staffInviteService");
const { requestAddEmail, verifyAddEmail } = require("../controllers/emailCodeController");
const idUploadLimit = require("../middleware/idUploadLimit");
const { confirmIdOcr, getIdFormats } = require("../controllers/idOcrController");

// Field -> storage category for the profile update endpoints
const PROFILE_DOC_FIELDS = [
  { name: "resumeFile", maxCount: 1 },
  { name: "validIdFile", maxCount: 1 },
  { name: "businessPermit", maxCount: 1 },
  { name: "registrationDoc", maxCount: 1 },
];
const PROFILE_DOC_CATEGORIES = {
  resumeFile: "resume",
  validIdFile: "validId",
  businessPermit: "permit",
  registrationDoc: "registration",
};

const ME_DOC_FIELDS = [
  { name: "resume", maxCount: 1 },
  { name: "supportingDocument", maxCount: 1 },
];
const ME_DOC_CATEGORIES = {
  resume: "resume",
  supportingDocument: "validId",
};

// Public routes
router.post(
  "/register",
  rejectUsernameSignupWhenDisabled,
  signupGuard,
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateUserRegistration,
  validateRequest,
  register
);

router.post(
  "/login",
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateUserLogin,
  validateRequest,
  login
);

router.post(
  "/forgot-password",
  sanitizeRequestBody,
  detectMaliciousPayload,
  forgotPassword
);

router.post(
  "/reset-password",
  sanitizeRequestBody,
  detectMaliciousPayload,
  resetPassword
);

// Staff account activation (link from the invite email — no session needed).
// Limited per IP (database-backed, generous for shared PESO networks) and per
// token, so one link cannot be hammered from many addresses. Limits are read
// when the router loads.
const activationIpLimiter = dbLimiter({
  name: "staff-activate-ip",
  windowMs: 60 * 60 * 1000,
  max: 60,
  envName: "STAFF_ACTIVATE_LIMIT_PER_HOUR_IP",
});
const activationTokenLimiter = () =>
  sensitiveOperationLimiter(positiveIntEnv("STAFF_ACTIVATE_LIMIT_PER_HOUR_TOKEN", 10), 60 * 60 * 1000, {
    keyFn: (req) => `activate|${hashInviteToken(req.body && req.body.token)}`,
  });
router.post(
  "/activate-account/check",
  activationIpLimiter,
  activationTokenLimiter(),
  sanitizeRequestBody,
  detectMaliciousPayload,
  checkActivationToken
);
router.post(
  "/activate-account",
  activationIpLimiter,
  activationTokenLimiter(),
  sanitizeRequestBody,
  detectMaliciousPayload,
  activateAccount
);

// Google Identity Services — verify an ID token, then find-or-create + issue JWT
router.post(
  "/google",
  sanitizeRequestBody,
  detectMaliciousPayload,
  googleAuth
);

// Google sign-in step 2 for first-time jobseekers: pendingToken + date of birth
router.post(
  "/google/complete",
  sanitizeRequestBody,
  detectMaliciousPayload,
  googleComplete
);

// Confirm an email change (token from the link — no session needed)
router.post(
  "/email-change/confirm",
  sanitizeRequestBody,
  detectMaliciousPayload,
  confirmEmailChange
);

// Confirm a recovery email (token from the link — no session needed)
router.post(
  "/recovery-email/confirm",
  sanitizeRequestBody,
  detectMaliciousPayload,
  confirmRecoveryEmail
);

// Redeem a backup code — the account-recovery path of last resort for
// someone with neither their password nor a live Google session. Public by
// necessity; rate-limited hard and never reveals anything beyond "accepted"
// or a single generic failure — see authController.redeemBackupCode.
router.post(
  "/recover/backup-code",
  // Strict per identifier+IP, plus a generous IP-only cap so one shared network
  // (a PESO event, a school) is not locked out by a few people, and rotating
  // identifiers does not make it unlimited.
  sensitiveOperationLimiter(5, 60 * 60 * 1000, {
    keyFn: (req) => req.ip + "|" + String((req.body && (req.body.identifier || req.body.email)) || "").trim().toLowerCase(),
  }),
  sensitiveOperationLimiter(60, 60 * 60 * 1000),
  sanitizeRequestBody,
  detectMaliciousPayload,
  redeemBackupCode
);

// Finish recovery: set a new password. Behind verifyRecoveryToken (the
// short-lived token redeemBackupCode issues), NOT the normal session
// middleware — a stolen/leaked recovery token can only ever do this one
// thing, never anything else the API offers.
router.post(
  "/recover/set-password",
  verifyRecoveryToken,
  sensitiveOperationLimiter(10, 60 * 60 * 1000),
  sanitizeRequestBody,
  detectMaliciousPayload,
  recoverSetPassword
);

// Registration email verification — both public, no session needed.
router.post(
  "/verify-email/resend",
  sanitizeRequestBody,
  detectMaliciousPayload,
  resendEmailVerification
);

router.post(
  "/verify-email/confirm",
  sanitizeRequestBody,
  detectMaliciousPayload,
  confirmEmailVerification
);

router.post(
  "/register/employer",
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateUserRegistration,
  validateRequest,
  registerEmployer
);

// Live "is this username available?" check — public (reached from the
// registration screen pre-auth, and from Settings) and tightly rate-limited:
// a live checker necessarily leaks a little about which usernames exist, a
// trade-off accepted deliberately — see authController.checkUsernameAvailable.
router.get(
  "/username-available",
  sensitiveOperationLimiter(positiveIntEnv("USERNAME_CHECK_LIMIT_PER_MIN", 60), 60 * 1000),
  // Hourly per-IP cap on top of the per-minute one: limits walking the name space.
  dbLimiter({ name: "username-available-ip", windowMs: 60 * 60 * 1000, max: 400, envName: "USERNAME_CHECK_LIMIT_PER_HOUR_IP" }),
  sanitizeQueryParams,
  checkUsernameAvailable
);

// Signed form token for username sign-up (honeypot + minimum submit time).
router.get(
  "/signup-token",
  requireUsernameSignupEnabled,
  dbLimiter({ name: "signup-token-ip", windowMs: 60 * 60 * 1000, max: 300, envName: "SIGNUP_TOKEN_LIMIT_PER_HOUR_IP" }),
  (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ formToken: issueSignupToken() });
  }
);

// Forgot username: neutral answer, mailed only to a verified email.
router.post(
  "/forgot-username",
  requireUsernameSignupEnabled,
  dbLimiter({ name: "forgot-username-ip", windowMs: 60 * 60 * 1000, max: 30, envName: "FORGOT_USERNAME_LIMIT_PER_HOUR_IP" }),
  sanitizeRequestBody,
  detectMaliciousPayload,
  forgotUsername
);

// Add a verified email to a username-only account (six-digit code). Every
// route here is a 404 while USERNAME_SIGNUP_ENABLED is off. The IP limits are
// database-backed and generous (shared PESO and school networks); the strict
// limits are per account, in the controller.
router.post(
  "/email/add/request",
  requireUsernameSignupEnabled,
  protect,
  isJobseeker,
  dbLimiter({
    name: "email-add-request-ip",
    windowMs: 60 * 60 * 1000,
    max: 60,
    envName: "EMAIL_CODE_REQUEST_LIMIT_PER_HOUR_IP",
  }),
  sanitizeRequestBody,
  detectMaliciousPayload,
  requestAddEmail
);
router.post(
  "/email/add/verify",
  requireUsernameSignupEnabled,
  protect,
  isJobseeker,
  dbLimiter({
    name: "email-add-verify-ip",
    windowMs: 60 * 60 * 1000,
    max: 120,
    envName: "EMAIL_CODE_VERIFY_LIMIT_PER_HOUR_IP",
  }),
  sanitizeRequestBody,
  detectMaliciousPayload,
  verifyAddEmail
);

// Protected routes
router.get("/me", protect, getMe);
router.get("/profile", protect, getProfile);
router.get("/id-formats", protect, getIdFormats);
router.post("/id-ocr/confirm", protect, sanitizeRequestBody, confirmIdOcr);
router.get("/nsrp-form-1/export", protect, exportOwnForm1);
router.get("/nsrp-form-2/export", protect, exportOwnForm2);
router.post("/accept-terms", protect, sanitizeRequestBody, acceptTerms);
router.post(
  "/change-password",
  protect,
  sanitizeRequestBody,
  detectMaliciousPayload,
  changePassword
);

// Add a password to a Google-only account — requires a fresh Google
// credential (verified server-side against the account's linked googleId),
// not just the current session. See authController.setPassword.
// Step 1 of the Settings "Add a password" dialog: a fresh Google credential
// for the linked account is exchanged for a 5-minute, single-purpose
// verificationToken that /set-password then requires.
router.post(
  "/set-password/verify",
  protect,
  sensitiveOperationLimiter(10, 60 * 60 * 1000),
  sanitizeRequestBody,
  detectMaliciousPayload,
  verifyAddPassword
);

router.post(
  "/set-password",
  protect,
  sensitiveOperationLimiter(5, 60 * 60 * 1000),
  sanitizeRequestBody,
  detectMaliciousPayload,
  setPassword
);

// Set/change the signed-in user's username — format + availability +
// 30-day change cooldown enforced in authController.setUsername.
router.post(
  "/username",
  protect,
  sensitiveOperationLimiter(10, 60 * 60 * 1000),
  sanitizeRequestBody,
  detectMaliciousPayload,
  setUsername
);

// Start an email change — requires the current session + password re-auth
router.post(
  "/email-change/request",
  protect,
  sanitizeRequestBody,
  detectMaliciousPayload,
  requestEmailChange
);

// Set/change the recovery email — requires the current session + password
// re-auth, same reasoning as email-change/request above.
router.post(
  "/recovery-email/request",
  protect,
  sensitiveOperationLimiter(5, 60 * 60 * 1000),
  sanitizeRequestBody,
  detectMaliciousPayload,
  requestRecoveryEmail
);

// Generate (or regenerate) backup codes — Settings → Security.
router.post(
  "/backup-codes/generate",
  protect,
  // Per ACCOUNT (3 per hour) while the username sign-up feature is on, so a job-fair
  // network is not blocked; unchanged per-IP limiter otherwise.
  flagSwitch(backupCodesBudget, sensitiveOperationLimiter(3, 60 * 60 * 1000)),
  sanitizeRequestBody,
  detectMaliciousPayload,
  generateBackupCodes
);

router.put(
  "/profile",
  protect,
  documentsUpload.fields(PROFILE_DOC_FIELDS),
  idUploadLimit,
  cleanupUploadedFiles,
  uploadBudgetForFiles,
  persistFields(PROFILE_DOC_CATEGORIES),
  sanitizeRequestBody,
  detectMaliciousPayload,
  updateProfile
);

router.patch(
  "/me",
  protect,
  documentsUpload.fields(ME_DOC_FIELDS),
  idUploadLimit,
  cleanupUploadedFiles,
  uploadBudgetForFiles,
  persistFields(ME_DOC_CATEGORIES),
  sanitizeRequestBody,
  detectMaliciousPayload,
  updateProfile
);

// Profile picture — image-only, available to every authenticated role.
router.patch(
  "/profile/avatar",
  protect,
  uploadBudget,
  avatarUpload.single("profileImage"),
  validateFile,
  cleanupUploadedFiles,
  persistUploads("avatar"),
  updateAvatar
);

// Profile banner: pick a preset template (or reset). Template id only; the body is
// refused if it carries anything else. Employer image uploads have their own route.
router.put("/profile/cover", protect, setTemplateCover);

// Profile avatar: pick a preset avatar (or clear the choice). Preset id only.
router.put("/profile/avatar/preset", protect, chooseOwnPreset);

// Settings → Notifications + Privacy
router.get("/settings", protect, getSettings);
router.put("/settings", protect, sanitizeRequestBody, detectMaliciousPayload, updateSettings);

// Settings → Danger Zone — self-service account deactivation
router.post(
  "/deactivate",
  protect,
  sensitiveOperationLimiter(3, 60 * 60 * 1000),
  sanitizeRequestBody,
  detectMaliciousPayload,
  deactivateAccount
);

module.exports = router;

const express = require("express");
const { requireApplyPhone, requireApplyBudget } = require("../middleware/applyGuards");
const router = express.Router();
const {
  getJobs,
  getJobById,
  getHomepageJobs,
  closeJob,
  archiveJob,
  reopenJob,
  applyToJob,
  updateMyApplication,
  deleteMyApplication,
  getApplicationsForJob,
  getMyApplications,
  endMyEmployment,
  getApplyContext,
} = require("../controllers/jobController");
const {
  verifyToken,
  optionalAuth,
  isJobseeker,
  isEmployer,
  isVerifiedEmployer,
  requireJobViewAge,
  requireJobApplyAge,
} = require("../middleware/auth");
const {
  validateJobApplication,
  validateRequest,
  sanitizeRequestBody,
  sanitizeQueryParams,
  validateMongoId,
} = require("../middleware/validation");
const { detectMaliciousPayload } = require("../middleware/security");
const { listPublicJobs, getPublicJob } = require("../controllers/publicJobController");
const { publicJobsListLimiter, publicJobDetailLimiter, visitorOnly } = require("../middleware/publicJobsLimiter");
const { jobAttachmentUpload, persistFields, cleanupUploadedFiles } = require("../middleware/upload");
const {
  getJobMatchWeights,
  updateJobMatchWeights,
  resetJobMatchWeights,
} = require("../controllers/matchWeightsController");

// Multipart parser for job-application attachments (buffers only; persisted by persistFields)
const upload = jobAttachmentUpload;
const APPLICATION_FILE_CATEGORIES = {
  resume: "applicationResume",
  coverLetterFile: "applicationCover",
};

// ============ PUBLIC ROUTES ============
// optionalAuth + requireJobViewAge are no-ops for guests/non-jobseeker roles;
// they only block a logged-in jobseeker with no usable date of birth or under 15.
// 15-17 may browse; applying is gated separately by requireJobApplyAge.
router.get("/homepage", getHomepageJobs);
// Signed-out visitors: list, search and detail, public fields only, newest first, per-IP
// rate limited, never cached. No token is read at all. Declared before "/:id" so
// "public" is never taken for a job id.
const publicListLimiter = publicJobsListLimiter();
const publicDetailLimiter = publicJobDetailLimiter();
router.get("/public", publicListLimiter, listPublicJobs);
router.get("/public/:id", publicDetailLimiter, getPublicJob);
// The older routes below are also reachable without a token; a signed-out caller is
// rate limited here too (signed-in users are not affected).
router.get("/", optionalAuth, visitorOnly(publicListLimiter), requireJobViewAge, getJobs);
router.get("/:id", optionalAuth, visitorOnly(publicDetailLimiter), requireJobViewAge, getJobById);

// ============ PROTECTED ROUTES ============

// Employer routes – now require verified status
router.post("/:id/close", verifyToken, isEmployer, isVerifiedEmployer, closeJob);
router.post("/:id/archive", verifyToken, isEmployer, isVerifiedEmployer, archiveJob);
router.post("/:id/reopen", verifyToken, isEmployer, isVerifiedEmployer, reopenJob);

// §C.1 — per-vacancy job-matching weight override. Ownership (does this
// employer actually own :id) is re-verified inside the controller, not
// assumed from the route — see matchWeightsController.loadOwnedJob.
router.get(
  "/:id/match-weights",
  verifyToken,
  isEmployer,
  isVerifiedEmployer,
  validateMongoId("id"),
  getJobMatchWeights
);
router.put(
  "/:id/match-weights",
  verifyToken,
  isEmployer,
  isVerifiedEmployer,
  validateMongoId("id"),
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateRequest,
  updateJobMatchWeights
);
router.delete(
  "/:id/match-weights",
  verifyToken,
  isEmployer,
  isVerifiedEmployer,
  validateMongoId("id"),
  resetJobMatchWeights
);

// Job applications - Employer viewing (also verified)
router.get("/:id/applications", verifyToken, isEmployer, isVerifiedEmployer, getApplicationsForJob);

// Jobseeker routes
router.get("/applications/me", verifyToken, isJobseeker, requireJobViewAge, getMyApplications);
router.put("/applications/:applicationId/end-employment", verifyToken, isJobseeker, validateMongoId("applicationId"), endMyEmployment);

// Studio "applying" mode: is this job open, listed and not yet applied to?
router.get("/:id/apply-context", verifyToken, isJobseeker, requireJobApplyAge, validateMongoId("id"), validateRequest, getApplyContext);

// Apply to job with resume and optional cover letter file upload
router.post(
  "/:id/apply",
  verifyToken,
  isJobseeker,
  requireJobApplyAge,
  requireApplyPhone,
  requireApplyBudget,
  validateMongoId("id"),
  upload.fields([
    { name: "resume", maxCount: 1 },
    { name: "coverLetterFile", maxCount: 1 },
  ]),
  cleanupUploadedFiles,
  persistFields(APPLICATION_FILE_CATEGORIES),
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateJobApplication,
  validateRequest,
  applyToJob
);

// Update application files
router.put(
  "/applications/:id",
  verifyToken,
  isJobseeker,
  requireJobApplyAge,
  validateMongoId("id"),
  upload.fields([
    { name: "resume", maxCount: 1 },
    { name: "coverLetterFile", maxCount: 1 },
  ]),
  cleanupUploadedFiles,
  persistFields(APPLICATION_FILE_CATEGORIES),
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateJobApplication,
  validateRequest,
  updateMyApplication
);

// Delete application
router.delete(
  "/applications/:id",
  verifyToken,
  isJobseeker,
  validateMongoId("id"),
  deleteMyApplication
);

module.exports = router;
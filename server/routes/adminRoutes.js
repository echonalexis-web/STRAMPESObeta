const router = require("express").Router();
const { getAnalyticsFilterOptions, getAnalyticsSummary, getEmployerPerformance, getEmployerPerformanceDetail, getDashboard, getOverview, getSummaryPdf } = require("../controllers/analyticsController");
const {
  getAdminAnalytics,
  getProvincialAnalytics,
  getAllUsers,
  getUserProfileDetails,
  getHomepageJobManagement,
  getAdminVacancies,
  getAdminVacancyStats,
  updateJobStatus,
  getAdminJob,
  adminUpdateJob,
  updateUserRole,
  deactivateUser,
  reactivateUser,
  getAuditLogs,
  deleteUser,
  restoreUser,
  previewDeleteUser,
  getUserInsights,
  updateUserAdminNotes,
  exportUsersCsv,
  getUserDirectoryCounts,
  toggleHomepageFeature,
  changeUserDateOfBirth,
  updatePesoAssessment,
} = require("../controllers/adminController");
const { adminExportForm1, adminExportForm2 } = require("../controllers/nsrpFormController");
const { adminRemoveCover, adminRestoreCoverUpload } = require("../controllers/coverController");
const {
  approveEmployerVerification,
  rejectEmployerVerification,
  markEmployerVerificationUnderReview,
  requestEmployerResubmission,
} = require("../controllers/verificationController");
const {
  getMatchWeightDefaults,
  updateMatchWeightDefaults,
  getMatchWeightBounds,
  updateMatchWeightBounds,
} = require("../controllers/matchWeightsController");
const { verifyToken: protect, isAdmin, isSuperadmin, authorizeRoles } = require("../middleware/auth");
const {
  sanitizeRequestBody,
  sanitizeQueryParams,
  validateMongoId,
  validateRequest,
  validateJobPosting,
  validateQualifications,
} = require("../middleware/validation");
const { detectMaliciousPayload } = require("../middleware/security");
const { getSecuritySummary, unlockLogin } = require("../controllers/accountSecurityAdminController");
const { adminList: listGovernmentIds, adminReview: reviewGovernmentId } = require("../controllers/governmentIdController");
const { resetPasswordAtCounter } = require("../controllers/officeResetController");
const { staffResetBudget, userDeleteBudget, userExportBudget, reportExportBudget } = require("../middleware/budgets");
const reportExports = require("../controllers/reportExportController");

// All admin routes require authentication and admin role
router.use(protect, isAdmin);

// Dashboard
router.get("/analytics", sanitizeQueryParams, getAdminAnalytics);
router.get("/analytics/provincial", sanitizeQueryParams, getProvincialAnalytics);
router.get("/analytics/dashboard", getDashboard);
router.get("/analytics/overview", sanitizeQueryParams, getOverview);
router.get("/analytics/summary-pdf", sanitizeQueryParams, getSummaryPdf);
router.get("/analytics/filter-options", sanitizeQueryParams, getAnalyticsFilterOptions);
router.get("/analytics/summary", sanitizeQueryParams, getAnalyticsSummary);
// Report generator (not "reports": that word is the user-content moderation feature).
router.get("/report-exports/catalog", reportExports.getCatalog);
router.post("/report-exports/preview", sanitizeRequestBody, detectMaliciousPayload, reportExports.previewReport);
router.get("/report-exports", sanitizeQueryParams, reportExports.listReports);
router.post("/report-exports", reportExportBudget, sanitizeRequestBody, detectMaliciousPayload, reportExports.generateReport);
router.get("/report-exports/:reportId", reportExports.getReport);
router.post("/report-exports/:reportId/regenerate", reportExportBudget, reportExports.regenerateReport);
router.get("/analytics/performance/employers", sanitizeQueryParams, getEmployerPerformance);
router.get("/analytics/performance/employers/:employerId", sanitizeQueryParams, getEmployerPerformanceDetail);

// User management.
// The management surface (provisioning-tier actions, the audit trail) is
// superadmin-only. Admins keep read access: the directory listing feeds the
// admin Reports & Statistics page, and the per-user detail view is still
// reachable from job monitoring. Employer verification lives on its own route
// module (routes/verificationRoutes.js).
router.get("/users", sanitizeQueryParams, getAllUsers);
// CSV of the filtered directory (superadmin only, audited). A separate path, not
// /users/export, so it can never be read as a user id by /users/:id.
// Tab totals and filter-chip counts for the User Management page (superadmin only).
router.get("/users-counts", isSuperadmin, getUserDirectoryCounts);
router.get("/users-export", isSuperadmin, userExportBudget, sanitizeQueryParams, exportUsersCsv);
// Username-only accounts: counts only, and unlocking a locked-out jobseeker.
router.get("/accounts/security-summary", getSecuritySummary);
// Staff-assisted password reset at the counter (ID checked in person). Admin or
// superadmin; needs the staff member's own password, a reason and the ID check.
router.post(
  "/users/:id/reset-password",
  validateMongoId("id"),
  staffResetBudget,
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateRequest,
  resetPasswordAtCounter
);
// Employer profile cover moderation (admin or superadmin, reason required).
router.post("/users/:id/cover/remove", validateMongoId("id"), sanitizeRequestBody, detectMaliciousPayload, validateRequest, adminRemoveCover);
router.post("/users/:id/cover/restore-upload", validateMongoId("id"), sanitizeRequestBody, detectMaliciousPayload, validateRequest, adminRestoreCoverUpload);
// Applicant government ID review queue and decision (controllers/governmentIdController.js).
router.get("/government-id", sanitizeQueryParams, listGovernmentIds);
router.patch("/government-id/:userId/review", validateMongoId("userId"), sanitizeRequestBody, detectMaliciousPayload, validateRequest, reviewGovernmentId);
// NSRP Form 1 "For use of PESO only" block. Staff-only; the jobseeker routes never write it.
router.patch("/jobseekers/:id/peso-assessment", validateMongoId("id"), sanitizeRequestBody, detectMaliciousPayload, validateRequest, updatePesoAssessment);
router.put("/users/:id/unlock-login", validateMongoId("id"), sanitizeRequestBody, detectMaliciousPayload, validateRequest, unlockLogin);
router.get("/users/:id", validateMongoId("id"), sanitizeQueryParams, validateRequest, getUserProfileDetails);
router.get("/users/:id/nsrp-form-1/export", validateMongoId("id"), validateRequest, adminExportForm1);
router.get("/users/:id/nsrp-form-2/export", validateMongoId("id"), validateRequest, adminExportForm2);
router.put("/users/:id/role", isSuperadmin, validateMongoId("id"), sanitizeRequestBody, detectMaliciousPayload, updateUserRole);
router.put("/users/:id/dob", validateMongoId("id"), sanitizeRequestBody, detectMaliciousPayload, changeUserDateOfBirth);
router.put("/users/:id/deactivate", isSuperadmin, validateMongoId("id"), sanitizeRequestBody, deactivateUser);
router.put("/users/:id/reactivate", isSuperadmin, validateMongoId("id"), sanitizeRequestBody, reactivateUser);
// Soft delete (preview with { dryRun: true }, real call needs reason + typed
// confirmation) and restore inside the grace period. Superadmin only, budgeted.
router.delete("/users/:id", isSuperadmin, userDeleteBudget, validateMongoId("id"), sanitizeRequestBody, detectMaliciousPayload, deleteUser);
router.get("/users/:id/delete-preview", isSuperadmin, validateMongoId("id"), previewDeleteUser);
// Account insights (read-only, computed on the server) and the internal notes.
router.get("/users/:id/insights", isSuperadmin, validateMongoId("id"), getUserInsights);
router.put("/users/:id/notes", isSuperadmin, validateMongoId("id"), sanitizeRequestBody, detectMaliciousPayload, updateUserAdminNotes);
router.post("/users/:id/restore", isSuperadmin, userDeleteBudget, validateMongoId("id"), restoreUser);
router.get("/audit-logs", isSuperadmin, sanitizeQueryParams, getAuditLogs);

// Employer verification — id-scoped approve/reject matching the documented
// API contract. Admin-only (not superadmin): this router is gated by isAdmin
// above, which lets superadmin through too, so these two routes re-narrow to
// "admin" specifically — mirroring the legacy PATCH decision route in
// routes/verificationRoutes.js (authorizeRoles("admin")), which keeps
// superadmin's access to this feature read-only-by-design.
router.post(
  "/employers/:id/verification/approve",
  authorizeRoles("admin"),
  validateMongoId("id"),
  approveEmployerVerification
);
router.post(
  "/employers/:id/verification/reject",
  authorizeRoles("admin"),
  validateMongoId("id"),
  sanitizeRequestBody,
  detectMaliciousPayload,
  rejectEmployerVerification
);
router.post(
  "/employers/:id/verification/under-review",
  authorizeRoles("admin"),
  validateMongoId("id"),
  markEmployerVerificationUnderReview
);
router.post(
  "/employers/:id/verification/resubmission-required",
  authorizeRoles("admin"),
  validateMongoId("id"),
  sanitizeRequestBody,
  detectMaliciousPayload,
  requestEmployerResubmission
);

// Job management
router.get("/jobs", sanitizeQueryParams, getAdminVacancies);
router.get("/jobs/stats", sanitizeQueryParams, getAdminVacancyStats);
router.get("/jobs/homepage-display", sanitizeQueryParams, getHomepageJobManagement);
router.put("/jobs/:id/homepage-feature", validateMongoId("id"), sanitizeRequestBody, toggleHomepageFeature);
router.put("/jobs/:id/status", validateMongoId("id"), sanitizeRequestBody, validateRequest, updateJobStatus);

router.get("/jobs/:id", validateMongoId("id"), validateRequest, getAdminJob);
router.put("/jobs/:id",
  validateMongoId("id"),
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateJobPosting,
  validateQualifications,
  validateRequest,
  adminUpdateJob
);

// §C.1 — configurable job-matching weights. The platform-default profile
// is reachable by admin and superadmin alike (this router's blanket isAdmin
// above already lets both through); the per-criterion bounds are
// superadmin-only, re-narrowed per-route exactly like /users/:id/role above
// — and re-checked again inside the controller itself, since this is the
// one surface in this feature that must never be reachable by a plain admin.
router.get("/match-weight-defaults", getMatchWeightDefaults);
router.put(
  "/match-weight-defaults",
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateRequest,
  updateMatchWeightDefaults
);

router.get("/match-weight-bounds", isSuperadmin, getMatchWeightBounds);
router.put(
  "/match-weight-bounds",
  isSuperadmin,
  sanitizeRequestBody,
  detectMaliciousPayload,
  validateRequest,
  updateMatchWeightBounds
);

module.exports = router;
// Applicant government ID (controllers/governmentIdController.js).
// Mounted at /api/v1/profile/government-id and /api/profile/government-id.
const router = require("express").Router();
const multer = require("multer");
const { verifyToken: protect } = require("../middleware/auth");
const idUploadLimit = require("../middleware/idUploadLimit");
const { uploadBudgetForFiles } = require("../middleware/budgets");
const { sanitizeRequestBody } = require("../middleware/validation");
const { detectMaliciousPayload } = require("../middleware/security");
const { getMine, submit, getFile } = require("../controllers/governmentIdController");

const ID_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"];

// Front and back, 5 MB each, kept in memory only until they are checked and stored privately.
const idUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 2, fields: 8, fieldSize: 1024 },
  fileFilter: (req, file, cb) => {
    if (ID_TYPES.includes(String(file.mimetype).toLowerCase())) return cb(null, true);
    const error = new Error("Upload a JPG, PNG, WEBP or PDF file.");
    error.status = 400;
    return cb(error);
  },
}).fields([{ name: "front", maxCount: 1 }, { name: "back", maxCount: 1 }]);

const receiveFiles = (req, res, next) =>
  idUpload(req, res, (error) => {
    if (!error) return next();
    const tooLarge = error.code === "LIMIT_FILE_SIZE";
    return res.status(400).json({
      code: "ID_FILE_INVALID",
      message: tooLarge ? "Each file must be 5 MB or smaller." : error.message || "Upload a JPG, PNG, WEBP or PDF file.",
    });
  });

router.use(protect);
router.get("/", getMine);
router.get("/file/:side", getFile);
const submitChain = [receiveFiles, idUploadLimit, uploadBudgetForFiles, sanitizeRequestBody, detectMaliciousPayload, submit];
router.post("/", ...submitChain);
router.put("/", ...submitChain);

module.exports = router;

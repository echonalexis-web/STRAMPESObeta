// Applicant government ID: submit, read back, view the file, and PESO review.
//
//   POST|PUT /profile/government-id            multipart: idType, idTypeOther, idNumber, consent, front, back
//   GET      /profile/government-id            metadata only (masked number, status)
//   GET      /profile/government-id/file/:side the file bytes (owner, or an admin with ?userId=)
//   GET      /admin/government-id              review queue (admin)
//   PATCH    /admin/government-id/:userId/review  { decision: "approve" | "reject", reason }
//
// Files go to PRIVATE storage (category "validId"), under random keys, with EXIF removed
// from images. Automated checks (services/idVerification) only ever leave the status at
// "pending_review"; only an admin approval sets "verified".

const PCN_ID_TYPE = "Philippine National ID";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const User = require("../models/User");
const storageService = require("../services/storageService");
const { matchesDeclaredType, stripImageMetadata } = require("../middleware/upload");
const { getActiveValues } = require("../services/systemOptionService");
const VALID_GOVERNMENT_ID_TYPES = require("../data/governmentIdTypes");
const { GOVERNMENT_ID_TYPE_OTHER } = require("../data/governmentIdTypes");
const idVerification = require("../services/idVerification");
const { hashIdNumber, maskIdNumber, hashFile } = require("../services/idVerification/numberHash");
const { scheduleIdOcr } = require("../services/idOcrService");
const { logAuditEvent } = require("../services/auditService");
const { createNotificationForUser } = require("../services/notificationService");
const { runPostCommit } = require("../utils/postCommit");
const { sendError } = require("../utils/sendError");

const JOBSEEKER_ROLES = ["jobseeker", "employee", "resident"];
const STAFF_ROLES = ["admin", "superadmin"];
const ID_FILE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"];
const ID_MAX_BYTES = 5 * 1024 * 1024;
const NO_BACK_TYPES = ["Passport"];

const ID_FIELDS =
  "role name firstName middleName surname validIdFile governmentIdBackFile governmentIdType governmentIdTypeOther " +
  "governmentIdNumber governmentIdNumberMasked +governmentIdNumberHash +governmentIdFileHashes governmentIdSubmittedAt " +
  "governmentIdVerificationStatus governmentIdRejectionReason governmentIdReviewedAt governmentIdAutoCheck governmentIdOcr";

const text = (value, max = 80) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const profileName = (user) => user.name || [user.firstName, user.middleName, user.surname].filter(Boolean).join(" ");

// Same reading clients use: a file uploaded before the status existed is waiting for review.
const effectiveStatus = (user) => {
  if (!user.validIdFile) return "not_submitted";
  const status = user.governmentIdVerificationStatus;
  return !status || status === "not_submitted" ? "pending_review" : status;
};

// What the applicant (and the admin list) may see. Never the full number or the hashes.
const toMetadata = (user, { forStaff = false } = {}) => ({
  idType: user.governmentIdType || null,
  idTypeOther: user.governmentIdTypeOther || null,
  idNumberMasked: user.governmentIdNumberMasked || (user.governmentIdNumber ? maskIdNumber(user.governmentIdNumber) : null),
  status: effectiveStatus(user),
  rejectionReason: user.governmentIdRejectionReason || null,
  submittedAt: user.governmentIdSubmittedAt || null,
  reviewedAt: user.governmentIdReviewedAt || null,
  hasFront: Boolean(user.validIdFile),
  hasBack: Boolean(user.governmentIdBackFile),
  ...(forStaff
    ? {
        userId: String(user._id),
        name: profileName(user),
        autoCheck: {
          flags: user.governmentIdAutoCheck?.flags || [],
          score: user.governmentIdAutoCheck?.score ?? null,
          checkedAt: user.governmentIdAutoCheck?.checkedAt || null,
        },
      }
    : {}),
});

const isActiveType = async (idType) => {
  const active = await getActiveValues("governmentIdType");
  // An unseeded catalog falls back to the built-in list (same rule as the User model).
  return active.size ? active.has(idType) : VALID_GOVERNMENT_ID_TYPES.includes(idType);
};

// ---------------------------------------------------------------------------
// GET /profile/government-id
exports.getMine = async (req, res) => {
  try {
    const user = await User.findById(req.user.id || req.user._id).select(ID_FIELDS);
    if (!user) return res.status(404).json({ message: "Account not found" });
    return res.json(toMetadata(user));
  } catch (error) {
    return sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// POST|PUT /profile/government-id
exports.submit = async (req, res) => {
  const uploaded = [];
  try {
    if (!JOBSEEKER_ROLES.includes(req.user.role)) {
      return res.status(403).json({ message: "Only applicants can submit a government ID here." });
    }
    const body = req.body || {};
    const idType = text(body.idType);
    const idTypeOther = idType === GOVERNMENT_ID_TYPE_OTHER ? text(body.idTypeOther) : "";
    const typedNumber = text(body.idNumber);
    const front = req.files?.front?.[0] || null;
    const back = NO_BACK_TYPES.includes(idType) ? null : req.files?.back?.[0] || null;

    if (body.consent !== "true" && body.consent !== true) {
      return res.status(400).json({ code: "ID_CONSENT_REQUIRED", field: "consent", message: "Please agree to the data privacy notice first." });
    }
    if (!idType || !(await isActiveType(idType))) {
      return res.status(400).json({ code: "ID_TYPE_INVALID", field: "idType", message: "Choose a government ID type." });
    }
    if (idType === GOVERNMENT_ID_TYPE_OTHER && !idTypeOther) {
      return res.status(400).json({ code: "ID_TYPE_OTHER_REQUIRED", field: "idTypeOther", message: "Specify the ID type." });
    }
    for (const file of [front, back].filter(Boolean)) {
      const type = String(file.mimetype || "").toLowerCase();
      if (!ID_FILE_TYPES.includes(type) || file.size > ID_MAX_BYTES || !matchesDeclaredType(file.buffer, type)) {
        return res.status(400).json({ code: "ID_FILE_INVALID", field: file.fieldname, message: "Upload a JPG, PNG, WEBP or PDF up to 5 MB." });
      }
    }

    const userId = req.user.id || req.user._id;
    const user = await User.findById(userId).select(ID_FIELDS);
    if (!user) return res.status(404).json({ message: "Account not found" });
    // PhilSys Card No. (PCN): a typed number must be exactly 16 digits; it is stored as 1234-5678-9012-3456.
    let typed = typedNumber;
    if (typed && idType === PCN_ID_TYPE) {
      const digits = typed.replace(/\D/g, "");
      if (digits.length !== 16 || /[^\d\s-]/.test(typed)) {
        return res.status(400).json({ code: "ID_NUMBER_INVALID", field: "idNumber", message: "The PhilSys Card No. must be 16 digits." });
      }
      typed = digits.replace(/(\d{4})(?=\d)/g, "$1-");
    }
    // A blank number keeps the one already on file (the client only ever sees it masked).
    const idNumber = typed || user.governmentIdNumber || "";
    if (!idNumber) {
      return res.status(400).json({ code: "ID_NUMBER_REQUIRED", field: "idNumber", message: "Enter the ID number." });
    }
    if (!front && !user.validIdFile) {
      return res.status(400).json({ code: "ID_FRONT_REQUIRED", field: "front", message: "Upload the front of your ID." });
    }

    const numberHash = hashIdNumber(idNumber);
    const dropBack = NO_BACK_TYPES.includes(idType) && Boolean(user.governmentIdBackFile);
    const changed =
      Boolean(front || back || dropBack) ||
      idType !== (user.governmentIdType || "") ||
      idTypeOther !== (user.governmentIdTypeOther || "") ||
      numberHash !== (user.governmentIdNumberHash || hashIdNumber(user.governmentIdNumber));
    // Nothing about the ID changed: keep the current review status.
    if (!changed) return res.json(toMetadata(user));

    // Hash and inspect the files exactly as received, before EXIF is stripped.
    const fileHashes = [front, back].map((file) => (file ? hashFile(file.buffer) : null));
    const checkedFiles = [front, back].filter(Boolean).map((file) => ({ buffer: file.buffer, mimetype: file.mimetype }));
    const check = await idVerification.verify({
      user,
      idType,
      idNumber,
      files: checkedFiles,
      numberHash,
      fileHashes: fileHashes.filter(Boolean),
      findOther: (query) => User.exists(query),
    });

    // Store: images re-encoded (EXIF and GPS gone), random keys, private category.
    const stored = {};
    for (const [side, file] of [["front", front], ["back", back]]) {
      if (!file) continue;
      await stripImageMetadata(file);
      const result = await storageService.upload(file, { category: "validId", ownerId: String(userId) });
      file.storedValue = result.storedValue;
      uploaded.push(result.storedValue);
      stored[side] = result.storedValue;
    }

    const previousFront = user.validIdFile;
    const previousBack = user.governmentIdBackFile;
    const ocrRunId = front && !req.ocrCancelled && /^image\//.test(front.mimetype) ? crypto.randomUUID() : null;
    const oldHashes = user.governmentIdFileHashes || [];
    const update = {
      governmentIdType: idType,
      governmentIdTypeOther: idTypeOther || null,
      governmentIdNumber: idNumber,
      governmentIdNumberMasked: maskIdNumber(idNumber),
      governmentIdNumberHash: numberHash,
      governmentIdFileHashes: [front ? fileHashes[0] : oldHashes[0], back ? fileHashes[1] : dropBack ? null : oldHashes[1]].filter(Boolean),
      governmentIdSubmittedAt: new Date(),
      governmentIdVerificationStatus: check.status,
      governmentIdRejectionReason: null,
      governmentIdReviewedAt: null,
      governmentIdReviewedBy: null,
      governmentIdAutoCheck: { flags: check.flags, score: check.score, checkedAt: new Date() },
      ...(stored.front ? { validIdFile: stored.front } : {}),
      ...(stored.back ? { governmentIdBackFile: stored.back } : dropBack ? { governmentIdBackFile: null } : {}),
      ...(ocrRunId ? { governmentIdOcr: { status: "queued", runId: ocrRunId } } : {}),
    };
    const saved = await User.findByIdAndUpdate(userId, { $set: update }, { new: true, runValidators: true }).select(ID_FIELDS);
    uploaded.length = 0; // saved: these files now belong to the record

    // Old files that were replaced are no longer referenced.
    if (stored.front && previousFront && previousFront !== stored.front) storageService.remove(previousFront);
    if ((stored.back || dropBack) && previousBack && previousBack !== stored.back) storageService.remove(previousBack);

    // d. OCR cross-check runs in the background; its flags are merged when it finishes.
    if (ocrRunId) {
      req.ocrScheduled = true;
      scheduleIdOcr({ userId, file: front, runId: ocrRunId, io: req.app.get("io"), release: req.releaseOcrSlot });
    }

    await runPostCommit("government_id.audit", { req, resourceType: "user", resourceId: userId }, () => logAuditEvent({
      req,
      actorId: userId,
      actorRole: req.user.role,
      action: "user.government_id.submitted",
      targetType: "user",
      targetId: String(userId),
      metadata: { idType, flags: check.flags, score: check.score },
    }));

    return res.status(req.method === "POST" ? 201 : 200).json(toMetadata(saved));
  } catch (error) {
    uploaded.forEach((value) => storageService.remove(value));
    return sendError(res, error, "Could not save your government ID");
  }
};

// ---------------------------------------------------------------------------
// GET /profile/government-id/file/:side  (side = front | back)
const UPLOAD_ROOT = path.resolve(__dirname, "..", "uploads");
const CONTENT_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", gif: "image/gif" };

const sendStoredFile = async (ref, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (storageService.isPrivateRef(ref) || storageService.isRemoteUrl(ref)) {
    const url = await storageService.getSignedUrl(ref, 60);
    const upstream = url ? await fetch(url) : null;
    if (!upstream || !upstream.ok) return res.status(404).json({ message: "File not found" });
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/octet-stream");
    return res.send(Buffer.from(await upstream.arrayBuffer()));
  }
  const full = path.resolve(UPLOAD_ROOT, String(ref).replace(/^\/?uploads\//, ""));
  if (!full.startsWith(`${UPLOAD_ROOT}${path.sep}`) || !fs.existsSync(full)) return res.status(404).json({ message: "File not found" });
  res.setHeader("Content-Type", CONTENT_TYPES[path.extname(full).slice(1).toLowerCase()] || "application/octet-stream");
  return res.sendFile(full);
};

exports.getFile = async (req, res) => {
  try {
    const side = req.params.side;
    if (!["front", "back"].includes(side)) return res.status(400).json({ message: "Unknown side" });
    const isStaff = STAFF_ROLES.includes(req.user.role);
    const ownId = String(req.user.id || req.user._id);
    const targetId = isStaff && req.query.userId ? String(req.query.userId) : ownId;
    if (targetId !== ownId && !isStaff) return res.status(403).json({ message: "Not allowed" });
    if (!/^[a-f0-9]{24}$/i.test(targetId)) return res.status(400).json({ message: "Invalid user" });

    const user = await User.findById(targetId).select("validIdFile governmentIdBackFile");
    const ref = side === "front" ? user?.validIdFile : user?.governmentIdBackFile;
    if (!ref) return res.status(404).json({ message: "File not found" });

    if (targetId !== ownId) {
      await logAuditEvent({ req, actorId: req.user.id, actorRole: req.user.role, action: "admin.id.viewed", targetType: "user", targetId, metadata: { side } });
    }
    return sendStoredFile(ref, res);
  } catch (error) {
    return sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// GET /admin/government-id?status=pending_review&page=1
exports.adminList = async (req, res) => {
  try {
    const status = ["pending_review", "verified", "rejected", "all"].includes(req.query.status) ? req.query.status : "pending_review";
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = 20;
    const filter = { role: { $in: JOBSEEKER_ROLES }, validIdFile: { $type: "string", $ne: "" }, deletedAt: null };
    if (status === "pending_review") filter.governmentIdVerificationStatus = { $in: ["pending_review", "not_submitted", null] };
    else if (status !== "all") filter.governmentIdVerificationStatus = status;
    const [rows, total] = await Promise.all([
      User.find(filter).select(ID_FIELDS).sort({ governmentIdSubmittedAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit),
      User.countDocuments(filter),
    ]);
    // Pending first; within that, the most flagged first so risky submissions surface.
    const items = rows.map((user) => toMetadata(user, { forStaff: true }));
    items.sort((a, b) => Number(b.status === "pending_review") - Number(a.status === "pending_review") || (a.autoCheck.score ?? 100) - (b.autoCheck.score ?? 100));
    return res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (error) {
    return sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// PATCH /admin/government-id/:userId/review  { decision, reason }
exports.adminReview = async (req, res) => {
  try {
    const decision = String(req.body?.decision || "");
    if (!["approve", "reject"].includes(decision)) return res.status(400).json({ message: "Decision must be approve or reject." });
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    if (decision === "reject" && reason.length < 5) {
      return res.status(400).json({ code: "REASON_REQUIRED", message: "Give a short reason (at least 5 characters)." });
    }
    const user = await User.findById(req.params.userId).select(ID_FIELDS);
    if (!user || !JOBSEEKER_ROLES.includes(user.role)) return res.status(404).json({ message: "Applicant not found" });
    if (!user.validIdFile) return res.status(400).json({ message: "This applicant has not uploaded a government ID." });

    const status = decision === "approve" ? "verified" : "rejected";
    const saved = await User.findByIdAndUpdate(user._id, {
      $set: {
        governmentIdVerificationStatus: status,
        governmentIdRejectionReason: status === "rejected" ? reason : null,
        governmentIdReviewedAt: new Date(),
        governmentIdReviewedBy: req.user.id,
      },
    }, { new: true }).select(ID_FIELDS);

    const ctx = { req, resourceType: "user", resourceId: user._id };
    await runPostCommit("government_id.review_audit", ctx, () => logAuditEvent({
      req,
      actorId: req.user.id,
      actorRole: req.user.role,
      action: `admin.government_id.${status}`,
      targetType: "user",
      targetId: String(user._id),
      metadata: { flags: user.governmentIdAutoCheck?.flags || [] },
    }));
    await runPostCommit("government_id.review_notify", ctx, () => createNotificationForUser({
      recipientId: user._id,
      actorId: req.user.id,
      type: "admin_action",
      title: "Government ID update",
      message: status === "verified" ? "Your government ID was verified." : `Your government ID was rejected. Reason: ${reason}`,
      relatedEntityType: "user",
      relatedEntityId: user._id,
      actionUrl: "/profile/edit?tab=documents",
      io: req.app.get("io"),
    }));
    return res.json(toMetadata(saved, { forStaff: true }));
  } catch (error) {
    return sendError(res, error);
  }
};

exports._internal = { toMetadata, effectiveStatus };

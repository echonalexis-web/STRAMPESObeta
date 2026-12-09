// Individual automated checks for a submitted government ID. Each returns flag
// codes; a flag never rejects an ID, it tells the PESO officer what to look at.
// Pure except checkImageQuality (reads the image with sharp) and the duplicate
// lookups, which take their query function as a parameter.

const { getFormat, numberFormatValid } = require("../../data/governmentIdFormats");
const { nameMatchScore } = require("../../utils/idOcrParser");
const { normalizeIdNumber } = require("./numberHash");

const FLAGS = Object.freeze({
  FILE_UNREADABLE: "file_unreadable",
  IMAGE_BLANK: "image_blank",
  IMAGE_LOW_RESOLUTION: "image_low_resolution",
  POSSIBLE_SCREENSHOT: "possible_screenshot",
  PDF_NO_IMAGE_CHECKS: "pdf_no_image_checks",
  SAME_FRONT_AND_BACK: "same_front_and_back",
  DUPLICATE_UPLOAD: "duplicate_upload",
  NUMBER_MISSING: "number_missing",
  NUMBER_FORMAT_MISMATCH: "number_format_mismatch",
  TYPE_NOT_AUTO_CHECKED: "type_not_auto_checked",
  ID_EXPIRED: "id_expired",
  DUPLICATE_ID_NUMBER: "duplicate_id_number",
  OCR_UNREADABLE: "ocr_unreadable",
  OCR_NAME_MISMATCH: "ocr_name_mismatch",
  OCR_NUMBER_MISMATCH: "ocr_number_mismatch",
  OCR_TYPE_MISMATCH: "ocr_type_mismatch",
});

// How much each flag lowers the 0-100 score. Anything unlisted costs 10.
const FLAG_WEIGHTS = {
  [FLAGS.FILE_UNREADABLE]: 50,
  [FLAGS.IMAGE_BLANK]: 50,
  [FLAGS.DUPLICATE_UPLOAD]: 40,
  [FLAGS.DUPLICATE_ID_NUMBER]: 40,
  [FLAGS.ID_EXPIRED]: 30,
  [FLAGS.OCR_NAME_MISMATCH]: 25,
  [FLAGS.OCR_NUMBER_MISMATCH]: 25,
  [FLAGS.IMAGE_LOW_RESOLUTION]: 20,
  [FLAGS.POSSIBLE_SCREENSHOT]: 20,
  [FLAGS.SAME_FRONT_AND_BACK]: 20,
  [FLAGS.NUMBER_FORMAT_MISMATCH]: 15,
  [FLAGS.OCR_TYPE_MISMATCH]: 15,
  [FLAGS.NUMBER_MISSING]: 15,
  [FLAGS.OCR_UNREADABLE]: 10,
  [FLAGS.TYPE_NOT_AUTO_CHECKED]: 5,
  [FLAGS.PDF_NO_IMAGE_CHECKS]: 5,
};

const MIN_SHORT_SIDE = 300;
const MIN_LONG_SIDE = 450;
// Near-uniform pixels (a blank or black photo) have almost no spread.
const BLANK_STDEV = 6;
// Exact screen sizes (portrait or landscape) of common phones and monitors. A PNG/WEBP of
// exactly one of these sizes is usually a screenshot, not a photo of a card. Best effort.
const SCREEN_SIZES = [
  [720, 1280], [750, 1334], [828, 1792], [1080, 1920], [1080, 2340], [1080, 2400],
  [1125, 2436], [1170, 2532], [1179, 2556], [1284, 2778], [1290, 2796], [1440, 3200],
  [768, 1366], [864, 1536], [900, 1600], [1080, 1920], [1440, 2560],
];

const isImage = (mimetype) => /^image\/(jpe?g|png|webp)$/i.test(String(mimetype || ""));

// a. File integrity and image quality for one uploaded file ({ buffer, mimetype }).
async function checkImageQuality(file) {
  if (!file?.buffer?.length) return [FLAGS.FILE_UNREADABLE];
  if (String(file.mimetype).toLowerCase() === "application/pdf") return [FLAGS.PDF_NO_IMAGE_CHECKS];
  if (!isImage(file.mimetype)) return [FLAGS.FILE_UNREADABLE];
  const flags = [];
  try {
    const sharp = require("sharp");
    const image = sharp(file.buffer, { limitInputPixels: 40000000 });
    const meta = await image.metadata();
    const width = Number(meta.width) || 0;
    const height = Number(meta.height) || 0;
    if (!width || !height) return [FLAGS.FILE_UNREADABLE];
    if (Math.min(width, height) < MIN_SHORT_SIDE || Math.max(width, height) < MIN_LONG_SIDE) flags.push(FLAGS.IMAGE_LOW_RESOLUTION);
    const stats = await image.stats();
    const spread = stats.channels.slice(0, 3).reduce((sum, channel) => sum + channel.stdev, 0) / Math.min(3, stats.channels.length);
    if (spread < BLANK_STDEV) flags.push(FLAGS.IMAGE_BLANK);
    const isLossless = meta.format === "png" || meta.format === "webp";
    const short = Math.min(width, height);
    const long = Math.max(width, height);
    if (isLossless && !meta.exif && SCREEN_SIZES.some(([s, l]) => s === short && l === long)) flags.push(FLAGS.POSSIBLE_SCREENSHOT);
  } catch {
    return [FLAGS.FILE_UNREADABLE];
  }
  return flags;
}

// b. ID number format per type (soft: a mismatch is a flag, never a block).
// Formats live in data/governmentIdFormats.js and are best-effort.
function checkNumberFormat(idType, idNumber) {
  if (!String(idNumber ?? "").trim()) return [FLAGS.NUMBER_MISSING];
  if (!getFormat(idType)) return [FLAGS.TYPE_NOT_AUTO_CHECKED];
  return numberFormatValid(idType, idNumber) ? [] : [FLAGS.NUMBER_FORMAT_MISMATCH];
}

// c. Expiry, when a date was given or read from the card.
function checkExpiry(expiryDate, now = new Date()) {
  if (!expiryDate) return [];
  const date = new Date(expiryDate);
  if (Number.isNaN(date.getTime())) return [];
  return date.toISOString().slice(0, 10) < now.toISOString().slice(0, 10) ? [FLAGS.ID_EXPIRED] : [];
}

// Token-based fuzzy name match (order and accents ignored). null when either side is empty.
const NAME_MATCH_THRESHOLD = 0.5;
function namesMatch(a, b) {
  const score = nameMatchScore(a, b);
  return score === null ? null : score >= NAME_MATCH_THRESHOLD;
}

// Same number when normalized, or one contains the other (OCR often drops a prefix).
function numbersMatch(a, b) {
  const left = normalizeIdNumber(a);
  const right = normalizeIdNumber(b);
  if (!left || !right) return null;
  return left === right || (Math.min(left.length, right.length) >= 6 && (left.includes(right) || right.includes(left)));
}

// d. OCR cross-check against what the applicant entered and their profile name.
// `ocr` is the stored governmentIdOcr result ({ status, confidence, failureReason, extracted }).
function checkOcr(ocr, { profileName, idNumber, idType } = {}) {
  if (!ocr || ["none", "queued", "processing", "unsupported"].includes(ocr.status)) return [];
  if (ocr.status === "failed" || ocr.failureReason === "low_confidence") return [FLAGS.OCR_UNREADABLE];
  const flags = [];
  const extracted = ocr.extracted || {};
  if (namesMatch(extracted.fullName, profileName) === false) flags.push(FLAGS.OCR_NAME_MISMATCH);
  if (numbersMatch(extracted.idNumber, idNumber) === false) flags.push(FLAGS.OCR_NUMBER_MISMATCH);
  if (extracted.detectedType && idType && extracted.detectedType !== idType) flags.push(FLAGS.OCR_TYPE_MISMATCH);
  return flags;
}

// e. Duplicates: the same number or the same image already on ANOTHER account.
// `findOther(query)` resolves truthy when another account matches.
async function checkDuplicates({ userId, numberHash, fileHashes = [], findOther }) {
  const flags = [];
  if (numberHash && (await findOther({ _id: { $ne: userId }, governmentIdNumberHash: numberHash }))) {
    flags.push(FLAGS.DUPLICATE_ID_NUMBER);
  }
  const hashes = fileHashes.filter(Boolean);
  if (hashes.length && (await findOther({ _id: { $ne: userId }, governmentIdFileHashes: { $in: hashes } }))) {
    flags.push(FLAGS.DUPLICATE_UPLOAD);
  }
  if (hashes.length === 2 && hashes[0] === hashes[1]) flags.push(FLAGS.SAME_FRONT_AND_BACK);
  return flags;
}

const scoreFor = (flags) =>
  Math.max(0, 100 - [...new Set(flags)].reduce((sum, flag) => sum + (FLAG_WEIGHTS[flag] ?? 10), 0));

// f. Status rules. Automated checks NEVER verify an ID: every submission waits for a PESO
// officer. Flags (or a type with no format rule) only make it stand out in the review queue.
const statusFor = () => "pending_review";
const needsAttention = (flags) => flags.length > 0;

module.exports = {
  FLAGS,
  FLAG_WEIGHTS,
  checkImageQuality,
  checkNumberFormat,
  checkExpiry,
  checkOcr,
  checkDuplicates,
  namesMatch,
  numbersMatch,
  scoreFor,
  statusFor,
  needsAttention,
};

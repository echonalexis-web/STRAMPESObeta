// Government ID verification pipeline. One entry point:
//
//   verify({ user, idType, idNumber, files, expiryDate?, findOther? }) -> { score, flags, status }
//
// It runs the synchronous checks (file quality, number format, expiry, duplicates and an
// optional external provider). The OCR cross-check is slower, so it runs afterwards as a
// background job (services/idOcrService.js) and folds its flags in with mergeOcrFlags().
//
// The result is advice for the PESO officer. status is always "pending_review": only an
// admin approval sets "verified" (controllers/governmentIdController.js).

const checks = require("./checks");
const external = require("./providers/external");

const { FLAGS } = checks;
const OCR_FLAGS = new Set([FLAGS.OCR_UNREADABLE, FLAGS.OCR_NAME_MISMATCH, FLAGS.OCR_NUMBER_MISMATCH, FLAGS.OCR_TYPE_MISMATCH]);

const unique = (flags) => [...new Set(flags.filter(Boolean))];

const result = (flags) => {
  const list = unique(flags);
  return { score: checks.scoreFor(list), flags: list, status: checks.statusFor(list) };
};

/**
 * @param {object} args
 * @param {object} args.user        the applicant ({ _id, ... })
 * @param {string} args.idType
 * @param {string} args.idNumber
 * @param {Array<{buffer:Buffer, mimetype:string}>} args.files  front first, then back (optional)
 * @param {Date|string} [args.expiryDate]
 * @param {string} [args.numberHash]  keyed hash of the number (numberHash.hashIdNumber)
 * @param {string[]} [args.fileHashes] sha256 of each file (numberHash.hashFile)
 * @param {(query:object) => Promise<any>} [args.findOther]  resolves truthy when another account matches
 */
async function verify({ user, idType, idNumber, files = [], expiryDate = null, numberHash = null, fileHashes = [], findOther = null }) {
  const flags = [];
  for (const file of files.filter(Boolean)) flags.push(...(await checks.checkImageQuality(file)));
  flags.push(...checks.checkNumberFormat(idType, idNumber));
  flags.push(...checks.checkExpiry(expiryDate));
  if (typeof findOther === "function") {
    flags.push(...(await checks.checkDuplicates({ userId: user?._id, numberHash, fileHashes, findOther })));
  }
  if (external.isEnabled()) {
    try {
      const outside = await external.verify({ user, idType, idNumber, files });
      flags.push(...(outside?.flags || []));
    } catch {
      // A provider outage must not block a submission; the officer still reviews it.
    }
  }
  return result(flags);
}

// Replaces the OCR-derived flags in `existingFlags` with fresh ones from a finished OCR run.
function mergeOcrFlags(existingFlags, ocr, { profileName, idNumber, idType } = {}) {
  const kept = (existingFlags || []).filter((flag) => !OCR_FLAGS.has(flag) && flag !== FLAGS.ID_EXPIRED);
  const fresh = checks.checkOcr(ocr, { profileName, idNumber, idType });
  const expiry = checks.checkExpiry(ocr?.extracted?.expiryDate);
  return result([...kept, ...fresh, ...expiry]);
}

module.exports = { verify, mergeOcrFlags, FLAGS, checks };

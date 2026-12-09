// Masking and keyed hashing of government ID numbers.
//
// The hash is an HMAC-SHA256 keyed with a server secret (the "salt"). It is the
// same for the same number on every account, which is what duplicate detection
// needs, but it cannot be reversed or brute-forced without the secret.
// Set GOVERNMENT_ID_HASH_SECRET in production; JWT_SECRET is only a fallback.
const crypto = require("crypto");

// Upper-case, keep letters and digits only: "1234-5678 9012" and "123456789012" match.
const normalizeIdNumber = (value) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

const hashIdNumber = (value) => {
  const normalized = normalizeIdNumber(value);
  if (!normalized) return null;
  const secret = process.env.GOVERNMENT_ID_HASH_SECRET || process.env.JWT_SECRET || "";
  if (!secret) throw new Error("GOVERNMENT_ID_HASH_SECRET is not set");
  return crypto.createHmac("sha256", secret).update(`gov-id:${normalized}`).digest("hex");
};

// "A01-23-456789" -> "•••• 6789". Short numbers keep only their last character.
const maskIdNumber = (value) => {
  const normalized = normalizeIdNumber(value);
  if (!normalized) return null;
  const visible = normalized.length > 4 ? normalized.slice(-4) : normalized.slice(-1);
  return `•••• ${visible}`;
};

const hashFile = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

module.exports = { normalizeIdNumber, hashIdNumber, maskIdNumber, hashFile };

// Free-text profile fields: trimmed, and capped at the same limit the form shows.
//   about               (jobseeker "About you")
//   companyDescription  (employer)
// A value already stored that is over the limit (saved before the limit was
// enforced) is kept as it is, so it never blocks an unrelated save.
const LIMITS = { about: 500, companyDescription: 500 };

const loadStored = async (userId, field) => {
  const User = require("../models/User");
  const query = User.findById(userId);
  const doc = await (typeof query?.select === "function" ? query.select(field) : query);
  const plain = doc && typeof doc.toObject === "function" ? doc.toObject() : doc;
  return String(plain?.[field] ?? "").trim();
};

/**
 * @returns {Promise<{ ok: true, canonical: object } | { ok: false, error: object }>}
 */
const guardProfileText = async (body, userId) => {
  const canonical = {};
  if (!body) return { ok: true, canonical };
  for (const [field, max] of Object.entries(LIMITS)) {
    if (typeof body[field] !== "string") continue;
    const text = body[field].trim();
    if (text.length > max && text !== (await loadStored(userId, field))) {
      return {
        ok: false,
        error: { code: "TEXT_TOO_LONG", message: `Use ${max} characters or fewer.`, field, params: { max } },
      };
    }
    canonical[field] = text;
  }
  return { ok: true, canonical };
};

module.exports = { guardProfileText, PROFILE_TEXT_LIMITS: LIMITS };

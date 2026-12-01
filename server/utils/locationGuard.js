// Server-side authority for every place a user can save on their profile.
// Used by the profile update and onboarding routes, and by job posting.
//
//   - preferred work locations: only real places (PH city/municipality with its
//     province, or a country). Stored as the canonical label.
//   - address parts and free-text places: the address-text rules and the
//     profanity check in utils/placeRules.js.
//   - A value the user did not change is never revalidated, so a legacy value
//     never blocks an unrelated save.
//
// Error shape matches the rest of the API: { code, message, field }.

const raw = require("../data/phPlaces.json");
const rules = require("./placeRules");

const index = rules.buildPlaceIndex(raw);

const PLACE_INVALID = "PLACE_INVALID";
const ADDRESS_PARTS = ["street", "barangay", "municipality", "province", "region"];

const same = (a, b) => rules.plainNormalize(a) === rules.plainNormalize(b);

const asList = (value) => {
  if (Array.isArray(value)) return value;
  if (value === "" || value === null) return [];
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
};

const asObject = (value) => {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
};

const bad = (field, message = rules.PLACE_ERROR, code = PLACE_INVALID) => ({ ok: false, error: { code, message, field } });

/**
 * A capped list of places. Items already stored are kept as they are; every new
 * item must be a real place of the given kind.
 * @param {"local"|"overseas"} kind
 */
const validatePlaceList = (value, kind, { existing = [], max = 3, field } = {}) => {
  const list = asList(value);
  if (!list) return bad(field);
  if (list.length > max) return bad(field, `You can list a maximum of ${max} places.`);
  const known = new Set((existing || []).map((v) => rules.plainNormalize(v)));
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item !== "string") return bad(field);
    const key = rules.plainNormalize(item);
    let label;
    if (known.has(key)) label = item.trim();
    else label = kind === "local" ? rules.findLocalPlace(index, item) : rules.findCountry(index, item);
    if (!label) return bad(field);
    const dedupe = rules.plainNormalize(label);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push(label);
  }
  return { ok: true, value: out };
};

/** A birthplace: a real place, or free text that passes the address-text rules. */
const validateBirthplace = (value, existing, field = "placeOfBirth") => {
  const text = String(value ?? "").trim();
  if (!text) return { ok: true, value: null };
  if (existing && same(text, existing)) return { ok: true, value: text };
  const place = rules.findLocalPlace(index, text) || rules.findCountry(index, text);
  if (place) return { ok: true, value: place };
  const checked = rules.validateAddressText(text, { max: 100, allow: index.allow });
  return checked.ok ? { ok: true, value: checked.value } : bad(field, checked.message);
};

/** A structured address { street, barangay, municipality, province, region }. */
const validateAddress = (value, existing, field) => {
  const obj = asObject(value);
  if (!obj) return bad(field);
  const prev = existing || {};
  const out = {};
  for (const part of ADDRESS_PARTS) {
    const text = obj[part] == null ? "" : String(obj[part]);
    if (existing && text.trim() === String(prev[part] ?? "").trim()) {
      out[part] = text;
      continue;
    }
    const checked = rules.validateAddressText(text, { max: 100, allow: index.allow });
    if (!checked.ok) return bad(`${field}.${part}`, checked.message);
    out[part] = checked.value;
  }
  const muniChanged = !same(out.municipality, prev.municipality ?? "") || !same(out.province, prev.province ?? "");
  if (out.municipality && out.province && muniChanged && !rules.findLocalPlace(index, `${out.municipality}, ${out.province}`)) {
    return bad(`${field}.municipality`);
  }
  return { ok: true, value: { ...obj, ...out } };
};

/** A single free-text line (a postal address string). */
const validateAddressLine = (value, existing, field, max = 200) => {
  const text = String(value ?? "").trim();
  if (!text) return { ok: true, value: "" };
  if (existing && same(text, existing)) return { ok: true, value: text };
  const checked = rules.validateAddressText(text, { max, allow: index.allow });
  return checked.ok ? { ok: true, value: checked.value } : bad(field, checked.message);
};

const validateJobPostingLocation = (value, existing) => {
  const text = String(value ?? "").trim();
  if (existing && text && same(text, existing)) return { ok: true, value: text };
  const checked = rules.validateJobLocation(index, text, { max: 100 });
  return checked.ok ? { ok: true, value: checked.value } : bad("location", checked.message, checked.code === "REQUIRED" ? "REQUIRED" : PLACE_INVALID);
};

/**
 * Checks every location field present in a profile payload (body).
 * @param {object} body - req.body
 * @param {{ profile?: object|null, user?: object|null }} stored - what is saved now
 * @returns {{ ok: true, canonical: object } | { ok: false, error: object }}
 */
const guardProfileLocations = (body, stored = {}) => {
  const profile = stored.profile || {};
  const user = stored.user || {};
  const canonical = {};
  const run = (result, key) => {
    if (!result.ok) return result;
    canonical[key] = result.value;
    return null;
  };

  const steps = [];
  if (body.preferredWorkLocationLocal !== undefined) {
    steps.push(() =>
      run(
        validatePlaceList(body.preferredWorkLocationLocal, "local", {
          existing: profile.preferredWorkLocationLocal,
          field: "preferredWorkLocationLocal",
        }),
        "preferredWorkLocationLocal"
      )
    );
  }
  if (body.preferredWorkLocationOverseas !== undefined) {
    steps.push(() =>
      run(
        validatePlaceList(body.preferredWorkLocationOverseas, "overseas", {
          existing: profile.preferredWorkLocationOverseas,
          field: "preferredWorkLocationOverseas",
        }),
        "preferredWorkLocationOverseas"
      )
    );
  }
  if (body.placeOfBirth !== undefined) {
    steps.push(() => run(validateBirthplace(body.placeOfBirth, profile.placeOfBirth), "placeOfBirth"));
  }
  for (const field of ["presentAddress", "permanentAddress"]) {
    if (body[field] !== undefined && asObject(body[field])) {
      steps.push(() => run(validateAddress(body[field], profile[field], field), field));
    }
  }
  if (body.businessAddressStructured !== undefined && asObject(body.businessAddressStructured)) {
    steps.push(() =>
      run(validateAddress(body.businessAddressStructured, profile.businessAddress, "businessAddressStructured"), "businessAddressStructured")
    );
  }
  for (const field of ["address", "businessAddress"]) {
    if (typeof body[field] === "string") {
      steps.push(() => run(validateAddressLine(body[field], user[field], field), field));
    }
  }

  for (const step of steps) {
    const failure = step();
    if (failure) return failure;
  }
  return { ok: true, canonical };
};

/**
 * guardProfileLocations for a signed-in user: reads what is stored only when the
 * payload actually carries a location field.
 */
const LOCATION_FIELDS = [
  "preferredWorkLocationLocal", "preferredWorkLocationOverseas", "placeOfBirth", "presentAddress", "permanentAddress",
  "businessAddressStructured", "address", "businessAddress",
];
const guardUserLocations = async (body, userId, role) => {
  if (!body || !LOCATION_FIELDS.some((f) => body[f] !== undefined)) return { ok: true, canonical: {} };
  const User = require("../models/User");
  const Model = require(role === "employer" ? "../models/EmployerProfile" : "../models/JobseekerProfile");
  const plain = (query) => (typeof query?.lean === "function" ? query.lean() : query);
  const userQuery = User.findById(userId);
  const [profile, user] = await Promise.all([
    plain(Model.findOne({ userId })),
    plain(typeof userQuery?.select === "function" ? userQuery.select("address businessAddress") : userQuery),
  ]);
  return guardProfileLocations(body, { profile, user });
};

module.exports = {
  PLACE_INVALID,
  guardUserLocations,
  placeIndex: index,
  validatePlaceList,
  validateBirthplace,
  validateAddress,
  validateAddressLine,
  validateJobPostingLocation,
  guardProfileLocations,
};

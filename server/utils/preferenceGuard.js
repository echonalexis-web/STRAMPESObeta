// Server-side authority for the two multi-select job preferences a jobseeker
// can save (onboarding and Edit profile):
//   preferredJobTypes   values of the active "jobType" catalog (falls back to data/jobTypes.js)
//   preferredWorkNature Onsite | Remote | Hybrid
// Values are trimmed and de-duplicated; an unknown value is a 400. A value
// that is already stored is kept, so a legacy value never blocks an unrelated save.
// (The profile writes use findOneAndUpdate without validators, so this check is
// what actually enforces the enums.)
const { getActiveValues } = require("../services/systemOptionService");
const VALID_JOB_TYPES = require("../data/jobTypes");

const WORK_NATURE_VALUES = ["Onsite", "Remote", "Hybrid"];
const FIELDS = ["preferredJobTypes", "preferredWorkNature"];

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

const allowedValues = async (field) => {
  if (field === "preferredWorkNature") return new Set(WORK_NATURE_VALUES);
  let active;
  try {
    active = await getActiveValues("jobType");
  } catch {
    active = null;
  }
  return active && active.size ? active : new Set(VALID_JOB_TYPES);
};

const bad = (field) => ({ ok: false, error: { code: "ENUM_INVALID", message: "That choice is not allowed.", field } });

const loadStored = async (userId, field) => {
  const JobseekerProfile = require("../models/JobseekerProfile");
  const query = JobseekerProfile.findOne({ userId });
  const doc = await (typeof query?.select === "function" ? query.select(field) : query);
  const plain = doc && typeof doc.toObject === "function" ? doc.toObject() : doc;
  return Array.isArray(plain?.[field]) ? plain[field] : [];
};

/**
 * @returns {Promise<{ ok: true, canonical: object } | { ok: false, error: object }>}
 */
const guardPreferences = async (body, userId, role) => {
  const canonical = {};
  if (role !== "jobseeker" || !body) return { ok: true, canonical };
  for (const field of FIELDS) {
    if (body[field] === undefined) continue;
    const list = asList(body[field]);
    if (!list || list.some((v) => typeof v !== "string")) return bad(field);
    const cleaned = [...new Set(list.map((v) => v.trim()).filter(Boolean))];
    const allowed = await allowedValues(field);
    const unknown = cleaned.filter((v) => !allowed.has(v));
    if (unknown.length) {
      const stored = new Set(await loadStored(userId, field));
      if (unknown.some((v) => !stored.has(v))) return bad(field);
    }
    canonical[field] = cleaned;
  }
  return { ok: true, canonical };
};

module.exports = { guardPreferences, WORK_NATURE_VALUES };

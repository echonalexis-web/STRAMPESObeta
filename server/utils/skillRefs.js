// Ties stored skills to the shared catalog (utils/skillCatalog.js).
//
//  Job postings keep their item shape { type, value, optional, order, group? }. value stays the display label
//  (the catalog label when the skill is in the catalog) and two fields are added:
//    skillId   catalog id, or "custom:<normalized label>" for anything typed that is not in the catalog
//    custom    true for those custom entries
//  Jobseeker profiles keep `skills` (display labels, so every old reader works) and add `skillIds`
//  (same order and length: one id per label). Custom skills are kept as custom entries.
//
// Every function here is pure and idempotent: running it on its own output changes nothing. They are used by the
// save paths, by the read-time fallback (matching and API responses) and by scripts/migrateSkillRefs.js.

const { resolveSkill, resolveAll, entryForNsrp } = require("./skillCatalog");

const SKILL_TYPES = ["skill", "other", ""];
const DOCUMENT_TYPES = ["certification", "license"];

const typeOf = (q) => String(q?.type ?? "").trim().toLowerCase();

const categoriesFor = (q) => {
  if (SKILL_TYPES.includes(typeOf(q))) return ["personal"];
  if (q?.group === "tesda") return ["tesda"];
  if (q?.group === "clearance") return ["clearance"];
  return ["tesda", "clearance"];
};

// One job qualification -> the same item with skillId (and custom) set. Education and experience items,
// and anything without text, are returned untouched.
const stampQualification = (q) => {
  if (!q || typeof q !== "object") return q;
  const type = typeOf(q);
  if (!SKILL_TYPES.includes(type) && !DOCUMENT_TYPES.includes(type)) return q;
  const hit = resolveSkill({ id: q.skillId, label: q.value }, { categories: categoriesFor(q) });
  if (!hit) return q;
  const { custom: _drop, ...rest } = q;
  return { ...rest, value: hit.label, skillId: hit.id, ...(hit.custom ? { custom: true } : {}) };
};

const stampQualifications = (list) => (Array.isArray(list) ? list.map(stampQualification) : list);

// A profile's skills: labels (any old string, an id, or a mix) -> { skills, skillIds }, deduplicated by id.
const migrateProfileSkills = (profile = {}) => {
  const hits = resolveAll([...(Array.isArray(profile.skillIds) ? profile.skillIds : []), ...(Array.isArray(profile.skills) ? profile.skills : [])], { categories: ["personal"] });
  // `skills` is the source of truth for order; ids that only exist in skillIds are appended.
  const fromLabels = resolveAll(Array.isArray(profile.skills) ? profile.skills : [], { categories: ["personal"] });
  const seen = new Set(fromLabels.map((hit) => hit.id));
  const extra = hits.filter((hit) => !seen.has(hit.id));
  const all = [...fromLabels, ...extra];
  return { skills: all.map((hit) => hit.label), skillIds: all.map((hit) => hit.id) };
};

// Every skill a seeker holds, for matching: skills, skillIds, the NSRP "21st century" and "technical" picks and
// the technical "Others" text. Returns a Map of id -> display label (custom entries by normalized key).
const seekerSkillMap = (profile = {}, user = {}) => {
  const found = new Map();
  const put = (hit) => {
    if (hit && !found.has(hit.id)) found.set(hit.id, hit.label);
  };
  resolveAll(profile.skillIds).forEach(put);
  resolveAll(profile.skills).forEach(put);
  resolveAll(user.skills).forEach(put);
  (Array.isArray(profile.twentyFirstCenturySkills) ? profile.twentyFirstCenturySkills : []).forEach((label) => {
    const entry = entryForNsrp("twentyFirstCentury", label);
    put(entry ? { id: entry.id, label: entry.label } : resolveSkill(label));
  });
  (Array.isArray(profile.technicalSkillsInformal) ? profile.technicalSkillsInformal : []).forEach((label) => {
    if (label === "Others") return;
    const entry = entryForNsrp("technicalInformal", label);
    put(entry ? { id: entry.id, label: entry.label } : resolveSkill(label));
  });
  String(profile.technicalSkillsOther || "").split(/[,;\n]+/).forEach((text) => put(resolveSkill(text)));
  return found;
};

const seekerSkillKeys = (profile, user) => new Set(seekerSkillMap(profile, user).keys());
const seekerSkillLabels = (profile, user) => [...seekerSkillMap(profile, user).values()];

// The catalog reference of one job qualification: { id, label, custom }, or null for items that are not
// skills or documents (education, experience) or have no text.
const qualificationRef = (q) => {
  const type = typeOf(q);
  if (!SKILL_TYPES.includes(type) && !DOCUMENT_TYPES.includes(type)) return null;
  return resolveSkill({ id: q?.skillId, label: q?.value }, { categories: categoriesFor(q) });
};

// Ids of a seeker's credentials (licenses, eligibilities, trainings), where their name is in the catalog or custom.
const credentialKeys = (names) => new Set(resolveAll(names, { categories: ["tesda", "clearance"] }).map((hit) => hit.id));

module.exports = { stampQualification, stampQualifications, migrateProfileSkills, seekerSkillMap, seekerSkillKeys, seekerSkillLabels, qualificationRef, credentialKeys };

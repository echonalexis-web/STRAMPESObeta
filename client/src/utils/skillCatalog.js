// Client side of the shared skills catalog (data in ../data/skillCatalog.js, generated from the server's
// copy). The normalization and lookup rules mirror server/utils/skillCatalog.js: keep both in sync
// (utils/skillCatalog.test.js checks they agree on the shipped catalog).
//
//   entry   { id, label, category: "personal" | "tesda" | "clearance", group, aliases[], active, qualType?, nsrp? }
//   custom  { id: "custom:<normalized label>", label, custom: true }

import { SKILL_CATALOG } from "../data/skillCatalog.js";

export const CUSTOM_PREFIX = "custom:";

export const normalizeSkillLabel = (label) =>
  String(label ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

const tidyLabel = (label) => String(label ?? "").replace(/\s+/g, " ").trim();
export const customId = (label) => `${CUSTOM_PREFIX}${normalizeSkillLabel(label)}`;

let index = null;
const getIndex = () => {
  if (index) return index;
  const byId = new Map();
  const byText = new Map();
  SKILL_CATALOG.forEach((entry) => {
    byId.set(entry.id, entry);
    [entry.label, ...(entry.aliases || [])].forEach((text) => {
      const n = normalizeSkillLabel(text);
      const list = byText.get(n) || [];
      if (!list.includes(entry)) list.push(entry);
      byText.set(n, list);
    });
  });
  index = { byId, byText };
  return index;
};

// input: a catalog id, "custom:<key>", a label, or { id | skillId, label | value | text }.
// opts.categories narrows label matching. Returns { id, label, custom, entry } or null for blank input.
export const resolveSkill = (input, opts = {}) => {
  const { byId, byText } = getIndex();
  const allowed = Array.isArray(opts.categories) && opts.categories.length ? opts.categories : null;
  const fits = (entry) => entry.active !== false && (!allowed || allowed.includes(entry.category));

  let id = null;
  let text = "";
  if (input && typeof input === "object") {
    id = String(input.id ?? input.skillId ?? "").trim() || null;
    text = tidyLabel(input.label ?? input.value ?? input.text ?? "");
  } else {
    text = tidyLabel(input);
  }

  const idCandidate = id || (byId.has(text) || text.startsWith(CUSTOM_PREFIX) ? text : null);
  if (idCandidate) {
    const entry = byId.get(idCandidate);
    if (entry && fits(entry)) return { id: entry.id, label: entry.label, custom: false, entry };
    if (idCandidate.startsWith(CUSTOM_PREFIX)) {
      const key = idCandidate.slice(CUSTOM_PREFIX.length);
      if (key) {
        const hit = (byText.get(key) || []).find(fits);
        if (hit) return { id: hit.id, label: hit.label, custom: false, entry: hit };
        return { id: idCandidate, label: text && !text.startsWith(CUSTOM_PREFIX) ? text : key, custom: true, entry: null };
      }
    }
  }
  if (!text || normalizeSkillLabel(text) === "") return null;
  const hit = (byText.get(normalizeSkillLabel(text)) || []).find(fits);
  if (hit) return { id: hit.id, label: hit.label, custom: false, entry: hit };
  return { id: customId(text), label: text, custom: true, entry: null };
};

// The catalog's label for a typed or stored skill ("team work" -> "Teamwork"); unknown text stays as typed.
export const canonicalSkillLabel = (input, opts) => resolveSkill(input, opts)?.label || tidyLabel(input);

// Suggestions as the catalog words them, without repeats ("Team Work" and "Teamwork" are one skill).
export const canonicalList = (labels, opts = { categories: ["personal"] }) => {
  const seen = new Set();
  const out = [];
  (Array.isArray(labels) ? labels : []).forEach((label) => {
    const hit = resolveSkill(label, opts);
    if (!hit || seen.has(hit.id)) return;
    seen.add(hit.id);
    out.push(hit.label);
  });
  return out;
};

// True when two skill texts are the same skill (same catalog id, or the same custom text).
export const sameSkill = (a, b, opts = { categories: ["personal"] }) => {
  const left = resolveSkill(a, opts);
  const right = resolveSkill(b, opts);
  return Boolean(left && right && left.id === right.id);
};

// The employer form's three pickers read their options from the catalog.
const SECTION_FILTER = {
  skills: (entry) => entry.category === "personal",
  tesda: (entry) => entry.category === "tesda",
  clearances: (entry) => entry.category === "clearance",
};
export const SECTION_CATEGORIES = { skills: ["personal"], tesda: ["tesda"], clearances: ["clearance"] };
const GROUP_HINT = { "21st century": "21st century skills", "technical/trade": "Technical / trade skills" };

// Picker items { value, type, skillId, hint? } for "skills" | "tesda" | "clearances".
export const catalogItemsFor = (sectionId) =>
  SKILL_CATALOG.filter((entry) => entry.active !== false && SECTION_FILTER[sectionId](entry)).map((entry) => ({
    value: entry.label,
    type: entry.category === "personal" ? "skill" : entry.qualType || "certification",
    skillId: entry.id,
    ...(entry.category === "personal" ? { hint: GROUP_HINT[entry.group] || "" } : {}),
  }));

// The NSRP Form 1 fixed lists ("twentyFirstCentury" | "technicalInformal"), in form order. `value` is the form's own
// wording (what the server accepts and the PDF prints); `label` is the catalog wording shown on screen.
export const nsrpOptionsFor = (list) =>
  SKILL_CATALOG.filter((entry) => entry.nsrp?.list === list)
    .sort((a, b) => a.nsrp.order - b.nsrp.order)
    .map((entry) => ({ value: entry.nsrp.label, label: entry.label, skillId: entry.id }));

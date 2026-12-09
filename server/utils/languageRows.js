// Language / dialect proficiency rows. English and Filipino stay fixed in
// languageProficiency; every other language is a row { name, read, write, speak, understand }
// in JobseekerProfile.otherLanguages (the Work Background step is the only place it is asked).
// Mirrored client-side in client/src/utils/languageProficiency.js: keep both in sync.
//
// Old fields stay readable and are kept in step on save:
//   languageProficiency.Others / languageOthersLabel   union of the added rows / their names
//   dialects / dialectOther                            DERIVED: added rows with Speak ticked
// so the NSRP export, the matcher and old clients keep working.

const FIXED_LANGUAGES = ["English", "Filipino"];
const SKILL_KEYS = ["read", "write", "speak", "understand"];
const NSRP_DIALECTS = ["Tagalog", "Ilocano", "Ilonggo", "Bikol"];
const MAX_LANGUAGE_NAME = 60;
const MAX_ROWS = 20;

const tidyName = (name) => String(name ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LANGUAGE_NAME);
const languageKey = (name) => tidyName(name).toLowerCase();
const emptyRow = () => ({ read: false, write: false, speak: false, understand: false });

// Rows as saved: trimmed names, no blanks, no English/Filipino, no case-insensitive duplicates.
const cleanOtherLanguages = (rows) => {
  const seen = new Set(FIXED_LANGUAGES.map(languageKey));
  const out = [];
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    if (!row || typeof row !== "object") return;
    const name = tidyName(row.name);
    const key = languageKey(name);
    if (!name || seen.has(key) || out.length >= MAX_ROWS) return;
    seen.add(key);
    out.push({ name, read: row.read === true, write: row.write === true, speak: row.speak === true, understand: row.understand === true });
  });
  return out;
};

// ASSUMPTION: a dialect saved from the old Step 6 "Dialects spoken" list only says the person
// speaks it, so it becomes a row with Speak and Understand ticked (never Read or Write).
// Merging into an existing row only ticks those two boxes; it never unticks anything.
const mergeSpeakUnderstand = (rows, name) => {
  const key = languageKey(name);
  if (!key || FIXED_LANGUAGES.some((fixed) => languageKey(fixed) === key)) return rows;
  const at = rows.findIndex((row) => languageKey(row.name) === key);
  if (at === -1) return [...rows, { name: tidyName(name), ...emptyRow(), speak: true, understand: true }];
  return rows.map((row, i) => (i === at ? { ...row, speak: true, understand: true } : row));
};

const splitDialectOther = (text) => String(text ?? "").split(/[,;/]+/).map(tidyName).filter(Boolean);

// otherLanguages already an array: saved by the new form, used as is (so the migration is
// idempotent and an untick is never undone). Otherwise fold the old "Others" row and the
// old dialects lists into rows. `profile` may be a plain object or a lean document.
const migrateLegacyLanguages = (profile = {}) => {
  if (Array.isArray(profile.otherLanguages)) return cleanOtherLanguages(profile.otherLanguages);
  let rows = [];
  const legacy = profile.languageProficiency?.Others;
  const label = tidyName(profile.languageOthersLabel);
  if (label || SKILL_KEYS.some((key) => legacy?.[key])) {
    rows = cleanOtherLanguages([{ name: label || "Other", ...emptyRow(), ...(legacy || {}) }]);
  }
  (Array.isArray(profile.dialects) ? profile.dialects : []).forEach((dialect) => {
    if (dialect === "Others") splitDialectOther(profile.dialectOther).forEach((name) => { rows = mergeSpeakUnderstand(rows, name); });
    else rows = mergeSpeakUnderstand(rows, dialect);
  });
  return rows;
};

// Old "dialects spoken" fields derived from the rows (rows with Speak ticked).
const deriveDialects = (rows) => {
  const dialects = [];
  const others = [];
  cleanOtherLanguages(rows).filter((row) => row.speak).forEach((row) => {
    const known = NSRP_DIALECTS.find((dialect) => languageKey(dialect) === languageKey(row.name));
    if (known) dialects.push(known);
    else others.push(row.name);
  });
  if (others.length) dialects.push("Others");
  return { dialects, dialectOther: others.join(", ").slice(0, 100) };
};

// languageProficiency.Others / languageOthersLabel kept in step for old readers.
const legacyOthersFromRows = (rows) => {
  const clean = cleanOtherLanguages(rows);
  const merged = emptyRow();
  clean.forEach((row) => SKILL_KEYS.forEach((key) => { if (row[key]) merged[key] = true; }));
  return { Others: merged, languageOthersLabel: clean.map((row) => row.name).join(", ") || null };
};

module.exports = {
  FIXED_LANGUAGES,
  languageKey,
  cleanOtherLanguages,
  migrateLegacyLanguages,
  deriveDialects,
  legacyOthersFromRows,
};

// Pure helpers for the Language / Dialect Proficiency table. The stored shape is
// unchanged: { English|Filipino|Others: { read, write, speak, understand } }.

export const LANGUAGE_ROWS = ["English", "Filipino", "Others"];
export const LANGUAGE_SKILL_KEYS = ["read", "write", "speak", "understand"];

export const emptyLanguageRow = () => ({ read: false, write: false, speak: false, understand: false });

// "all" when every skill is ticked, "none" when no skill is ticked, else "some".
export const rowState = (row) => {
  const ticked = LANGUAGE_SKILL_KEYS.filter((key) => Boolean(row?.[key])).length;
  if (ticked === LANGUAGE_SKILL_KEYS.length) return "all";
  return ticked === 0 ? "none" : "some";
};

// Ticks (or clears) all four skills of one language. Returns a new object.
export const setRow = (value, language, checked) => ({
  ...value,
  [language]: {
    ...emptyLanguageRow(),
    ...LANGUAGE_SKILL_KEYS.reduce((row, key) => ({ ...row, [key]: Boolean(checked) }), {}),
  },
});

// Flips one skill of one language. Returns a new object.
export const toggleSkill = (value, language, skillKey) => ({
  ...value,
  [language]: { ...emptyLanguageRow(), ...(value?.[language] || {}), [skillKey]: !value?.[language]?.[skillKey] },
});

// A click on the "All" box: when it is not fully ticked (none or some) it ticks
// everything; when it is fully ticked it clears everything.
export const nextAllChecked = (row) => rowState(row) !== "all";

// ---------------------------------------------------------------------------
// Added languages and dialects (Work Background step, the single source of truth).
// English and Filipino stay fixed rows in languageProficiency. Every other language
// is a row { name, read, write, speak, understand } in `otherLanguages`. Mirrored
// server-side in server/utils/languageRows.js: keep both in sync.
// ---------------------------------------------------------------------------

export const FIXED_LANGUAGES = ["English", "Filipino"];
// Common dialects offered by the "Add language or dialect" select (the form's own dialect list).
export const COMMON_LANGUAGE_OPTIONS = ["Tagalog", "Ilocano", "Ilonggo", "Bikol"];
export const MAX_LANGUAGE_NAME = 60;
// The NSRP dialect list; any other name is exported under "Others".
const NSRP_DIALECTS = ["Tagalog", "Ilocano", "Ilonggo", "Bikol"];

const asRows = (rows) => (Array.isArray(rows) ? rows : []);
const tidyName = (name) => String(name ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LANGUAGE_NAME);
export const languageKey = (name) => tidyName(name).toLowerCase();

export const emptyOtherLanguage = (name = "") => ({ name: tidyName(name), ...emptyLanguageRow() });

// Rows as stored/typed: trimmed names, no blanks, no English/Filipino, no case-insensitive duplicates.
export const cleanOtherLanguages = (rows) => {
  const seen = new Set(FIXED_LANGUAGES.map(languageKey));
  const out = [];
  asRows(rows).forEach((row) => {
    const name = tidyName(row?.name);
    const key = languageKey(name);
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push({
      name,
      read: Boolean(row.read),
      write: Boolean(row.write),
      speak: Boolean(row.speak),
      understand: Boolean(row.understand),
    });
  });
  return out;
};

// Adds a row for `name` unless it is blank, English/Filipino or already listed.
export const addOtherLanguage = (rows, name) => {
  const clean = cleanOtherLanguages(rows);
  const tidy = tidyName(name);
  if (!tidy || clean.some((row) => languageKey(row.name) === languageKey(tidy))) return clean;
  if (FIXED_LANGUAGES.some((fixed) => languageKey(fixed) === languageKey(tidy))) return clean;
  return [...clean, emptyOtherLanguage(tidy)];
};

export const removeOtherLanguage = (rows, index) => asRows(rows).filter((_, i) => i !== index);

export const toggleOtherSkill = (rows, index, skillKey) =>
  asRows(rows).map((row, i) => (i === index ? { ...row, [skillKey]: !row[skillKey] } : row));

// The "All" box of an added row: ticks or clears the four abilities.
export const setOtherAll = (rows, index, checked) =>
  asRows(rows).map((row, i) =>
    i === index ? { ...row, ...LANGUAGE_SKILL_KEYS.reduce((acc, key) => ({ ...acc, [key]: Boolean(checked) }), {}) } : row
  );

// Options of the select that are not yet in the table (case-insensitive).
export const availableLanguageOptions = (rows) => {
  const taken = new Set(asRows(rows).map((row) => languageKey(row?.name)));
  return COMMON_LANGUAGE_OPTIONS.filter((option) => !taken.has(languageKey(option)));
};

// ASSUMPTION: a dialect saved from the old Step 6 "Dialects spoken" list only says the person
// speaks it, so it becomes a row with Speak and Understand ticked (never Read or Write).
// Merging into an existing row only ticks those two boxes; it never unticks anything.
const mergeSpeakUnderstand = (rows, name) => {
  const key = languageKey(name);
  if (!key || FIXED_LANGUAGES.some((fixed) => languageKey(fixed) === key)) return rows;
  const at = rows.findIndex((row) => languageKey(row.name) === key);
  if (at === -1) return [...rows, { ...emptyOtherLanguage(name), speak: true, understand: true }];
  return rows.map((row, i) => (i === at ? { ...row, speak: true, understand: true } : row));
};

const splitDialectOther = (text) =>
  String(text ?? "").split(/[,;\/]+/).map(tidyName).filter(Boolean);

// Builds the added-language rows for a form or profile.
//  - `otherLanguages` already an array: it was saved by the new form, so it is used as is
//    (legacy fields are ignored; this keeps the migration idempotent).
//  - otherwise: the old "Others" language row (with languageOthersLabel) and the old
//    dialects/dialectOther lists are folded in, case-insensitively, without duplicates.
export const migrateLegacyLanguages = (source = {}) => {
  if (Array.isArray(source.otherLanguages)) return cleanOtherLanguages(source.otherLanguages);
  let rows = [];
  const legacy = source.languageProficiency?.Others;
  const label = tidyName(source.languageOthersLabel);
  if (label || LANGUAGE_SKILL_KEYS.some((key) => legacy?.[key])) {
    rows = cleanOtherLanguages([{ name: label || "Other", ...emptyLanguageRow(), ...(legacy || {}) }]);
  }
  asRows(source.dialects).forEach((dialect) => {
    if (dialect === "Others") splitDialectOther(source.dialectOther).forEach((name) => { rows = mergeSpeakUnderstand(rows, name); });
    else rows = mergeSpeakUnderstand(rows, dialect);
  });
  return rows;
};

// The old "dialects spoken" fields, DERIVED from the table: rows other than English and
// Filipino with Speak ticked. Names on the NSRP list map to it; the rest become "Others" + text.
export const deriveDialects = (rows) => {
  const speaking = cleanOtherLanguages(rows).filter((row) => row.speak);
  const dialects = [];
  const others = [];
  speaking.forEach((row) => {
    const known = NSRP_DIALECTS.find((dialect) => languageKey(dialect) === languageKey(row.name));
    if (known) dialects.push(known);
    else others.push(row.name);
  });
  if (others.length) dialects.push("Others");
  return { dialects, dialectOther: others.join(", ").slice(0, 100) };
};

import test from "node:test";
import assert from "node:assert/strict";
import {
  LANGUAGE_ROWS,
  emptyLanguageRow,
  rowState,
  setRow,
  toggleSkill,
  nextAllChecked,
} from "./languageProficiency.js";

const empty = () => ({ English: emptyLanguageRow(), Filipino: emptyLanguageRow(), Others: emptyLanguageRow() });

test("defaults are all unticked and the stored shape has the three rows", () => {
  assert.deepEqual(LANGUAGE_ROWS, ["English", "Filipino", "Others"]);
  assert.deepEqual(emptyLanguageRow(), { read: false, write: false, speak: false, understand: false });
});

test("rowState: none, some, all", () => {
  assert.equal(rowState(emptyLanguageRow()), "none");
  assert.equal(rowState({ read: true, write: false, speak: false, understand: false }), "some");
  assert.equal(rowState({ read: true, write: true, speak: true, understand: false }), "some");
  assert.equal(rowState({ read: true, write: true, speak: true, understand: true }), "all");
  assert.equal(rowState(undefined), "none");
});

test("setRow ticks or clears all four skills of one language only", () => {
  const ticked = setRow(empty(), "English", true);
  assert.deepEqual(ticked.English, { read: true, write: true, speak: true, understand: true });
  assert.deepEqual(ticked.Filipino, emptyLanguageRow());
  const cleared = setRow(ticked, "English", false);
  assert.deepEqual(cleared.English, emptyLanguageRow());
});

test("toggleSkill flips one box and keeps the rest", () => {
  const once = toggleSkill(empty(), "Filipino", "speak");
  assert.deepEqual(once.Filipino, { read: false, write: false, speak: true, understand: false });
  const twice = toggleSkill(once, "Filipino", "speak");
  assert.deepEqual(twice.Filipino, emptyLanguageRow());
});

test("clicking All: none and some tick everything, all clears everything", () => {
  assert.equal(nextAllChecked(emptyLanguageRow()), true);
  assert.equal(nextAllChecked({ read: true, write: false, speak: false, understand: false }), true);
  assert.equal(nextAllChecked({ read: true, write: true, speak: true, understand: true }), false);
});

test("a row that was ticked through All is stored as ordinary flags (shape unchanged)", () => {
  const value = setRow(empty(), "Others", true);
  assert.deepEqual(Object.keys(value), ["English", "Filipino", "Others"]);
  assert.deepEqual(Object.keys(value.Others).sort(), ["read", "speak", "understand", "write"]);
});

// --- Added languages and dialects (client mirror of server/utils/languageRows.js) ---
import {
  COMMON_LANGUAGE_OPTIONS,
  addOtherLanguage,
  availableLanguageOptions,
  cleanOtherLanguages,
  deriveDialects,
  migrateLegacyLanguages,
  removeOtherLanguage,
  setOtherAll,
  toggleOtherSkill,
} from "./languageProficiency.js";

const row = (name, flags = {}) => ({ name, read: false, write: false, speak: false, understand: false, ...flags });

test("old dialects become Speak + Understand rows, merged case-insensitively with the old Others row", () => {
  const rows = migrateLegacyLanguages({
    languageProficiency: { Others: { read: true, write: false, speak: false, understand: false } },
    languageOthersLabel: "tagalog",
    dialects: ["Tagalog", "Others"],
    dialectOther: "Waray",
  });
  assert.deepEqual(rows, [row("tagalog", { read: true, speak: true, understand: true }), row("Waray", { speak: true, understand: true })]);
});

test("a form that already has rows is not migrated again", () => {
  const saved = [row("Tagalog", { speak: true })];
  assert.deepEqual(migrateLegacyLanguages({ otherLanguages: saved, dialects: ["Tagalog"] }), saved);
});

test("dialects are derived from rows with Speak ticked", () => {
  const rows = [row("Tagalog", { speak: true }), row("Japanese", { read: true }), row("Waray", { speak: true })];
  assert.deepEqual(deriveDialects(rows), { dialects: ["Tagalog", "Others"], dialectOther: "Waray" });
});

test("the add control hides options already in the table and refuses duplicates and fixed languages", () => {
  assert.deepEqual(availableLanguageOptions([row("tagalog")]), COMMON_LANGUAGE_OPTIONS.filter((o) => o !== "Tagalog"));
  const once = addOtherLanguage([], "Waray");
  assert.deepEqual(addOtherLanguage(once, " waray "), once);
  assert.deepEqual(addOtherLanguage(once, "english"), once);
  assert.deepEqual(removeOtherLanguage(once, 0), []);
});

test("All toggles the four abilities of an added row and unticking one clears All", () => {
  const ticked = setOtherAll([row("Waray")], 0, true);
  assert.equal(rowState(ticked[0]), "all");
  const after = toggleOtherSkill(ticked, 0, "write");
  assert.equal(rowState(after[0]), "some");
  assert.equal(after[0].read, true);
  assert.deepEqual(cleanOtherLanguages([row(" Waray ", { read: true }), row("waray")]), [row("Waray", { read: true })]);
});

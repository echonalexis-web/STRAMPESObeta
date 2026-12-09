// (4) Dialects (old Step 6 field) -> language rows, and the derived "dialects spoken" field.
const {
  cleanOtherLanguages,
  migrateLegacyLanguages,
  deriveDialects,
  legacyOthersFromRows,
} = require("../utils/languageRows");

const row = (name, flags = {}) => ({ name, read: false, write: false, speak: false, understand: false, ...flags });

describe("migrateLegacyLanguages", () => {
  test("saved dialects become rows with Speak and Understand ticked (assumption)", () => {
    expect(migrateLegacyLanguages({ dialects: ["Tagalog", "Bikol"] })).toEqual([
      row("Tagalog", { speak: true, understand: true }),
      row("Bikol", { speak: true, understand: true }),
    ]);
  });

  test("'Others' dialect text becomes one row per name; the old Others language row is kept first", () => {
    const rows = migrateLegacyLanguages({
      languageProficiency: { English: { read: true }, Others: { read: true, write: true, speak: false, understand: false } },
      languageOthersLabel: "Japanese",
      dialects: ["Ilocano", "Others"],
      dialectOther: "Waray, Cebuano",
    });
    expect(rows).toEqual([
      row("Japanese", { read: true, write: true }),
      row("Ilocano", { speak: true, understand: true }),
      row("Waray", { speak: true, understand: true }),
      row("Cebuano", { speak: true, understand: true }),
    ]);
  });

  test("merges case-insensitively with an existing row: only Speak and Understand are ticked, nothing is unticked, no duplicate", () => {
    const rows = migrateLegacyLanguages({
      languageProficiency: { Others: { read: true, write: false, speak: false, understand: false } },
      languageOthersLabel: "tagalog",
      dialects: ["Tagalog"],
    });
    expect(rows).toEqual([row("tagalog", { read: true, speak: true, understand: true })]);
  });

  test("English and Filipino are never added as rows", () => {
    expect(migrateLegacyLanguages({ dialects: ["Others"], dialectOther: "english, Filipino, Waray" })).toEqual([
      row("Waray", { speak: true, understand: true }),
    ]);
  });

  test("a profile that already has rows keeps them as they are, so migrating twice changes nothing (an untick is not undone)", () => {
    const saved = [row("Tagalog", { speak: true })]; // Understand deliberately unticked
    const profile = { otherLanguages: saved, dialects: ["Tagalog"] };
    expect(migrateLegacyLanguages(profile)).toEqual(saved);
    expect(migrateLegacyLanguages({ ...profile, otherLanguages: migrateLegacyLanguages(profile) })).toEqual(saved);
    expect(migrateLegacyLanguages({ otherLanguages: [] })).toEqual([]);
  });
});

describe("deriveDialects", () => {
  test("lists rows other than English/Filipino that have Speak ticked; names off the form's list become Others + text", () => {
    const rows = [
      row("Tagalog", { speak: true }),
      row("Japanese", { read: true }), // no Speak: not a dialect spoken
      row("Waray", { speak: true, understand: true }),
      row("ilonggo", { speak: true }),
      row("Hiligaynon", { speak: true }),
    ];
    expect(deriveDialects(rows)).toEqual({ dialects: ["Tagalog", "Ilonggo", "Others"], dialectOther: "Waray, Hiligaynon" });
  });

  test("is empty when nobody speaks an added language", () => {
    expect(deriveDialects([])).toEqual({ dialects: [], dialectOther: "" });
    expect(deriveDialects([row("Tagalog", { read: true })])).toEqual({ dialects: [], dialectOther: "" });
  });

  test("migrating dialects and deriving them again gives the same dialects back", () => {
    const rows = migrateLegacyLanguages({ dialects: ["Tagalog", "Others"], dialectOther: "Waray" });
    expect(deriveDialects(rows)).toEqual({ dialects: ["Tagalog", "Others"], dialectOther: "Waray" });
  });
});

describe("saving rows", () => {
  test("rows are cleaned (trimmed, no blanks, no duplicates, no English/Filipino) and the old Others row follows them", () => {
    const rows = cleanOtherLanguages([row(" Tagalog ", { speak: true }), row("TAGALOG", { read: true }), row(""), row("English"), row("Waray", { read: true })]);
    expect(rows).toEqual([row("Tagalog", { speak: true }), row("Waray", { read: true })]);
    expect(legacyOthersFromRows(rows)).toEqual({
      Others: { read: true, write: false, speak: true, understand: false },
      languageOthersLabel: "Tagalog, Waray",
    });
    expect(legacyOthersFromRows([])).toEqual({ Others: { read: false, write: false, speak: false, understand: false }, languageOthersLabel: null });
  });
});

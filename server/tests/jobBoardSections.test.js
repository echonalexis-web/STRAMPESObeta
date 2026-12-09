// Sectioning and ranking behind Browse Jobs (services/jobBoardSections.js).

const { buildSections, sectionOf, SECTION_KEYS } = require("../services/jobBoardSections");

const PREFS = ["Retail & Wholesale"];

// met/total must-haves -> checklistMatch like computeChecklistMatch returns.
const job = (id, { industry = "Others", met = 3, total = 3, createdAt = "2026-12-01T00:00:00Z" } = {}) => ({
  _id: id,
  industry: [industry],
  createdAt,
  checklistMatch: { totalMustHaves: total, metMustHaves: met, percent: total ? Math.round((met / total) * 100) : 100 },
});

const buildAll = (jobs, opts = {}) => buildSections(jobs, { preferredIndustries: PREFS, limit: 2, ...opts });

// Walk every page of every section the way the board does.
const collect = (jobs, opts = {}) => {
  const seen = { preferred: [], close: [], other: [] };
  const first = buildAll(jobs, opts);
  for (const key of SECTION_KEYS) {
    for (let p = 1; p <= first[key].totalPages; p += 1) {
      const pages = { preferred: 1, close: 1, other: 1, [key]: p };
      seen[key].push(...buildAll(jobs, { ...opts, pages })[key].items.map((j) => j._id));
    }
  }
  return seen;
};

describe("jobBoardSections", () => {
  test("a job that is preferred AND close lands only in preferred", () => {
    const both = job("both", { industry: "Retail & Wholesale", met: 3, total: 4 });
    expect(sectionOf(both, PREFS)).toBe("preferred");
    const result = buildAll([both]);
    expect(result.preferred.items.map((j) => j._id)).toEqual(["both"]);
    expect(result.close.total).toBe(0);
    expect(result.other.total).toBe(0);
  });

  test("a close job never appears in other, and 0-met single must-have is not close", () => {
    const close = job("close", { met: 3, total: 4 });
    const zero = job("zero", { met: 0, total: 1 });
    const result = buildAll([close, zero]);
    expect(result.close.items.map((j) => j._id)).toEqual(["close"]);
    expect(result.other.items.map((j) => j._id)).toEqual(["zero"]);
  });

  test("order is stable: match % desc, newest first, then id", () => {
    const jobs = [
      job("b", { met: 2, total: 2, createdAt: "2026-12-02T00:00:00Z" }),
      job("a", { met: 2, total: 2, createdAt: "2026-12-02T00:00:00Z" }),
      job("old", { met: 2, total: 2, createdAt: "2026-11-01T00:00:00Z" }),
      job("low", { met: 1, total: 3, createdAt: "2026-12-05T00:00:00Z" }),
    ];
    const forward = buildSections(jobs, { preferredIndustries: [], limit: 10 }).other.items.map((j) => j._id);
    const reversed = buildSections([...jobs].reverse(), { preferredIndustries: [], limit: 10 }).other.items.map((j) => j._id);
    expect(forward).toEqual(["a", "b", "old", "low"]);
    expect(reversed).toEqual(forward);
  });

  test("across all pages of all sections: no duplicates, none missing", () => {
    const jobs = [];
    for (let i = 0; i < 31; i += 1) {
      jobs.push(job(`j${String(i).padStart(2, "0")}`, {
        industry: i % 3 === 0 ? "Retail & Wholesale" : "Others",
        met: i % 4 === 0 ? 3 : 4,
        total: 4,
        createdAt: new Date(Date.UTC(2026, 10, 1 + (i % 9))).toISOString(),
      }));
    }
    const seen = collect(jobs);
    const all = [...seen.preferred, ...seen.close, ...seen.other];
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(jobs.map((j) => j._id).sort());
  });

  test("must-have-only filter (everything fully met) empties the close section", () => {
    const fullyMet = [job("x", { met: 3, total: 3 }), job("y", { industry: "Retail & Wholesale", met: 2, total: 2 })];
    const result = buildAll(fullyMet);
    expect(result.close.total).toBe(0);
    expect(result.close.items).toEqual([]);
    expect(result.preferred.total + result.other.total).toBe(2);
  });

  test("a page past the end is clamped to the last page", () => {
    const jobs = [job("1"), job("2"), job("3")];
    const result = buildAll(jobs, { pages: { other: 99 } });
    expect(result.other.page).toBe(2);
    expect(result.other.items).toHaveLength(1);
  });
});

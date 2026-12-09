// (1) Shared skills catalog: label normalization, de-duplication when it is built, and the shipped data.
const fs = require("fs");
const path = require("path");
const {
  normalizeSkillLabel,
  buildCatalog,
  resolveSkill,
  getCatalog,
  nsrpEntries,
} = require("../utils/skillCatalog");
const { TWENTY_FIRST_CENTURY_SKILLS, TECHNICAL_SKILLS_INFORMAL, OTHERS } = require("../data/nsrpOptions");

describe("normalizeSkillLabel", () => {
  test("lowercases, trims, strips punctuation and collapses spaces", () => {
    expect(normalizeSkillLabel("  Customer   Service ")).toBe("customer service");
    expect(normalizeSkillLabel("Self-Motivation")).toBe("self motivation");
    expect(normalizeSkillLabel("Driver's License!")).toBe("drivers license");
    expect(normalizeSkillLabel("Training & Development")).toBe("training and development");
    expect(normalizeSkillLabel("")).toBe("");
    expect(normalizeSkillLabel(null)).toBe("");
  });
});

describe("buildCatalog", () => {
  const sources = [
    { label: "Teamwork", category: "personal", group: "21st century", origin: "employer" },
    { label: "Self-Motivation", category: "personal", group: "21st century", origin: "employer" },
    { label: "Team Work", category: "personal", group: "21st century", nsrp: { list: "twentyFirstCentury", label: "Team Work", order: 1 }, origin: "jobseeker" },
    { label: "Self Motivation", category: "personal", group: "21st century", origin: "jobseeker" },
    { label: "customer  service", category: "personal", group: "technical/trade", origin: "jobseeker" },
    { label: "Customer Service", category: "personal", group: "technical/trade", origin: "employer" },
    { label: "NBI Clearance", category: "clearance", origin: "employer", qualType: "certification" },
  ];

  test("folds duplicates by normalized label; the first (employer) wording is the label and the other spelling an alias", () => {
    const { entries, merged } = buildCatalog(sources);
    expect(entries.map((e) => e.label)).toEqual(["Teamwork", "Self-Motivation", "customer service", "NBI Clearance"]);
    const teamwork = entries.find((e) => e.id === "teamwork");
    expect(teamwork.aliases).toEqual(["Team Work"]);
    expect(teamwork.nsrp).toEqual({ list: "twentyFirstCentury", label: "Team Work", order: 1 });
    expect(entries.find((e) => e.id === "self-motivation").aliases).toEqual([]); // same normalized text: no alias needed
    expect(merged.map((m) => `${m.duplicate}>${m.kept}:${m.via}`)).toEqual([
      "Team Work>Teamwork:synonym",
      "Self Motivation>Self-Motivation:same label",
      "Customer Service>customer service:same label",
    ]);
  });

  test("gives stable slug ids, groups only personal skills, and rejects colliding ids", () => {
    const { entries } = buildCatalog(sources);
    expect(entries.map((e) => e.id)).toEqual(["teamwork", "self-motivation", "customer-service", "nbi-clearance"]);
    expect(entries.find((e) => e.id === "nbi-clearance")).toMatchObject({ category: "clearance", group: null, active: true });
    // the same label in two categories would give two entries with one id
    expect(() => buildCatalog([
      { label: "First Aid", category: "personal", group: "technical/trade" },
      { label: "First Aid", category: "tesda" },
    ])).toThrow(/Duplicate skill catalog id/);
  });
});

describe("the shipped catalog", () => {
  const catalog = getCatalog();

  test("has unique ids and no two entries of a category share a normalized label or alias", () => {
    expect(new Set(catalog.map((e) => e.id)).size).toBe(catalog.length);
    const seen = new Set();
    catalog.forEach((entry) => {
      const key = `${entry.category}|${normalizeSkillLabel(entry.label)}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(["personal", "tesda", "clearance"]).toContain(entry.category);
      if (entry.category === "personal") expect(["21st century", "technical/trade"]).toContain(entry.group);
    });
  });

  test("carries every NSRP Form 1 option, so the form's own wording still maps to a catalog entry", () => {
    expect(nsrpEntries("twentyFirstCentury").map((e) => e.nsrp.label)).toEqual(TWENTY_FIRST_CENTURY_SKILLS);
    expect(nsrpEntries("technicalInformal").map((e) => e.nsrp.label)).toEqual(TECHNICAL_SKILLS_INFORMAL.filter((s) => s !== OTHERS));
  });

  test("resolves ids, old labels (employer wording or alias) and unknown text", () => {
    expect(resolveSkill("Team Work")).toMatchObject({ id: "teamwork", label: "Teamwork", custom: false });
    expect(resolveSkill("customer SERVICE")).toMatchObject({ id: "customer-service", label: "Customer Service" });
    expect(resolveSkill("teamwork").id).toBe("teamwork");
    expect(resolveSkill("Fire Knife Dancing")).toEqual({ id: "custom:fire knife dancing", label: "Fire Knife Dancing", custom: true, entry: null });
    expect(resolveSkill("  ")).toBeNull();
    // a clearance label does not resolve inside the personal-skills category
    expect(resolveSkill("NBI Clearance", { categories: ["personal"] }).custom).toBe(true);
    expect(resolveSkill("NBI Clearance", { categories: ["clearance"] }).id).toBe("nbi-clearance");
  });

  test("the client's copy of the catalog is identical to the server's", () => {
    const text = fs.readFileSync(path.join(__dirname, "..", "..", "client", "src", "data", "skillCatalog.js"), "utf8");
    const json = text.slice(text.indexOf("= [") + 2, text.lastIndexOf("];") + 1);
    expect(JSON.parse(json)).toEqual(catalog);
  });
});

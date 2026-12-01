const guard = require("../utils/locationGuard");
const { escapeRegex } = require("../utils/sanitize");

const check = (body, stored) => guard.guardProfileLocations(body, stored);
const fails = (r, field) => {
  expect(r.ok).toBe(false);
  expect(r.error).toMatchObject({ code: "PLACE_INVALID" });
  if (field) expect(r.error.field).toBe(field);
};

describe("preferred work locations", () => {
  test("a listed place is accepted and stored as the canonical label", () => {
    const r = check({ preferredWorkLocationLocal: ["boac, MARINDUQUE", "Mogpog, Marinduque"] });
    expect(r.ok).toBe(true);
    expect(r.canonical.preferredWorkLocationLocal).toEqual(["Boac, Marinduque", "Mogpog, Marinduque"]);
  });

  test("a JSON string body (multipart) works too", () => {
    const r = check({ preferredWorkLocationLocal: JSON.stringify(["Gasan, Marinduque"]) });
    expect(r.ok).toBe(true);
  });

  test.each([["random word", "banana"], ["vulgar word", "fuck"], ["bare municipality", "Boac"], ["wrong province", "Boac, Cebu"]])(
    "local: %s is rejected",
    (_l, value) => {
      fails(check({ preferredWorkLocationLocal: [value] }), "preferredWorkLocationLocal");
    }
  );

  test("more than three places are rejected, duplicates collapse", () => {
    const four = ["Boac, Marinduque", "Mogpog, Marinduque", "Gasan, Marinduque", "Torrijos, Marinduque"];
    fails(check({ preferredWorkLocationLocal: four }), "preferredWorkLocationLocal");
    const dup = check({ preferredWorkLocationLocal: ["Boac, Marinduque", "boac, marinduque"] });
    expect(dup.canonical.preferredWorkLocationLocal).toEqual(["Boac, Marinduque"]);
  });

  test("overseas accepts countries (and Filipino aliases) only", () => {
    expect(check({ preferredWorkLocationOverseas: ["Japan", "Hapon"] }).canonical.preferredWorkLocationOverseas).toEqual(["Japan"]);
    fails(check({ preferredWorkLocationOverseas: ["Boac, Marinduque"] }), "preferredWorkLocationOverseas");
    fails(check({ preferredWorkLocationOverseas: ["Atlantis"] }), "preferredWorkLocationOverseas");
  });

  test("a legacy value already stored is kept; a new bad value is still rejected", () => {
    const stored = { profile: { preferredWorkLocationLocal: ["Somewhere Old"] } };
    expect(check({ preferredWorkLocationLocal: ["Somewhere Old"] }, stored).ok).toBe(true);
    expect(check({ preferredWorkLocationLocal: ["Somewhere Old", "Boac, Marinduque"] }, stored).ok).toBe(true);
    fails(check({ preferredWorkLocationLocal: ["Somewhere Old", "banana"] }, stored));
  });

  test("a non-array value is rejected", () => {
    fails(check({ preferredWorkLocationLocal: "Boac, Marinduque" }), "preferredWorkLocationLocal");
  });
});

describe("addresses and free-text places", () => {
  const addr = (over) => ({
    street: "12 Rizal St.",
    barangay: "Bangbangalon",
    municipality: "BOAC",
    province: "MARINDUQUE",
    region: "4B",
    ...over,
  });

  test("a valid structured address passes", () => {
    expect(check({ presentAddress: addr() }).ok).toBe(true);
    expect(check({ presentAddress: JSON.stringify(addr()) }).ok).toBe(true);
  });

  test.each([
    ["vulgar street", { street: "fuck street" }],
    ["url in street", { street: "www.spam.com" }],
    ["phone in street", { street: "call 09171234567" }],
    ["spam street", { street: "aaaaaa" }],
    ["over-long street", { street: "Rizal ".repeat(30) }],
    ["municipality not in the province", { municipality: "BOAC", province: "CEBU" }],
  ])("%s is rejected with a field error", (_l, over) => {
    const r = check({ presentAddress: addr(over) });
    fails(r);
    expect(r.error.field).toMatch(/^presentAddress\./);
    expect(JSON.stringify(r.error)).not.toMatch(/fuck/i);
  });

  test("an unchanged legacy address is not revalidated", () => {
    const legacy = addr({ street: "weird $$$ street" });
    expect(check({ presentAddress: legacy }, { profile: { presentAddress: legacy } }).ok).toBe(true);
    fails(check({ presentAddress: addr({ street: "weird $$$ street" }) }));
  });

  test("employer business address and postal address lines", () => {
    expect(check({ businessAddressStructured: addr() }).ok).toBe(true);
    fails(check({ businessAddressStructured: addr({ street: "fuck" }) }));
    fails(check({ address: "visit http://spam.example now" }), "address");
    expect(check({ address: "Mabini St., Boac, Marinduque" }).ok).toBe(true);
  });

  test("birthplace: a real place or clean free text", () => {
    expect(check({ placeOfBirth: "Boac, Marinduque" }).canonical.placeOfBirth).toBe("Boac, Marinduque");
    expect(check({ placeOfBirth: "Osaka" }).ok).toBe(true);
    fails(check({ placeOfBirth: "fuck" }), "placeOfBirth");
  });
});

describe("job posting location", () => {
  test("accepts a place, rejects unknown and vulgar values, keeps an unchanged legacy value", () => {
    expect(guard.validateJobPostingLocation("boac, marinduque")).toEqual({ ok: true, value: "Boac, Marinduque" });
    expect(guard.validateJobPostingLocation("banana").ok).toBe(false);
    expect(guard.validateJobPostingLocation("fuck").ok).toBe(false);
    expect(guard.validateJobPostingLocation("Old Legacy Town", "Old Legacy Town").ok).toBe(true);
  });
});

describe("search input", () => {
  test("regex metacharacters are escaped before any query", () => {
    const pattern = escapeRegex("Boac.*(a|b)[x]");
    expect(new RegExp(pattern).test("Boac.*(a|b)[x]")).toBe(true);
    expect(new RegExp(pattern).test("Boacxxxxx")).toBe(false);
  });
});

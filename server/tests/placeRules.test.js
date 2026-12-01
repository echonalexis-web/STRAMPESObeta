const rules = require("../utils/placeRules");
const raw = require("../data/phPlaces.json");

const index = rules.buildPlaceIndex(raw);
const profane = (t) => rules.isProfane(t, index.allow);

describe("place lookup", () => {
  test("Boac is suggested first, with the Marinduque style label", () => {
    expect(rules.searchPlaces(index, "boac")[0]).toBe("Boac, Marinduque");
  });

  test("empty query lists the six Marinduque municipalities first", () => {
    expect(rules.searchPlaces(index, "")).toEqual([
      "Boac, Marinduque",
      "Mogpog, Marinduque",
      "Gasan, Marinduque",
      "Buenavista, Marinduque",
      "Santa Cruz, Marinduque",
      "Torrijos, Marinduque",
    ]);
  });

  test("matching is accent- and case-insensitive, prefix or substring", () => {
    expect(rules.searchPlaces(index, "BOAC")).toContain("Boac, Marinduque");
    expect(rules.searchPlaces(index, "oac")).toContain("Boac, Marinduque");
    expect(rules.searchPlaces(index, "paranaque")[0]).toMatch(/^(City of )?Para.aque/);
  });

  test("a Marinduque place outranks the same prefix elsewhere", () => {
    const hits = rules.searchPlaces(index, "santa cruz");
    expect(hits[0]).toBe("Santa Cruz, Marinduque");
  });

  test("findLocalPlace needs a real municipality with its province", () => {
    expect(rules.findLocalPlace(index, "boac, marinduque")).toBe("Boac, Marinduque");
    expect(rules.findLocalPlace(index, "BOAC, MARINDUQUE")).toBe("Boac, Marinduque");
    expect(rules.findLocalPlace(index, "Boac")).toBeNull();
    expect(rules.findLocalPlace(index, "Boac, Cebu")).toBeNull();
    expect(rules.findLocalPlace(index, "banana")).toBeNull();
  });

  test("countries and Filipino aliases", () => {
    expect(rules.findCountry(index, "japan")).toBe("Japan");
    expect(rules.findCountry(index, "Hapon")).toBe("Japan");
    expect(rules.findCountry(index, "Atlantis")).toBeNull();
    expect(rules.searchCountries(index, "jap")).toContain("Japan");
  });
});

describe("normalizer", () => {
  test("accents, case and punctuation fold away", () => {
    expect(rules.plainNormalize("  Parañaque,  CITY ")).toBe("paranaque city");
    expect(rules.plainNormalize("M'lang (Capital)")).toBe("mlang");
  });

  test("titleCase keeps small words lower", () => {
    expect(rules.titleCase("CITY OF MANILA")).toBe("City of Manila");
    expect(rules.titleCase("SANTA CRUZ")).toBe("Santa Cruz");
  });
});

describe("profanity check", () => {
  test.each([
    "fuck",
    "f u c k",
    "fuuuck",
    "5hit",
    "sh!t",
    "f.u.c.k",
    "tangina mo",
    "t4ng1n4",
    "putangina",
    "bitch",
    "FUCK street",
  ])("%s is blocked", (text) => {
    expect(profane(text)).toBe(true);
  });

  test.each(["Mabini St.", "Block 3 Lot 5", "Hancock Street", "Putatan", "Scunthorpe", "Penistone Road", "Sitio Mataas na Kahoy"])(
    "%s is allowed (no Scunthorpe problem)",
    (text) => {
      expect(profane(text)).toBe(false);
    }
  );

  test("a real place name that contains a blocked sequence is allowlisted", () => {
    expect(raw.s.length).toBeGreaterThan(0);
    for (const name of raw.s.slice(0, 20)) expect(profane(name)).toBe(false);
  });

  test("every Philippine municipality name passes", () => {
    for (const [muni, prov] of raw.m) expect(profane(`${muni}, ${prov}`)).toBe(false);
  });
});

describe("validateAddressText", () => {
  const ok = (v, o) => rules.validateAddressText(v, o).ok;

  test("normal address parts pass; whitespace is trimmed and collapsed", () => {
    expect(rules.validateAddressText("  12   Rizal St.  ")).toEqual({ ok: true, value: "12 Rizal St." });
    expect(ok("Purok 5, Sitio Mataas")).toBe(true);
    expect(ok("Calle Peña (near the chapel)")).toBe(true);
    expect(ok("Bldg #4 / Unit 2-B")).toBe(true);
    expect(ok("Doña Josefa St.")).toBe(true);
  });

  test("empty is fine unless required", () => {
    expect(ok("")).toBe(true);
    expect(ok("", { required: true })).toBe(false);
  });

  test.each([
    ["visit www.example.com", "URL"],
    ["http://spam.example", "URL"],
    ["shop.com", "URL"],
    ["call 09171234567", "PHONE"],
    ["0917 123 4567", "PHONE"],
    ["aaaa", "SPAM"],
    ["Main Sttttreet", "SPAM"],
    ["St...", "PUNCT"],
    ["St.,-", "PUNCT"],
    ["...", "NO_ALNUM"],
    ["a", "TOO_SHORT"],
    ["Mabini <b>St</b>", "CHARS"],
    ["me@mail.com", "URL"],
    ["Street; DROP", "CHARS"],
    ["fuck street", "PROFANE"],
  ])("%s is rejected (%s)", (text, code) => {
    const r = rules.validateAddressText(text);
    expect(r.ok).toBe(false);
    expect(r.code).toBe(code);
  });

  test("over-long values are rejected", () => {
    expect(ok("a b ".repeat(40), { max: 100 })).toBe(false);
  });

  test("the message is neutral and never echoes the value", () => {
    const r = rules.validateAddressText("fuck street");
    expect(r.message).toBe("Please enter a valid place name");
    expect(r.message).not.toMatch(/fuck/i);
  });
});

describe("validateJobLocation", () => {
  const v = (t) => rules.validateJobLocation(index, t);

  test("a place, a country, remote, or a detail before a place", () => {
    expect(v("boac, marinduque")).toEqual({ ok: true, value: "Boac, Marinduque" });
    expect(v("Japan")).toEqual({ ok: true, value: "Japan" });
    expect(v("remote").ok).toBe(true);
    expect(v("Brgy. Mataas, Boac, Marinduque").value).toBe("Brgy. Mataas, Boac, Marinduque");
  });

  test("unknown, vulgar and over-long values are rejected", () => {
    expect(v("banana").ok).toBe(false);
    expect(v("fuck, Boac, Marinduque").ok).toBe(false);
    expect(v("x".repeat(120)).ok).toBe(false);
    expect(v("").ok).toBe(false);
  });
});

describe("validateJobLocation with the cascading picker format", () => {
  const v = (t) => rules.validateJobLocation(index, t);

  test("Barangay, City, Province, Region is accepted as given", () => {
    expect(v("BANGBANGALON, BOAC, MARINDUQUE, REGION IV-B")).toEqual({
      ok: true,
      value: "BANGBANGALON, BOAC, MARINDUQUE, REGION IV-B",
    });
    expect(v("MARINDUQUE, REGION IV-B").ok).toBe(true);
  });

  test("a region alone, or a vulgar barangay part, is rejected", () => {
    expect(v("REGION IV-B").ok).toBe(false);
    expect(v("fuck, BOAC, MARINDUQUE, REGION IV-B").ok).toBe(false);
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as rules from "./placeRules.js";

// Same cases as server/tests/placeRules.test.js: the two copies must agree.
const raw = JSON.parse(fs.readFileSync(new URL("../data/phPlaces.json", import.meta.url), "utf8"));
const index = rules.buildPlaceIndex(raw);
const profane = (t) => rules.isProfane(t, index.allow);

test("Boac is suggested first with the Marinduque style label", () => {
  assert.equal(rules.searchPlaces(index, "boac")[0], "Boac, Marinduque");
  assert.equal(rules.searchPlaces(index, "santa cruz")[0], "Santa Cruz, Marinduque");
});

test("empty query lists the six Marinduque municipalities first", () => {
  assert.deepEqual(rules.searchPlaces(index, ""), [
    "Boac, Marinduque",
    "Mogpog, Marinduque",
    "Gasan, Marinduque",
    "Buenavista, Marinduque",
    "Santa Cruz, Marinduque",
    "Torrijos, Marinduque",
  ]);
});

test("lookup is accent/case-insensitive and needs the province", () => {
  assert.equal(rules.findLocalPlace(index, "BOAC, MARINDUQUE"), "Boac, Marinduque");
  assert.equal(rules.findLocalPlace(index, "Boac"), null);
  assert.equal(rules.findLocalPlace(index, "Boac, Cebu"), null);
  assert.match(rules.searchPlaces(index, "paranaque")[0], /^(City of )?Para.aque/);
});

test("countries and Filipino aliases", () => {
  assert.equal(rules.findCountry(index, "japan"), "Japan");
  assert.equal(rules.findCountry(index, "Hapon"), "Japan");
  assert.equal(rules.findCountry(index, "Atlantis"), null);
});

test("normalizer and title case", () => {
  assert.equal(rules.plainNormalize("  Parañaque,  CITY "), "paranaque city");
  assert.equal(rules.titleCase("CITY OF MANILA"), "City of Manila");
});

test("profanity: leetspeak, separators and repeated letters are caught", () => {
  for (const t of ["fuck", "f u c k", "fuuuck", "5hit", "sh!t", "f.u.c.k", "tangina mo", "t4ng1n4", "putangina"]) {
    assert.equal(profane(t), true, t);
  }
});

test("profanity: real names and addresses are not blocked (no Scunthorpe problem)", () => {
  for (const t of ["Mabini St.", "Block 3 Lot 5", "Hancock Street", "Putatan", "Scunthorpe", "Penistone Road"]) {
    assert.equal(profane(t), false, t);
  }
  for (const [muni, prov] of raw.m) assert.equal(profane(`${muni}, ${prov}`), false, muni);
});

test("address text: valid parts pass and are cleaned", () => {
  assert.deepEqual(rules.validateAddressText("  12   Rizal St.  "), { ok: true, value: "12 Rizal St." });
  assert.equal(rules.validateAddressText("Doña Josefa St.").ok, true);
  assert.equal(rules.validateAddressText("Bldg #4 / Unit 2-B").ok, true);
  assert.equal(rules.validateAddressText("").ok, true);
  assert.equal(rules.validateAddressText("", { required: true }).ok, false);
});

test("address text: urls, phones, spam, punctuation, junk and vulgar values are rejected", () => {
  const cases = [
    ["visit www.example.com", "URL"],
    ["me@mail.com", "URL"],
    ["call 09171234567", "PHONE"],
    ["aaaa", "SPAM"],
    ["St...", "PUNCT"],
    ["...", "NO_ALNUM"],
    ["a", "TOO_SHORT"],
    ["Mabini <b>St</b>", "CHARS"],
    ["fuck street", "PROFANE"],
  ];
  for (const [text, code] of cases) {
    const r = rules.validateAddressText(text);
    assert.equal(r.ok, false, text);
    assert.equal(r.code, code, text);
  }
  assert.equal(rules.validateAddressText("a b ".repeat(40), { max: 100 }).ok, false);
});

test("the message is neutral and never echoes the value", () => {
  const r = rules.validateAddressText("fuck street");
  assert.equal(r.message, "Please enter a valid place name");
  assert.doesNotMatch(r.message, /fuck/i);
});

test("job location: cascading picker format, places, remote; junk rejected", () => {
  const v = (t) => rules.validateJobLocation(index, t);
  assert.equal(v("BANGBANGALON, BOAC, MARINDUQUE, REGION IV-B").ok, true);
  assert.deepEqual(v("boac, marinduque"), { ok: true, value: "Boac, Marinduque" });
  assert.equal(v("remote").ok, true);
  assert.equal(v("banana").ok, false);
  assert.equal(v("REGION IV-B").ok, false);
  assert.equal(v("fuck, BOAC, MARINDUQUE, REGION IV-B").ok, false);
});

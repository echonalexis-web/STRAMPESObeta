import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { flagCodeFor, normalizeCountryName } from "./countryFlags.js";

const countries = JSON.parse(fs.readFileSync(new URL("../data/countries.json", import.meta.url), "utf8")).countries;

test("every country in the suggestion list has a flag", () => {
  const missing = countries.filter((name) => !flagCodeFor(name));
  assert.deepEqual(missing, []);
});

test("the names on the profile screenshot resolve to the right flags", () => {
  assert.equal(flagCodeFor("Hong Kong"), "HK");
  assert.equal(flagCodeFor("United States"), "US");
  assert.equal(flagCodeFor("United Kingdom"), "GB");
  assert.equal(flagCodeFor("Japan"), "JP");
});

test("lookups ignore case, spacing, accents and '&' vs 'and'", () => {
  assert.equal(flagCodeFor("  hong KONG "), "HK");
  assert.equal(flagCodeFor("Trinidad & Tobago"), "TT");
  assert.equal(flagCodeFor("Côte d'Ivoire"), "CI");
  assert.equal(normalizeCountryName("Bosnia & Herzegovina"), normalizeCountryName("Bosnia and Herzegovina"));
});

test("free text that is not a country gets no flag", () => {
  assert.equal(flagCodeFor("Narnia"), "");
  assert.equal(flagCodeFor(""), "");
  assert.equal(flagCodeFor(undefined), "");
});

test("every code has an SVG in the flag package", () => {
  const files = new Set(fs.readdirSync(new URL("../../node_modules/country-flag-icons/3x2/", import.meta.url)));
  for (const name of countries) assert.ok(files.has(`${flagCodeFor(name)}.svg`), name);
});

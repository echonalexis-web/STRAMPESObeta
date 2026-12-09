import test from "node:test";
import assert from "node:assert/strict";
import {
  maskDigits,
  normalizeInput,
  parseDisplay,
  formatIso,
  describeValue,
  isoInRange,
  rangeViolation,
  daysInMonth,
  buildMonthGrid,
  shiftIsoDay,
  clampIso,
  typeSlash,
} from "./dateField.js";

test("daysInMonth handles leap years", () => {
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2023, 2), 28);
  assert.equal(daysInMonth(1900, 2), 28);
  assert.equal(daysInMonth(2000, 2), 29);
  assert.equal(daysInMonth(2023, 4), 30);
  assert.equal(daysInMonth(2023, 12), 31);
});

test("maskDigits inserts slashes only when another digit follows", () => {
  assert.equal(maskDigits("", "day"), "");
  assert.equal(maskDigits("0", "day"), "0");
  assert.equal(maskDigits("03", "day"), "03");
  assert.equal(maskDigits("030", "day"), "03/0");
  assert.equal(maskDigits("0305", "day"), "03/05");
  assert.equal(maskDigits("03052", "day"), "03/05/2");
  assert.equal(maskDigits("03052020", "day"), "03/05/2020");
});

test("maskDigits drops non-digits and caps the length", () => {
  assert.equal(maskDigits("ab03/05-2020x99", "day"), "03/05/2020");
  assert.equal(maskDigits("0305202012345", "day"), "03/05/2020");
  assert.equal(maskDigits("032020999", "month"), "03/2020");
});

test("maskDigits month precision is mm/yyyy", () => {
  assert.equal(maskDigits("03", "month"), "03");
  assert.equal(maskDigits("032", "month"), "03/2");
  assert.equal(maskDigits("032020", "month"), "03/2020");
});

test("normalizeInput reads pasted shapes into digits", () => {
  assert.equal(normalizeInput("3/5/2020", "day"), "03052020");
  assert.equal(normalizeInput("03052020", "day"), "03052020");
  assert.equal(normalizeInput("2020-03-05", "day"), "03052020");
  assert.equal(normalizeInput("2020-3-5", "day"), "03052020");
  assert.equal(normalizeInput("3/2020", "month"), "032020");
  assert.equal(normalizeInput("2020-03", "month"), "032020");
  assert.equal(normalizeInput("2020-03-05", "month"), "032020");
  assert.equal(normalizeInput("03/05/2020", "month"), "032020");
});

test("normalizeInput leaves half-typed text as plain digits", () => {
  assert.equal(normalizeInput("3/", "day"), "3");
  assert.equal(normalizeInput("03/05/20", "day"), "030520");
  assert.equal(normalizeInput("3/5", "day"), "35");
});

test("parseDisplay: complete real dates give an ISO string", () => {
  assert.deepEqual(parseDisplay("03/05/2020", "day"), { iso: "2020-03-05", complete: true, valid: true });
  assert.deepEqual(parseDisplay("02/29/2024", "day"), { iso: "2024-02-29", complete: true, valid: true });
  assert.deepEqual(parseDisplay("03/2020", "month"), { iso: "2020-03", complete: true, valid: true });
});

test("parseDisplay: 02/31 and friends are complete but not valid", () => {
  for (const text of ["02/31/2023", "02/29/2023", "13/01/2023", "00/10/2023", "01/00/2023", "04/31/2023", "01/01/0000"]) {
    assert.deepEqual(parseDisplay(text, "day"), { iso: null, complete: true, valid: false }, text);
  }
  assert.deepEqual(parseDisplay("13/2020", "month"), { iso: null, complete: true, valid: false });
  assert.deepEqual(parseDisplay("00/2020", "month"), { iso: null, complete: true, valid: false });
});

test("parseDisplay: partial and empty text is not complete", () => {
  assert.deepEqual(parseDisplay("", "day"), { iso: null, complete: false, valid: false });
  assert.deepEqual(parseDisplay("03/05/20", "day"), { iso: null, complete: false, valid: false });
  assert.deepEqual(parseDisplay("03/20", "month"), { iso: null, complete: false, valid: false });
});

test("formatIso formats exact shapes and converts a longer date for month fields", () => {
  assert.equal(formatIso("2020-03-05", "day"), "03/05/2020");
  assert.equal(formatIso("2020-03", "month"), "03/2020");
  assert.equal(formatIso("2020-03-05", "month"), "03/2020");
  assert.equal(formatIso("", "day"), "");
  assert.equal(formatIso(null, "month"), "");
});

test("formatIso returns an empty string for shapes it cannot show", () => {
  assert.equal(formatIso("2020-03", "day"), "");
  assert.equal(formatIso("2019", "month"), "");
  assert.equal(formatIso("2023-02-31", "day"), "");
  assert.equal(formatIso("garbage", "day"), "");
});

test("describeValue marks legacy values and keeps their text", () => {
  assert.deepEqual(describeValue("2020-03-05", "day"), { display: "03/05/2020", legacy: false, legacyText: "" });
  assert.deepEqual(describeValue("", "day"), { display: "", legacy: false, legacyText: "" });
  assert.deepEqual(describeValue("2020-03-05", "month"), { display: "03/2020", legacy: false, legacyText: "" });
  assert.deepEqual(describeValue("2020-03", "day"), { display: "", legacy: true, legacyText: "2020-03" });
  assert.deepEqual(describeValue("2019", "month"), { display: "", legacy: true, legacyText: "2019" });
});

test("isoInRange honours min and max for day precision", () => {
  assert.equal(isoInRange("2020-03-05", "2020-03-05", "2020-03-05", "day"), true);
  assert.equal(isoInRange("2020-03-04", "2020-03-05", "", "day"), false);
  assert.equal(isoInRange("2020-03-06", "", "2020-03-05", "day"), false);
  assert.equal(isoInRange("2020-03-06", "", "", "day"), true);
  assert.equal(isoInRange("", "2020-01-01", "2020-12-31", "day"), true);
});

test("isoInRange compares by month for month precision", () => {
  assert.equal(isoInRange("2020-03", "2020-03", "2020-03", "month"), true);
  assert.equal(isoInRange("2020-02", "2020-03", "", "month"), false);
  assert.equal(isoInRange("2020-04", "", "2020-03-31", "month"), false);
  assert.equal(isoInRange("2020-03", "2020-03-15", "2020-03-20", "month"), true);
});

test("isoInRange accepts month-shaped bounds for day precision", () => {
  assert.equal(isoInRange("2020-03-01", "2020-03", "", "day"), true);
  assert.equal(isoInRange("2020-02-29", "2020-03", "", "day"), false);
  assert.equal(isoInRange("2020-03-31", "", "2020-03", "day"), true);
  assert.equal(isoInRange("2020-04-01", "", "2020-03", "day"), false);
});

test("rangeViolation names the side that was broken", () => {
  assert.equal(rangeViolation("2020-03-04", "2020-03-05", "", "day"), "min");
  assert.equal(rangeViolation("2020-03-06", "", "2020-03-05", "day"), "max");
  assert.equal(rangeViolation("2020-03-05", "2020-03-05", "2020-03-05", "day"), null);
});

test("buildMonthGrid gives 6 rows of 7 with blanks outside the month", () => {
  const grid = buildMonthGrid(2024, 1); // February 2024: starts on Thursday, 29 days
  assert.equal(grid.length, 6);
  assert.ok(grid.every((row) => row.length === 7));
  const days = grid.flat().filter(Boolean);
  assert.equal(days.length, 29);
  assert.equal(days[0].iso, "2024-02-01");
  assert.equal(days[28].iso, "2024-02-29");
  assert.equal(grid[0][4].iso, "2024-02-01");
  assert.equal(grid[0][3], null);
});

test("shiftIsoDay moves across month and year edges", () => {
  assert.equal(shiftIsoDay("2024-02-28", 1), "2024-02-29");
  assert.equal(shiftIsoDay("2024-02-29", 1), "2024-03-01");
  assert.equal(shiftIsoDay("2023-12-31", 1), "2024-01-01");
  assert.equal(shiftIsoDay("2024-01-01", -1), "2023-12-31");
  assert.equal(shiftIsoDay("2024-03-05", 7), "2024-03-12");
});

test("clampIso pulls a day into the range", () => {
  assert.equal(clampIso("2020-03-05", "2020-04-01", ""), "2020-04-01");
  assert.equal(clampIso("2020-03-05", "", "2020-02"), "2020-02-29");
  assert.equal(clampIso("2020-03-05", "2020-01-01", "2020-12-31"), "2020-03-05");
});

test("maskDigits can keep a trailing slash after a finished segment", () => {
  assert.equal(maskDigits("03", "day", { trailingSlash: true }), "03/");
  assert.equal(maskDigits("0305", "day", { trailingSlash: true }), "03/05/");
  assert.equal(maskDigits("03", "month", { trailingSlash: true }), "03/");
  assert.equal(maskDigits("0", "day", { trailingSlash: true }), "0");
  assert.equal(maskDigits("030", "day", { trailingSlash: true }), "03/0");
  assert.equal(maskDigits("032020", "month", { trailingSlash: true }), "03/2020");
  assert.equal(maskDigits("03052020", "day", { trailingSlash: true }), "03/05/2020");
});

test("typeSlash zero-pads a single digit segment", () => {
  assert.deepEqual(typeSlash("3", 1, "day"), { digits: "03", caretDigits: 2 });
  assert.deepEqual(typeSlash("3", 1, "month"), { digits: "03", caretDigits: 2 });
  assert.deepEqual(typeSlash("035", 3, "day"), { digits: "0305", caretDigits: 4 });
  assert.deepEqual(typeSlash("35", 1, "day"), { digits: "035", caretDigits: 2 });
});

test("typeSlash rejects a slash that has nothing to finish", () => {
  assert.equal(typeSlash("", 0, "day"), null);
  assert.equal(typeSlash("03", 2, "day"), null);
  assert.equal(typeSlash("0305", 4, "day"), null);
  assert.equal(typeSlash("03", 2, "month"), null);
  assert.equal(typeSlash("032", 3, "month"), null);
  assert.equal(typeSlash("03052", 5, "day"), null);
});

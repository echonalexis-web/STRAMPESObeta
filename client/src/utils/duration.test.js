import test from "node:test";
import assert from "node:assert/strict";
import { serializeDuration, parseDuration, durationError, DURATION_UNITS } from "./duration.js";

test("serializeDuration writes a normalized string", () => {
  assert.equal(serializeDuration({ value: "3", unit: "months" }), "3 months");
  assert.equal(serializeDuration({ value: 3, unit: "months" }), "3 months");
  assert.equal(serializeDuration({ value: "1", unit: "months" }), "1 month");
  assert.equal(serializeDuration({ value: "1", unit: "days" }), "1 day");
  assert.equal(serializeDuration({ value: "2", unit: "years" }), "2 years");
  assert.equal(serializeDuration({ value: "05", unit: "days" }), "5 days");
});

test("serializeDuration returns an empty string for empty or invalid values", () => {
  assert.equal(serializeDuration({ value: "", unit: "months" }), "");
  assert.equal(serializeDuration({ value: null, unit: "months" }), "");
  assert.equal(serializeDuration(null), "");
  assert.equal(serializeDuration({ value: "0", unit: "months" }), "");
  assert.equal(serializeDuration({ value: "100", unit: "months" }), "");
  assert.equal(serializeDuration({ value: "2.5", unit: "months" }), "");
});

test("parseDuration reads the strings serializeDuration writes", () => {
  assert.deepEqual(parseDuration("3 months"), { value: "3", unit: "months" });
  assert.deepEqual(parseDuration("1 month"), { value: "1", unit: "months" });
  assert.deepEqual(parseDuration("1 day"), { value: "1", unit: "days" });
  assert.deepEqual(parseDuration("2 years"), { value: "2", unit: "years" });
});

test("parseDuration accepts common free-text spellings", () => {
  assert.deepEqual(parseDuration("2 yrs"), { value: "2", unit: "years" });
  assert.deepEqual(parseDuration("2 yr"), { value: "2", unit: "years" });
  assert.deepEqual(parseDuration("6 MOS"), { value: "6", unit: "months" });
  assert.deepEqual(parseDuration("  10 Days "), { value: "10", unit: "days" });
  assert.deepEqual(parseDuration("about 3 months"), { value: "3", unit: "months" });
  assert.deepEqual(parseDuration("~4 months"), { value: "4", unit: "months" });
  assert.deepEqual(parseDuration("~ 4months"), { value: "4", unit: "months" });
});

test("parseDuration returns null for anything it cannot read", () => {
  assert.equal(parseDuration(""), null);
  assert.equal(parseDuration(null), null);
  assert.equal(parseDuration(undefined), null);
  assert.equal(parseDuration("6 weeks"), null);
  assert.equal(parseDuration("a while"), null);
  assert.equal(parseDuration("3"), null);
  assert.equal(parseDuration("0 months"), null);
  assert.equal(parseDuration("100 days"), null);
  assert.equal(parseDuration("1.5 years"), null);
  assert.equal(parseDuration("3 months and 2 days"), null);
});

test("durationError", () => {
  assert.equal(durationError({ value: "3", unit: "months" }), null);
  assert.equal(durationError({ value: "1", unit: "days" }), null);
  assert.equal(durationError({ value: "99", unit: "years" }), null);
  assert.equal(durationError({ value: "", unit: "months" }), "required");
  assert.equal(durationError({ value: null, unit: "months" }), "required");
  assert.equal(durationError(null), "required");
  assert.equal(durationError({ value: "0", unit: "months" }), "invalid");
  assert.equal(durationError({ value: "100", unit: "months" }), "invalid");
  assert.equal(durationError({ value: "1.5", unit: "months" }), "invalid");
  assert.equal(durationError({ value: "-2", unit: "months" }), "invalid");
  assert.equal(durationError({ value: "3", unit: "weeks" }), "invalid");
});

test("DURATION_UNITS lists days, months, years", () => {
  assert.deepEqual(DURATION_UNITS, ["days", "months", "years"]);
});

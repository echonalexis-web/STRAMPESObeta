import test from "node:test";
import assert from "node:assert/strict";
import { formatPcn, formatIdNumber, getGovernmentIdErrors, PCN_ID_TYPE } from "./governmentIdForm.js";

test("the PCN is formatted with a dash after every four digits and stops at 16 digits", () => {
  assert.equal(formatPcn("1234"), "1234");
  assert.equal(formatPcn("12345"), "1234-5");
  assert.equal(formatPcn("1234567890123456"), "1234-5678-9012-3456");
  assert.equal(formatPcn("1234-5678-9012-3456789"), "1234-5678-9012-3456");
  assert.equal(formatPcn("12ab34 56"), "1234-56");
});

test("only the PhilSys ID is auto-formatted", () => {
  assert.equal(formatIdNumber(PCN_ID_TYPE, "12345"), "1234-5");
  assert.equal(formatIdNumber("Passport", "p1234567a"), "p1234567a");
});

test("a PCN with fewer than 16 digits is an error; 16 digits is fine", () => {
  const base = { idType: PCN_ID_TYPE, consent: true };
  assert.equal(getGovernmentIdErrors({ ...base, idNumber: "1234-5678-9012" }, { hasFront: true }).idNumber.key, "formErrors.governmentId.pcn");
  assert.equal(getGovernmentIdErrors({ ...base, idNumber: "1234-5678-9012-3456" }, { hasFront: true }).idNumber, undefined);
  // a number already on file with the box left blank is kept
  assert.equal(getGovernmentIdErrors({ ...base, idNumber: "" }, { hasFront: true, hasNumber: true }).idNumber, undefined);
});

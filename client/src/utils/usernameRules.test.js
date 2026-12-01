import test from "node:test";
import assert from "node:assert/strict";
import { usernameRuleResults, isUsernameFormatValid, normalizeUsername } from "./usernameRules.js";

const failing = (v) => usernameRuleResults(v).filter((r) => r.ok === false).map((r) => r.id);

test("empty value leaves every rule pending", () => {
  assert.ok(usernameRuleResults("").every((r) => r.ok === null));
  assert.equal(isUsernameFormatValid(""), false);
});

test("a normal username passes every rule", () => {
  assert.deepEqual(failing("humberto.perez"), []);
  assert.equal(isUsernameFormatValid("humberto.perez"), true);
});

test("length rule: 3 to 30", () => {
  assert.deepEqual(failing("ab"), ["length"]);
  assert.deepEqual(failing("a".repeat(31)), ["length"]);
  assert.deepEqual(failing("abc"), []);
  assert.deepEqual(failing("a".repeat(30)), []);
});

test("chars rule: only letters, numbers, dots, underscores", () => {
  assert.ok(failing("ab-cd").includes("chars"));
  assert.ok(failing("ab cd").includes("chars"));
  assert.ok(failing("me@x.com").includes("chars"));
  assert.deepEqual(failing("juan_dela.cruz9"), []);
});

test("edges rule: starts and ends with a letter or number", () => {
  assert.ok(failing(".abc").includes("edges"));
  assert.ok(failing("abc_").includes("edges"));
  assert.deepEqual(failing("a_b"), []);
});

test("repeats rule: no two dots or underscores in a row", () => {
  assert.ok(failing("ab..cd").includes("repeats"));
  assert.ok(failing("ab_.cd").includes("repeats"));
  assert.deepEqual(failing("ab.cd_ef"), []);
});

test("digits rule: not numbers only", () => {
  assert.ok(failing("12345").includes("digits"));
  assert.deepEqual(failing("12a"), []);
});

test("reserved rule, case-insensitive", () => {
  for (const w of ["admin", "ADMIN", "Superadmin", "peso", "support", "staff", "root", "system"]) {
    assert.ok(failing(w).includes("reserved"), w);
  }
  assert.deepEqual(failing("admins"), []);
});

test("uppercase is normalized, matching the server", () => {
  assert.equal(normalizeUsername("  Jo_hn.Doe99 "), "jo_hn.doe99");
  assert.equal(isUsernameFormatValid("Jo_hn.Doe99"), true);
});

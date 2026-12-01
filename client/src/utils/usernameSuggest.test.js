import test from "node:test";
import assert from "node:assert/strict";
import { personUsernameCandidates, businessUsernameCandidates } from "./usernameSuggest.js";
import { isUsernameFormatValid } from "./usernameRules.js";

test("first.surname is the first suggestion", () => {
  assert.equal(personUsernameCandidates({ firstName: "Humberto", surname: "Perez" })[0], "humberto.perez");
});

test("alternatives: initial, joined, then numbered", () => {
  const c = personUsernameCandidates({ firstName: "Humberto", surname: "Perez" });
  assert.deepEqual(c.slice(0, 3), ["humberto.perez", "h.perez", "humbertoperez"]);
  assert.ok(c.includes("humberto.perez2"));
});

test("middle initial adds a first.m.surname variant", () => {
  const c = personUsernameCandidates({ firstName: "Ana", surname: "Reyes", middleName: "Santos" });
  assert.ok(c.includes("ana.s.reyes"));
});

test("accents and spaces are removed", () => {
  const c = personUsernameCandidates({ firstName: "José Ñoño", surname: "De la Cruz" });
  assert.equal(c[0], "jose.delacruz");
});

test("only the first word of the first name is used", () => {
  assert.equal(personUsernameCandidates({ firstName: "Juan Carlos", surname: "Reyes" })[0], "juan.reyes");
});

test("long names are trimmed to 30 and stay valid", () => {
  const c = personUsernameCandidates({ firstName: "Maximilianus".repeat(3), surname: "Constantinopolis".repeat(3) });
  assert.ok(c.length > 0);
  for (const u of c) {
    assert.ok(u.length <= 30, u);
    assert.ok(isUsernameFormatValid(u), u);
  }
});

test("empty parts: nothing, or just the one part present", () => {
  assert.deepEqual(personUsernameCandidates({}), []);
  assert.deepEqual(personUsernameCandidates({ firstName: "  ", surname: "" }), []);
  assert.equal(personUsernameCandidates({ firstName: "Humberto" })[0], "humberto");
  assert.equal(personUsernameCandidates({ surname: "Perez" })[0], "perez");
});

test("a one-letter name is too short and is skipped", () => {
  assert.deepEqual(personUsernameCandidates({ firstName: "A" }), []);
});

test("numbered suffixes are single digits, never a birth year", () => {
  const c = personUsernameCandidates({ firstName: "Humberto", surname: "Perez" });
  for (const u of c) assert.ok(!/\d{2,}/.test(u), u);
});

test("no duplicates, every suggestion valid", () => {
  const c = personUsernameCandidates({ firstName: "Lee", surname: "Lee" });
  assert.equal(new Set(c).size, c.length);
  assert.ok(c.every(isUsernameFormatValid));
});

test("a reserved result is never suggested", () => {
  assert.ok(!businessUsernameCandidates("Peso").includes("peso"));
  assert.ok(businessUsernameCandidates("Peso").includes("peso2"));
});

test("business: first two meaningful words, legal suffix dropped", () => {
  assert.equal(businessUsernameCandidates("Marinduque Foods Inc")[0], "marinduque.foods");
  assert.equal(businessUsernameCandidates("The Café Corp.")[0], "cafe");
  assert.deepEqual(businessUsernameCandidates(""), []);
  assert.deepEqual(businessUsernameCandidates("Inc"), []);
});

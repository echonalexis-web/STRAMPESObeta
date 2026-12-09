import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { SKILL_CATALOG } from "../data/skillCatalog.js";
import { normalizeSkillLabel, resolveSkill, canonicalList, nsrpOptionsFor, catalogItemsFor } from "./skillCatalog.js";
import { TWENTY_FIRST_CENTURY_SKILLS, TECHNICAL_SKILLS_INFORMAL, OTHERS } from "../constants/nsrpOptions.js";

// The client and the server must read the catalog the same way (server/utils/skillCatalog.js).
const require = createRequire(import.meta.url);
const server = require("../../../server/utils/skillCatalog.js");

test("the client's catalog data is the server's", () => {
  assert.deepEqual(SKILL_CATALOG, server.getCatalog());
});

test("normalization and resolution agree with the server", () => {
  for (const text of ["  Customer   Service ", "Self-Motivation", "Driver's License!", "Training & Development", "Team Work", "NBI clearance", "Fire Knife Dancing", ""]) {
    assert.equal(normalizeSkillLabel(text), server.normalizeSkillLabel(text));
    const mine = resolveSkill(text);
    const theirs = server.resolveSkill(text);
    assert.deepEqual(mine && { id: mine.id, label: mine.label, custom: mine.custom }, theirs && { id: theirs.id, label: theirs.label, custom: theirs.custom });
  }
});

test("pickers read the catalog: personal skills, TESDA and clearances", () => {
  assert.ok(catalogItemsFor("skills").every((item) => item.type === "skill" && item.skillId));
  assert.deepEqual(catalogItemsFor("clearances").map((item) => item.value), ["Barangay Clearance", "NBI Clearance", "Police Clearance"]);
  assert.ok(catalogItemsFor("tesda").some((item) => item.value === "PRC Professional License" && item.type === "license"));
});

test("the jobseeker's NSRP lists come from the catalog in form order, and suggestions use catalog wording", () => {
  assert.deepEqual(nsrpOptionsFor("twentyFirstCentury").map((o) => o.value), TWENTY_FIRST_CENTURY_SKILLS);
  assert.deepEqual(nsrpOptionsFor("technicalInformal").map((o) => o.value), TECHNICAL_SKILLS_INFORMAL.filter((s) => s !== OTHERS));
  assert.deepEqual(canonicalList(["Team Work", "teamwork", "Troubleshooting"]), ["Teamwork", "Troubleshooting"]);
});

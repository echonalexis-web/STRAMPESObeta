import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as client from "./nsrpOptions.js";

// Drift guard: the client lists must equal server/data/nsrpOptions.js value for value,
// in the same order (the server accepts only those values on save).
const require = createRequire(import.meta.url);
const server = require("../../../server/data/nsrpOptions.js");

test("client NSRP Rev 3 option lists mirror the server lists exactly", () => {
  const lists = [
    "TWENTY_FIRST_CENTURY_SKILLS",
    "TECHNICAL_SKILLS_INFORMAL",
    "LANGUAGE_TESTS",
    "DIALECTS",
    "PESO_PROGRAMS",
    "EDUCATION_LEVELS_REV3",
    "APPOINTMENT_STATUSES",
  ];
  for (const name of lists) {
    assert.ok(Array.isArray(client[name]), `client ${name} missing`);
    assert.deepEqual([...client[name]], [...server[name]], name);
  }
});

test("client NSRP Rev 3 scalar constants mirror the server", () => {
  for (const name of ["OTHERS", "TWENTY_FIRST_CENTURY_SKILLS_REQUIRED", "NSRP_FORM_VERSION"]) {
    assert.equal(client[name], server[name], name);
  }
});

test("the client exports no list the server does not have", () => {
  for (const name of Object.keys(client)) {
    assert.ok(name in server, `${name} is exported by the client but not by the server`);
  }
});

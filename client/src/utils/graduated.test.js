import test from "node:test";
import assert from "node:assert/strict";
import { formatGraduated } from "./graduated.js";

test("yyyy-mm and yyyy-mm-dd print as 'Mon yyyy'", () => {
  assert.equal(formatGraduated("2020-03"), "Mar 2020");
  assert.equal(formatGraduated("2019-12-31"), "Dec 2019");
  assert.equal(formatGraduated("1999-01"), "Jan 1999");
});

test("plain years and free text are returned unchanged", () => {
  assert.equal(formatGraduated("2019"), "2019");
  assert.equal(formatGraduated("Batch 2015"), "Batch 2015");
  assert.equal(formatGraduated("2020-13"), "2020-13");
  assert.equal(formatGraduated("2020-00"), "2020-00");
});

test("empty and missing values give an empty string; spaces are trimmed", () => {
  assert.equal(formatGraduated(""), "");
  assert.equal(formatGraduated(null), "");
  assert.equal(formatGraduated(undefined), "");
  assert.equal(formatGraduated("  2020-03  "), "Mar 2020");
});

import { buildInitialResumeSections } from "./resumeDerivation.js";

test("the resume education text prints the graduation month readably and keeps a legacy year", () => {
  const education = (yearGraduated) =>
    buildInitialResumeSections({}, { course: "BSIT", schoolAttended: "MSC", yearGraduated }).find((s) => s.id === "education").content;
  assert.equal(education("2020-03"), "BSIT — MSC (Mar 2020)");
  assert.equal(education("2019"), "BSIT — MSC (2019)");
  assert.equal(education(""), "BSIT — MSC");
});

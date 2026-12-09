import test from "node:test";
import assert from "node:assert/strict";
import { isValidRating, examDateMode } from "./eligibilityFields.js";

test("rating accepts 0 to 100 with up to 2 decimals and rejects the rest", () => {
  for (const ok of ["0", "80", "82.5", "100", "80.25", ""]) assert.equal(isValidRating(ok), true, ok);
  for (const bad of ["-1", "100.5", "82.555", "abc", "8 2", "82."]) assert.equal(isValidRating(bad), false, bad);
});

test("a saved CSE date that is not in the list opens in Other date mode", () => {
  const cse = "CSE - Professional Pen and Paper Test";
  assert.equal(examDateMode({ name: cse, examDate: "2021-05-02" }), "date");
  assert.equal(examDateMode({ name: cse, examDate: "2025-03-02" }), "list");
  assert.equal(examDateMode({ name: cse, examDate: "" }), "list");
  assert.equal(examDateMode({ name: cse, examDate: "" }, true), "date");
  assert.equal(examDateMode({ name: "PRC Board Exam", examDate: "2025-03-02" }), "date");
});

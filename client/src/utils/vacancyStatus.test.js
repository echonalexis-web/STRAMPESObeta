import test from "node:test";
import assert from "node:assert/strict";
import { vacancyStatusLabel } from "./vacancyStatus.js";

const NOW = new Date("2026-12-06");

test("open vacancy with slots left", () => {
  assert.equal(vacancyStatusLabel({ status: "active", slots: 3, remainingSlots: 2 }, NOW), "Open");
});

test("no slots left is Filled", () => {
  assert.equal(vacancyStatusLabel({ status: "active", slots: 2, remainingSlots: 0 }, NOW), "Filled");
  assert.equal(vacancyStatusLabel({ status: "closed", slots: 2, remainingSlots: 0 }, NOW), "Filled");
});

test("closed, archived and past-deadline are Closed", () => {
  assert.equal(vacancyStatusLabel({ status: "closed", slots: 2, remainingSlots: 1 }, NOW), "Closed");
  assert.equal(vacancyStatusLabel({ archived: true, slots: 2, remainingSlots: 1 }, NOW), "Closed");
  assert.equal(vacancyStatusLabel({ status: "active", applicationDeadline: "2026-01-01", slots: 1, remainingSlots: 1 }, NOW), "Closed");
});

test("draft and missing job", () => {
  assert.equal(vacancyStatusLabel({ status: "draft" }, NOW), "Draft");
  assert.equal(vacancyStatusLabel(null, NOW), "Open");
});

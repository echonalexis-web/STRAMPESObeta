import test from "node:test";
import assert from "node:assert/strict";
import { totalExperienceMonths, formatExperience } from "./workExperience.js";

const NOW = new Date("2026-12-06");

test("returns 0 for nothing usable", () => {
  assert.equal(totalExperienceMonths([], NOW), 0);
  assert.equal(totalExperienceMonths(undefined, NOW), 0);
  assert.equal(totalExperienceMonths([{ dateFrom: "", dateTo: "" }], NOW), 0);
});

test("adds separate jobs", () => {
  const months = totalExperienceMonths(
    [
      { dateFrom: "2020-01-01", dateTo: "2020-12-31" },
      { dateFrom: "2022-01-01", dateTo: "2022-06-30" },
    ],
    NOW
  );
  assert.equal(months, 18);
});

test("counts overlapping jobs once", () => {
  const months = totalExperienceMonths(
    [
      { dateFrom: "2020-01-01", dateTo: "2020-12-31" },
      { dateFrom: "2020-06-01", dateTo: "2021-06-30" },
    ],
    NOW
  );
  assert.equal(months, 18);
});

test("treats a missing end date as still working", () => {
  assert.equal(totalExperienceMonths([{ dateFrom: "2026-06-06" }], NOW), 6);
});

test("ignores backwards and future ranges", () => {
  assert.equal(totalExperienceMonths([{ dateFrom: "2021-01-01", dateTo: "2020-01-01" }], NOW), 0);
  assert.equal(totalExperienceMonths([{ dateFrom: "2030-01-01", dateTo: "2031-01-01" }], NOW), 0);
});

test("formatExperience formats years and months", () => {
  assert.equal(formatExperience(0), "");
  assert.equal(formatExperience(5), "5 months");
  assert.equal(formatExperience(12), "1 year");
  assert.equal(formatExperience(27), "2 years 3 months");
});

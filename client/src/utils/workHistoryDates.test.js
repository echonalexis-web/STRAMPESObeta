import test from "node:test";
import assert from "node:assert/strict";
import {
  currentMonthIso,
  workHistoryEntryErrors,
  workHistoryDateErrors,
  trainingEntryErrors,
  trainingDateErrors,
  workHistoryFromField,
  workHistoryToField,
  trainingFromField,
  trainingToField,
  WORK_HISTORY_FROM_PREFIX,
  WORK_HISTORY_TO_PREFIX,
  TRAINING_TO_PREFIX,
} from "./workHistoryDates.js";

const NOW = new Date(2026, 11, 8); // 8 Dec 2026, local time

test("currentMonthIso is yyyy-mm in local time", () => {
  assert.equal(currentMonthIso(NOW), "2026-12");
  assert.equal(currentMonthIso(new Date(2026, 0, 31)), "2026-01");
});

test("field names are per row and use the exported prefixes", () => {
  assert.equal(workHistoryFromField(2), `${WORK_HISTORY_FROM_PREFIX}2`);
  assert.equal(workHistoryToField(2), `${WORK_HISTORY_TO_PREFIX}2`);
  assert.equal(trainingFromField(0), "trainingDurationFrom-0");
  assert.equal(trainingToField(1), `${TRAINING_TO_PREFIX}1`);
});

test("work history: FROM in the future is rejected, the current month is fine", () => {
  assert.equal(workHistoryEntryErrors({ dateFrom: "2027-01", dateTo: "" }, { now: NOW }).from.key, "wizardErrors.workHistoryFromFuture");
  assert.equal(workHistoryEntryErrors({ dateFrom: "2026-12", dateTo: "" }, { now: NOW }).from, undefined);
  assert.equal(workHistoryEntryErrors({ dateFrom: "2020-03", dateTo: "" }, { now: NOW }).from, undefined);
});

test("work history: TO before FROM is rejected, same month and later are fine", () => {
  const early = workHistoryEntryErrors({ dateFrom: "2020-03", dateTo: "2020-02" }, { now: NOW });
  assert.equal(early.to.key, "wizardErrors.workHistoryToBeforeFrom");
  assert.equal(early.from, undefined);
  assert.equal(workHistoryEntryErrors({ dateFrom: "2020-03", dateTo: "2020-03" }, { now: NOW }).to, undefined);
  assert.equal(workHistoryEntryErrors({ dateFrom: "2020-03", dateTo: "2021-01" }, { now: NOW }).to, undefined);
});

test("work history: TO empty means still working and is always fine", () => {
  assert.deepEqual(workHistoryEntryErrors({ dateFrom: "2020-03", dateTo: "" }, { now: NOW }), {});
  assert.deepEqual(workHistoryEntryErrors({ dateFrom: "2020-03" }, { now: NOW }), {});
  assert.deepEqual(workHistoryEntryErrors({ dateFrom: "", dateTo: "2019-01" }, { now: NOW }), {});
  assert.deepEqual(workHistoryEntryErrors({}, { now: NOW }), {});
  assert.deepEqual(workHistoryEntryErrors(null, { now: NOW }), {});
});

test("work history: legacy yyyy-mm-dd values compare by month and unreadable values are ignored", () => {
  assert.equal(workHistoryEntryErrors({ dateFrom: "2020-03-31", dateTo: "2020-03-01" }, { now: NOW }).to, undefined);
  assert.equal(workHistoryEntryErrors({ dateFrom: "2020-03-31", dateTo: "2020-02-28" }, { now: NOW }).to.key, "wizardErrors.workHistoryToBeforeFrom");
  assert.equal(workHistoryEntryErrors({ dateFrom: "2027-02-01", dateTo: "" }, { now: NOW }).from.key, "wizardErrors.workHistoryFromFuture");
  assert.deepEqual(workHistoryEntryErrors({ dateFrom: "2019", dateTo: "garbage" }, { now: NOW }), {});
});

test("workHistoryDateErrors keys each message by row, FROM before TO", () => {
  const rows = [
    { dateFrom: "2020-01", dateTo: "2020-06" },
    { dateFrom: "2030-01", dateTo: "2029-01" },
    { dateFrom: "2021-05", dateTo: "2021-01" },
  ];
  const errors = workHistoryDateErrors(rows, { now: NOW });
  assert.deepEqual(Object.keys(errors), ["workHistoryDateFrom-1", "workHistoryDateTo-1", "workHistoryDateTo-2"]);
  assert.equal(errors["workHistoryDateFrom-1"].key, "wizardErrors.workHistoryFromFuture");
  assert.equal(errors["workHistoryDateTo-2"].key, "wizardErrors.workHistoryToBeforeFrom");
  assert.deepEqual(workHistoryDateErrors(undefined, { now: NOW }), {});
});

test("workHistoryDateErrors skips an entry whose dates match one already saved (legacy data can still save)", () => {
  const legacy = { dateFrom: "2020-05", dateTo: "2020-01", companyName: "Old Co" };
  const original = [legacy];
  // unchanged, even after the list was re-sorted to a different position
  assert.deepEqual(workHistoryDateErrors([{ dateFrom: "2024-01", dateTo: "" }, { ...legacy, companyName: "Edited name" }], { original, now: NOW }), {});
  // changed dates on the same entry are checked again
  const edited = workHistoryDateErrors([{ ...legacy, dateTo: "2020-02" }], { original, now: NOW });
  assert.equal(edited["workHistoryDateTo-0"].key, "wizardErrors.workHistoryToBeforeFrom");
  // a new entry is checked
  assert.equal(workHistoryDateErrors([legacy, { dateFrom: "2031-01", dateTo: "" }], { original, now: NOW })["workHistoryDateFrom-1"].key, "wizardErrors.workHistoryFromFuture");
});

test("training: TO before FROM is rejected, same day or later is fine, blank is fine", () => {
  assert.equal(trainingEntryErrors({ durationFrom: "2022-05-10", durationTo: "2022-05-09" }).to.key, "wizardErrors.trainingToBeforeFrom");
  assert.equal(trainingEntryErrors({ durationFrom: "2022-05-10", durationTo: "2022-05-10" }).to, undefined);
  assert.equal(trainingEntryErrors({ durationFrom: "2022-05-10", durationTo: "2022-06-01" }).to, undefined);
  assert.deepEqual(trainingEntryErrors({ durationFrom: "2022-05-10", durationTo: "" }), {});
  assert.deepEqual(trainingEntryErrors({ durationFrom: "", durationTo: "2022-05-10" }), {});
});

test("training: legacy yyyy-mm values compare by month", () => {
  assert.equal(trainingEntryErrors({ durationFrom: "2022-05", durationTo: "2022-05-31" }).to, undefined);
  assert.equal(trainingEntryErrors({ durationFrom: "2022-05", durationTo: "2022-04" }).to.key, "wizardErrors.trainingToBeforeFrom");
  assert.equal(trainingEntryErrors({ durationFrom: "2022-05-20", durationTo: "2022-05" }).to, undefined);
  assert.deepEqual(trainingEntryErrors({ durationFrom: "May", durationTo: "2020" }), {});
});

test("trainingDateErrors is keyed by row and skips unchanged entries", () => {
  const bad = { durationFrom: "2022-05-10", durationTo: "2022-01-01" };
  assert.deepEqual(Object.keys(trainingDateErrors([{}, bad])), ["trainingDurationTo-1"]);
  assert.deepEqual(trainingDateErrors([bad], { original: [bad] }), {});
  assert.deepEqual(Object.keys(trainingDateErrors([{ ...bad, durationTo: "2022-02-01" }], { original: [bad] })), ["trainingDurationTo-0"]);
});

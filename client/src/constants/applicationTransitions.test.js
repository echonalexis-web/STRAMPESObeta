import test from "node:test";
import assert from "node:assert/strict";
import { canTransition, nextStatuses, canonicalStatus, hasHiredApplication, pickableStatuses, canScheduleInterview, interviewHasPassed } from "./applicationTransitions.js";

test("the page offers only the valid moves", () => {
  assert.deepEqual(nextStatuses("pending"), []);
  assert.deepEqual(nextStatuses("under_review"), ["shortlisted", "rejected"]);
  assert.deepEqual(nextStatuses("shortlisted"), ["interview_scheduled", "rejected"]);
  assert.deepEqual(nextStatuses("interview_scheduled"), ["interviewed", "rejected"]);
  assert.deepEqual(nextStatuses("interviewed"), ["hired", "rejected"]);
  assert.equal(canTransition("shortlisted", "hired"), false);
  assert.equal(canTransition("pending", "hired"), false);
  assert.deepEqual(nextStatuses("hired"), []);
  assert.deepEqual(nextStatuses("rejected"), []);
});

test("older status names read as the step they stood for", () => {
  assert.equal(canonicalStatus("under_review"), "under_review");
  assert.equal(canonicalStatus("Reviewed"), "under_review");
  assert.equal(canonicalStatus("Approved"), "shortlisted");
  assert.equal(canTransition("under_review", "pending"), false);
  assert.equal(canTransition("under_review", "hired"), false);
  assert.equal(canTransition("approved", "interview_scheduled"), true);
});

test("the status list never offers interview scheduled, and offers interviewed only after the interview time", () => {
  const future = new Date(Date.now() + 3600000).toISOString();
  const past = new Date(Date.now() - 3600000).toISOString();
  assert.deepEqual(pickableStatuses({ status: "shortlisted" }), ["rejected"]);
  assert.deepEqual(pickableStatuses({ status: "interview_scheduled", interview: { scheduledAt: future } }), ["rejected"]);
  assert.deepEqual(pickableStatuses({ status: "interview_scheduled", interview: { scheduledAt: past } }), ["interviewed", "rejected"]);
  assert.deepEqual(pickableStatuses({ status: "interviewed" }), ["hired", "rejected"]);
  assert.equal(interviewHasPassed({ interview: { scheduledAt: past } }), true);
  assert.equal(interviewHasPassed({}), false);
});

test("an interview can be scheduled only for a shortlisted application or one that has an interview", () => {
  assert.equal(canScheduleInterview("shortlisted"), true);
  assert.equal(canScheduleInterview("interview_scheduled"), true);
  for (const status of ["pending", "under_review", "interviewed", "hired", "rejected"]) assert.equal(canScheduleInterview(status), false);
});

test("a hired application on any job is detected", () => {
  assert.equal(hasHiredApplication([{ status: "pending" }, { status: "Accepted" }]), true);
  assert.equal(hasHiredApplication([{ status: "pending" }, { status: "rejected" }]), false);
  assert.equal(hasHiredApplication(undefined), false);
});

test("a hire whose employment ended no longer blocks applying", () => {
  assert.equal(hasHiredApplication([{ status: "hired", employmentEndedAt: "2026-12-01T00:00:00Z" }]), false);
  assert.equal(hasHiredApplication([{ status: "hired", employmentEndedAt: "2026-12-01" }, { status: "hired" }]), true);
});

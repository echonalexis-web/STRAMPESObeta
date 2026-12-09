// Ending a hire's employment (the application stays "hired"; it gets an end date and a reason).
// Used by the employer's "End employment" and by the applicant's own "I'm no longer employed here".
const JobApplication = require("../models/JobApplication");
const JobseekerProfile = require("../models/JobseekerProfile");
const logger = require("../utils/logger");
const { HIRED_VALUES } = require("../data/applicationTransitions");
const { recordEmploymentEnd } = require("./applicationStatusService");
const { END_REASONS, PROFILE_REASON } = require("../data/employmentEnd");

const NOTE_MAX = 300;

// { reason, endedAt, note } from a request body, or { error } to answer with a 400.
const parseEnd = (body = {}, hiredAt = null, now = new Date()) => {
  const reason = String(body.reason || "").trim();
  if (!END_REASONS.includes(reason)) return { error: "Choose why the employment ended." };
  let endedAt = now;
  if (body.endedAt) {
    endedAt = new Date(body.endedAt);
    if (Number.isNaN(endedAt.getTime())) return { error: "The end date is not valid." };
    if (endedAt.getTime() > now.getTime() + 60 * 1000) return { error: "The end date cannot be in the future." };
    if (hiredAt && endedAt.getTime() < new Date(hiredAt).getTime() - 24 * 60 * 60 * 1000) {
      return { error: "The end date cannot be before the hire date." };
    }
  }
  const note = String(body.note || "").trim().slice(0, NOTE_MAX);
  return { reason, endedAt, note };
};

// Saves the end (the write itself lives in applicationStatusService.js, the one place that writes application state).
const recordEnd = (applicationId, fields) => recordEmploymentEnd(applicationId, fields);

// The applicant has no job through us any more: their profile reads unemployed, with the reason when
// it maps onto the profile's own list. Skipped when they are still hired somewhere else. Best effort:
// a failure here never undoes the end.
const syncProfile = async (applicantId, applicationId, reason) => {
  try {
    const stillHired = await JobApplication.exists({
      applicant: applicantId,
      _id: { $ne: applicationId },
      status: { $in: HIRED_VALUES },
      employmentEndedAt: null,
    });
    if (stillHired) return;
    const set = { employmentStatus: "unemployed" };
    if (PROFILE_REASON[reason]) set.unemploymentReason = PROFILE_REASON[reason];
    await JobseekerProfile.updateOne({ userId: applicantId }, { $set: set });
  } catch (error) {
    logger.warn(`employment end: profile sync failed for ${applicantId}: ${error.message}`);
  }
};

module.exports = { parseEnd, recordEnd, syncProfile, NOTE_MAX };

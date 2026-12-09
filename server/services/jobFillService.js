// A vacancy is "filled" when hired applicants reach its slots. Filled postings leave the
// feed (they are closed and archived with reason quota_reached) and take no more hires.
const logger = require("../utils/logger");

const HIRED = ["hired", "Hired", "accepted", "Accepted"];

// { slots, hired, full } for a vacancy id. Never throws: a failed lookup reads as "not full",
// so a database hiccup cannot block an employer's hire.
const fillState = async (vacancyId) => {
  try {
    const JobVacancy = require("../models/JobVacancy");
    const JobApplication = require("../models/JobApplication");
    const job = await JobVacancy.findById(vacancyId).select("slots archived status");
    if (!job) return { slots: 0, hired: 0, full: false, job: null };
    const slots = Number(job.slots || 0);
    const hired = await JobApplication.countDocuments({ vacancy: vacancyId, status: { $in: HIRED }, employmentEndedAt: null });
    return { slots, hired, full: slots > 0 && hired >= slots, job };
  } catch (error) {
    logger.warn(`fillState failed for ${vacancyId}: ${error.message}`);
    return { slots: 0, hired: 0, full: false, job: null };
  }
};

// After a hire: when every slot is taken, close and archive the posting as filled.
const closeJobIfFilled = async (vacancyId, io = null) => {
  try {
    const state = await fillState(vacancyId);
    if (!state.full || !state.job || state.job.archived) return false;
    const { archiveJobRecord } = require("../controllers/jobController");
    await archiveJobRecord(state.job, "quota_reached", io, { closedBy: "employer" });
    return true;
  } catch (error) {
    logger.warn(`closeJobIfFilled failed for ${vacancyId}: ${error.message}`);
    return false;
  }
};

module.exports = { fillState, closeJobIfFilled };

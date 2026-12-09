const JobVacancy = require("../models/JobVacancy");
const { cleanHiringManagerName } = require("../utils/hiringManager");
const JobApplication = require("../models/JobApplication");
const { setApplicationStatus, saveStatusChange, hasActiveHire } = require("../services/applicationStatusService");
const { withdrawOthersAfterHire } = require("../services/hireFollowUpService");
const { TRANSITIONS, canonicalStatus, transitionError } = require("../data/applicationTransitions");
const Message = require("../models/Message");
const { ensureConversationBetweenUsers } = require("./messageController");
const JobseekerProfile = require("../models/JobseekerProfile");
const User = require("../models/User");
const Follow = require("../models/Follow");
const { createNotificationForUser } = require("../services/notificationService");
const { MIN_ACCOUNT_AGE, getAgeTier, TIERS } = require("../utils/age");
const { logAuditEvent } = require("../services/auditService");
const { validateJobPostingLocation } = require("../utils/locationGuard");
const { runPostCommit } = require("../utils/postCommit");
const SystemSettings = require("../models/SystemSettings");
const { sendError } = require("../utils/sendError");
const { resolveRelationship, projectJobseeker, projectApplicant } = require("../services/profileProjection");
const { resolveCover } = require("../services/bannerTemplateService");
const archivedJobs = require("../services/archivedJobsService");
const { fillState, closeJobIfFilled } = require("../services/jobFillService");
const { parseEnd, recordEnd, syncProfile } = require("../services/employmentEndService");
const { END_REASON_LABELS } = require("../data/employmentEnd");
const { HIRED_VALUES: HIRED_STATUS_VALUES } = require("../data/applicationTransitions");
const { REJECTION_REASONS, NO_SHOW_REASON, resolveReason } = require("../data/applicationReasons");

// Applies the optional rejection reason from a status-update body to an application.
// Leaving "rejected" clears it. Returns an error message, or null when fine.
const applyRejectionReason = (application, status, body = {}) => {
  if (status !== "rejected") {
    application.rejectionReason = "";
    application.rejectionReasonOther = "";
    return null;
  }
  // No reason in the request (e.g. only the note was edited): keep what is stored.
  if (body.rejectionReason === undefined) return null;
  const result = resolveReason(REJECTION_REASONS, body.rejectionReason, body.rejectionReasonOther);
  if (!result.ok) return result.message;
  application.rejectionReason = result.reason;
  application.rejectionReasonOther = result.reasonOther;
  return null;
};

// "Position already filled" (or the free text for Other) as a short sentence for notifications.
const describeRejection = (application) => {
  const reason = application.rejectionReason === "Other"
    ? application.rejectionReasonOther
    : application.rejectionReason;
  return reason ? ` Reason: ${reason}.` : "";
};

// Fields an applicant list may populate. Resume, resume file, ID file and the
// whole JobseekerProfile are NOT part of an application list: the application
// carries its own resume, and everything else goes through projectApplicant.
const APPLICANT_POPULATE_FIELDS = "name email phone address skills isActive profileImage privacy.profileVisibility workExperience educationalAttainment";

// Replace the populated applicant on an application with its projected form.
const shapeApplicant = (appObj, profile) => {
  if (!appObj || !appObj.applicant) return appObj;
  appObj.applicant = projectApplicant({
    user: appObj.applicant,
    profile: profile || null,
    includePhoto: appObj.includePhoto === true,
  });
  return appObj;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
// How many days before the auto-close cutoff the "about to close" warning
// fires (capped to the configured window itself, so a very short
// `autoCloseDays` never produces a negative lead time).
const EXPIRY_WARNING_LEAD_DAYS = 3;

const EDUCATION_LEVELS = [
  "Elementary Graduate",
  "High School Graduate",
  "Senior High School Graduate",
  "Vocational / TESDA",
  "College Undergraduate",
  "College Graduate",
  "Master's Degree",
  "Doctorate",
];

const getUserId = (req) => req.user._id || req.user.id;

// Statuses (including legacy capitalized variants still present on older
// documents) past which an application is closed — scheduling or
// rescheduling an interview no longer makes sense.
const CLOSED_APPLICATION_STATUSES = ["rejected", "Rejected", "hired", "Accepted", "withdrawn"];

// An application can be given an interview only while it is shortlisted (first interview) or already
// has one scheduled (reschedule). Scheduling moves a shortlisted application to interview_scheduled.
const SCHEDULABLE_STATUSES = ["shortlisted", "interview_scheduled"];
const canScheduleInterview = (application) => SCHEDULABLE_STATUSES.includes(canonicalStatus(application.status));
// True once the scheduled interview time is behind us.
const interviewHasPassed = (application) => {
  const at = application.interview?.scheduledAt;
  return Boolean(at) && new Date(at) <= new Date();
};
// "interview_scheduled" reads as "interview scheduled" in messages to the applicant.
const statusWords = (status) => String(status).replace(/_/g, " ");

const autoCloseOverdueJobsForEmployer = async (employerId, io = null) => {
  const now = new Date();

  const overdueJobs = await JobVacancy.find({
    employer: employerId,
    status: "active",
    applicationDeadline: { $ne: null, $lt: now },
  }).select("_id title");

  if (overdueJobs.length === 0) return;

  await JobVacancy.updateMany(
    { _id: { $in: overdueJobs.map((job) => job._id) } },
    { $set: { status: "closed", closedAt: now, closeReason: "expired", closedBy: "system" } }
  );

  await Promise.all(
    overdueJobs.map((job) =>
      createNotificationForUser({
        recipientId: employerId,
        type: "system",
        title: "Job listing auto-closed",
        message: `"${job.title}" passed its application deadline and was automatically closed.`,
        relatedEntityType: "job",
        relatedEntityId: job._id,
        actionUrl: "/employer",
        metadata: { jobTitle: job.title },
        io,
      })
    )
  );
};

// Lazy sweep for the "auto-close a vacancy after N days of inactivity"
// System Preference (superadmin-configured, see SystemSettings). Runs on
// every employer dashboard/stats load rather than on a schedule — there is
// no cron infrastructure in this backend, and re-checking on read keeps this
// simple and always-correct-on-next-view.
//
// "Inactivity" is defined as: no new application received in the configured
// window (not "not edited" — JobVacancy.updatedAt is a plain field this
// codebase never bumps on save, so it can't be used as a last-activity
// signal). A job with zero applications ever, older than the window, counts
// as inactive from the moment it's posted.
const applyInactivityAutoCloseForEmployer = async (employerId, io = null) => {
  const settings = await SystemSettings.getSingleton();
  const autoCloseDays = Number(settings.autoCloseDays) || 30;
  if (autoCloseDays <= 0) return;

  const now = new Date();
  const closeCutoff = new Date(now.getTime() - autoCloseDays * MS_PER_DAY);
  const warnLeadDays = Math.min(EXPIRY_WARNING_LEAD_DAYS, autoCloseDays);
  const warnCutoff = new Date(now.getTime() - (autoCloseDays - warnLeadDays) * MS_PER_DAY);

  const activeJobs = await JobVacancy.find({
    employer: employerId,
    status: "active",
    archived: { $ne: true },
  }).select("_id title createdAt expiryWarnedAt");

  if (activeJobs.length === 0) return;

  const jobIds = activeJobs.map((job) => job._id);
  const lastApplicationByJob = await JobApplication.aggregate([
    { $match: { vacancy: { $in: jobIds } } },
    { $group: { _id: "$vacancy", lastAppliedAt: { $max: "$appliedAt" } } },
  ]);
  const lastActivityMap = new Map(
    lastApplicationByJob.map((row) => [String(row._id), row.lastAppliedAt])
  );

  const toClose = [];
  const toWarn = [];
  for (const job of activeJobs) {
    const lastActivity = lastActivityMap.get(String(job._id)) || job.createdAt;
    if (lastActivity < closeCutoff) {
      toClose.push(job);
    } else if (lastActivity < warnCutoff && !job.expiryWarnedAt) {
      toWarn.push(job);
    }
  }

  if (toClose.length > 0) {
    await JobVacancy.updateMany(
      { _id: { $in: toClose.map((job) => job._id) } },
      { $set: { status: "closed", closedAt: now, closeReason: "inactivity", closedBy: "system" } }
    );
    await Promise.all(
      toClose.map((job) =>
        createNotificationForUser({
          recipientId: employerId,
          type: "system",
          title: "Job listing auto-closed",
          message: `"${job.title}" received no new applications for ${autoCloseDays} days and was automatically closed.`,
          relatedEntityType: "job",
          relatedEntityId: job._id,
          actionUrl: "/employer",
          metadata: { jobTitle: job.title },
          io,
        })
      )
    );
  }

  if (toWarn.length > 0) {
    await JobVacancy.updateMany(
      { _id: { $in: toWarn.map((job) => job._id) } },
      { $set: { expiryWarnedAt: now } }
    );
    await Promise.all(
      toWarn.map((job) =>
        createNotificationForUser({
          recipientId: employerId,
          type: "system",
          title: "Job listing closing soon",
          message: `"${job.title}" has received no new applications recently and will auto-close soon unless it gets one.`,
          relatedEntityType: "job",
          relatedEntityId: job._id,
          actionUrl: "/employer",
          metadata: { jobTitle: job.title },
          io,
          preferenceKey: "notifyJobExpiring",
        })
      )
    );
  }
};

// Helper to format qualifications for response
const formatQualifications = (qualifications) => {
  if (!qualifications || !Array.isArray(qualifications)) return [];
  // Read-time fallback: a posting saved before the skills catalog has no skillId yet; it gets one here
  // (value stays the display label, now the catalog label when the skill is in the catalog).
  return stampQualifications(qualifications
    .filter(q => q && q.value)
    .map(q => (typeof q.toObject === "function" ? q.toObject() : q)))
    .sort((a, b) => (a.order || 0) - (b.order || 0));
};

// Mirrors the client-side cap in utils/qualifications.js (MAX_SKILL_QUALIFICATIONS)
// — enforced here too so the limit can't be bypassed by calling the API directly.
const MAX_SKILL_QUALIFICATIONS = 8;
const { normalizeQualificationList } = require("../utils/qualificationRules");
const { stampQualifications } = require("../utils/skillRefs");

// Upper bound for bulk status/interview requests: well above any one job's
// realistic applicant list, low enough that one call can't run a giant $in.
const MAX_BULK_APPLICATIONS = 500;
// Hiring someone who already holds a hire elsewhere (their other applications are withdrawn when they are hired,
// so this only catches a race or old data).
const ALREADY_HIRED_ELSEWHERE = { code: "ALREADY_HIRED_ELSEWHERE", message: "This applicant is already hired for another job." };

const isSkillQualification = (q) => {
  const type = String(q?.type || "").trim().toLowerCase();
  return type === "skill" || type === "other" || !type;
};
const countSkillQualifications = (list) =>
  (Array.isArray(list) ? list : []).filter(isSkillQualification).length;

const VALID_WORK_NATURES = ["remote", "onsite", "hybrid"];

// Builds a human-readable "PHP X - Y" (or "PHP X") string from numeric
// salaryMin/salaryMax so cards/listings still have something to display
// even though the source of truth is now the numeric fields.
const formatSalaryDisplay = (salaryMin, salaryMax) => {
  const hasMin = Number.isFinite(salaryMin);
  const hasMax = Number.isFinite(salaryMax);
  if (!hasMin && !hasMax) return "";
  const fmt = (n) => `PHP ${Number(n).toLocaleString("en-PH")}`;
  if (hasMin && hasMax && salaryMin !== salaryMax) return `${fmt(salaryMin)} - ${fmt(salaryMax)}`;
  return fmt(hasMin ? salaryMin : salaryMax);
};

// Parses salaryMin/salaryMax out of a request body. A field is only present
// on the returned object if the caller sent the key at all: an explicit
// null/"" means "clear this field" (resolves to null), while an omitted key
// means "leave the existing value alone" and is left off the result.
const parseSalaryRange = (body) => {
  const result = {};
  if (body.salaryMin !== undefined) {
    result.salaryMin = body.salaryMin === null || body.salaryMin === "" ? null : Number(body.salaryMin);
  }
  if (body.salaryMax !== undefined) {
    result.salaryMax = body.salaryMax === null || body.salaryMax === "" ? null : Number(body.salaryMax);
  }
  return result;
};

// Pulls the structured "basic requirements" block out of a request body.
// Follows parseSalaryRange's convention: a key lands on the result only if the
// caller actually sent it, so partial updates leave untouched fields alone.
// An explicit null / "" clears the field.
const parseBasicRequirements = (body) => {
  const out = {};
  const num = (v) => (v === null || v === "" || v === undefined ? null : Number(v));

  if (body.minAge !== undefined) out.minAge = num(body.minAge);
  if (body.maxAge !== undefined) out.maxAge = num(body.maxAge);
  if (body.minExperienceYears !== undefined) out.minExperienceYears = num(body.minExperienceYears);
  if (body.minEducationLevel !== undefined) {
    out.minEducationLevel = EDUCATION_LEVELS.includes(body.minEducationLevel)
      ? body.minEducationLevel
      : null;
  }
  if (body.educationOrEquivalentExperience !== undefined) {
    out.educationOrEquivalentExperience = Boolean(body.educationOrEquivalentExperience);
  }
  if (body.languageRequirements !== undefined) {
    out.languageRequirements = Array.isArray(body.languageRequirements)
      ? body.languageRequirements
          .filter((l) => l && l.language)
          .map((l) => ({
            language: String(l.language).trim(),
            read: Boolean(l.read),
            write: Boolean(l.write),
            speak: Boolean(l.speak),
            understand: Boolean(l.understand),
            required: l.required !== false,
          }))
      : [];
  }
  return out;
};

// Validates an *effective* basic-requirements object (incoming values merged
// over whatever the job already has). Returns an error string, or null if OK.
const validateBasicRequirements = (reqs) => {
  if (reqs.minAge != null && (!Number.isFinite(reqs.minAge) || reqs.minAge < MIN_ACCOUNT_AGE)) {
    return `Minimum age cannot be below ${MIN_ACCOUNT_AGE}`;
  }
  if (reqs.maxAge != null && !Number.isFinite(reqs.maxAge)) {
    return "Maximum age must be a number";
  }
  if (reqs.minAge != null && reqs.maxAge != null && reqs.minAge > reqs.maxAge) {
    return "Minimum age cannot be greater than maximum age";
  }
  if (
    reqs.minExperienceYears != null &&
    (!Number.isFinite(reqs.minExperienceYears) || reqs.minExperienceYears < 0)
  ) {
    return "Minimum experience must be zero or a positive number";
  }
  return null;
};

// ---------------------------------------------------------------------
// Get all jobs for the logged-in employer
// ---------------------------------------------------------------------
exports.getEmployerJobs = async (req, res) => {
  try {
    const employerId = getUserId(req);
    await autoCloseOverdueJobsForEmployer(employerId, req.app.get("io"));
    await applyInactivityAutoCloseForEmployer(employerId, req.app.get("io"));

    const jobs = await JobVacancy.find({ employer: employerId }).sort({ createdAt: -1 });

    const jobsWithCounts = await Promise.all(
      jobs.map(async (job) => {
        const applicantCount = await JobApplication.countDocuments({ vacancy: job._id });
        const jobObj = job.toObject();
        jobObj.qualifications = formatQualifications(jobObj.qualifications);
        return {
          ...jobObj,
          applicantCount,
        };
      })
    );

    return res.json(jobsWithCounts);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch employer jobs" });
  }
};

// ---------------------------------------------------------------------
// GET /employer/jobs/archived
// The Archived tab: this employer's closed jobs with server-computed status, close
// reason, funnel, hired people (id, name, photo only), filters, sort, pagination and
// stats. Read-only (the sweeps still run through GET /employer/jobs).
// ---------------------------------------------------------------------
const ARCHIVED_DEFAULT_LIMIT = 10;
const ARCHIVED_MAX_LIMIT = 50;
const positiveInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

exports.getArchivedJobs = async (req, res) => {
  try {
    const employerId = getUserId(req);
    const limit = Math.min(positiveInt(req.query.limit, ARCHIVED_DEFAULT_LIMIT), ARCHIVED_MAX_LIMIT);
    const page = positiveInt(req.query.page, 1);
    const filter = archivedJobs.FILTERS.includes(req.query.filter) ? req.query.filter : "all";
    const sort = archivedJobs.SORTS.includes(req.query.sort) ? req.query.sort : "recent";
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 100) : "";

    // Scoped to the signed-in employer: other employers' jobs are never queried.
    const jobs = await JobVacancy.find({ employer: employerId, $or: [{ archived: true }, { status: "closed" }] })
      .select("title location slots createdAt closedAt archivedAt archiveReason archivedMetrics.archiveReason archivedMetrics.archivedAt closeReason closedBy applicationDeadline")
      .lean();

    const jobIds = jobs.map((j) => j._id);
    const applications = jobIds.length
      ? await JobApplication.find({ vacancy: { $in: jobIds }, status: { $ne: "withdrawn" } })
          .select("vacancy applicant status appliedAt statusUpdatedAt includePhoto")
          .lean()
      : [];
    const byJob = new Map();
    for (const app of applications) {
      const key = String(app.vacancy);
      if (!byJob.has(key)) byJob.set(key, []);
      byJob.get(key).push(app);
    }
    const hiredApplicantIds = [
      ...new Set(applications.filter((a) => archivedJobs.HIRED_STATUSES.includes(String(a.status || "").toLowerCase())).map((a) => String(a.applicant))),
    ];
    const users = hiredApplicantIds.length
      ? await User.find({ _id: { $in: hiredApplicantIds } }).select("name profileImage privacy.profileVisibility").lean()
      : [];
    const usersById = new Map(users.map((u) => [String(u._id), u]));

    const all = jobs.map((job) => archivedJobs.buildArchivedItem(job, byJob.get(String(job._id)) || [], usersById));
    const stats = archivedJobs.buildStats(all);
    const counts = archivedJobs.filterCounts(all);
    const listed = archivedJobs.applyListControls(all, { filter, sort, q });
    const items = listed.slice((page - 1) * limit, page * limit).map(archivedJobs.stripInternal);

    res.set("Cache-Control", "no-store");
    return res.json({ items, total: listed.length, page, limit, stats, counts });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch archived jobs" });
  }
};

// Normalizes `industry` into a deduped array of trimmed strings — the client
// sends an array (multi-industry selection), but a single string is still
// tolerated for any older caller.
const parseIndustries = (value) => {
  const list = Array.isArray(value) ? value : (value ? [value] : []);
  return [...new Set(list.map((v) => String(v).trim()).filter(Boolean))];
};

// ---------------------------------------------------------------------
// Create a new job
// ---------------------------------------------------------------------
exports.createJob = async (req, res) => {
  try {
    const employerId = getUserId(req);
    const { title, location, description, salary, qualifications, jobType, slots, applicationDeadline, industry, workNature } = req.body;

    if (!title || !location || !description) {
      return res.status(400).json({ message: "title, location, and description are required" });
    }
    const locationCheck = validateJobPostingLocation(location);
    if (!locationCheck.ok) return res.status(400).json(locationCheck.error);

    // Parse qualifications from JSON string if needed
    let parsedQualifications = [];
    if (qualifications) {
      try {
        parsedQualifications = typeof qualifications === "string"
          ? JSON.parse(qualifications)
          : qualifications;
      } catch (e) {
        return res.status(400).json({ message: "Invalid qualifications format" });
      }
    }

    // Validate qualifications
    if (!Array.isArray(parsedQualifications)) {
      return res.status(400).json({ message: "Qualifications must be an array" });
    }
    if (countSkillQualifications(parsedQualifications) > MAX_SKILL_QUALIFICATIONS) {
      return res.status(400).json({ message: `You can add up to ${MAX_SKILL_QUALIFICATIONS} skills` });
    }

    // Set order if not provided
    // Personal skills are always preferred (utils/qualificationRules.js).
    const processedQualifications = stampQualifications(normalizeQualificationList(parsedQualifications)).map((q, index) => ({
      ...q,
      order: q.order !== undefined ? q.order : index,
    }));

    const { salaryMin, salaryMax } = parseSalaryRange(req.body);
    if (salaryMin != null && !Number.isFinite(salaryMin)) {
      return res.status(400).json({ message: "Salary minimum must be a number" });
    }
    if (salaryMax != null && !Number.isFinite(salaryMax)) {
      return res.status(400).json({ message: "Salary maximum must be a number" });
    }
    if (salaryMin != null && salaryMax != null && salaryMin > salaryMax) {
      return res.status(400).json({ message: "Salary minimum cannot be greater than salary maximum" });
    }

    const salaryDisplay = salary ? String(salary).trim() : formatSalaryDisplay(salaryMin, salaryMax);

    const basicRequirements = parseBasicRequirements(req.body);
    const basicReqError = validateBasicRequirements(basicRequirements);
    if (basicReqError) {
      return res.status(400).json({ message: basicReqError });
    }

    const job = await JobVacancy.create({
      title: String(title).trim(),
      location: locationCheck.value,
      description: String(description).trim(),
      salary: salaryDisplay,
      salaryMin: salaryMin !== undefined ? salaryMin : null,
      salaryMax: salaryMax !== undefined ? salaryMax : null,
      qualifications: processedQualifications,
      jobType: jobType || "Full-time",
      slots: Number(slots) > 0 ? Number(slots) : 1,
      applicationDeadline: applicationDeadline ? new Date(applicationDeadline) : null,
      employer: employerId,
      status: "active",
      isActive: true,
      industry: parseIndustries(industry),
      workNature: VALID_WORK_NATURES.includes(workNature) ? workNature : null,
      hiringManagerName: cleanHiringManagerName(req.body.hiringManagerName),
      ...basicRequirements,
      updatedAt: new Date(),
    });

    const jobObj = job.toObject();
    jobObj.qualifications = formatQualifications(jobObj.qualifications);

    await logAuditEvent({
      req,
      actorId: employerId,
      actorRole: "employer",
      action: "employer.job.created",
      targetType: "job",
      targetId: String(job._id),
      severity: "info",
      metadata: { title: job.title },
    });

    return res.status(201).json(jobObj);
  } catch (error) {
    return res.status(500).json({ message: "Failed to create job" });
  }
};

// Both routes share parsing; ownership stays in the employer controller.
const applyJobUpdate = async (req, res, job, actorRole, action) => {
  // Parse qualifications from JSON string if needed
  let parsedQualifications = undefined;
  if (req.body.qualifications !== undefined) {
    try {
      parsedQualifications = typeof req.body.qualifications === "string"
        ? JSON.parse(req.body.qualifications)
        : req.body.qualifications;
    } catch (e) {
      return res.status(400).json({ message: "Invalid qualifications format" });
    }

    if (!Array.isArray(parsedQualifications)) {
      return res.status(400).json({ message: "Qualifications must be an array" });
    }
    if (countSkillQualifications(parsedQualifications) > MAX_SKILL_QUALIFICATIONS) {
      return res.status(400).json({ message: `You can add up to ${MAX_SKILL_QUALIFICATIONS} skills` });
    }

    parsedQualifications = stampQualifications(normalizeQualificationList(parsedQualifications)).map((q, index) => ({
      ...q,
      order: q.order !== undefined ? q.order : index,
    }));
  }

  if (req.body.location !== undefined) {
    const locationCheck = validateJobPostingLocation(req.body.location, job.location);
    if (!locationCheck.ok) return res.status(400).json(locationCheck.error);
    req.body.location = locationCheck.value;
  }

  const allowedFields = ["title", "location", "description", "jobType", "slots", "status", "applicationDeadline"];
  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      job[field] = req.body[field];
    }
  });

  if (req.body.industry !== undefined) {
    job.industry = parseIndustries(req.body.industry);
  }
  if (req.body.hiringManagerName !== undefined) {
    job.hiringManagerName = cleanHiringManagerName(req.body.hiringManagerName);
  }
  if (req.body.workNature !== undefined) {
    job.workNature = VALID_WORK_NATURES.includes(req.body.workNature) ? req.body.workNature : null;
  }

  const { salaryMin, salaryMax } = parseSalaryRange(req.body);
  if (salaryMin != null && !Number.isFinite(salaryMin)) {
    return res.status(400).json({ message: "Salary minimum must be a number" });
  }
  if (salaryMax != null && !Number.isFinite(salaryMax)) {
    return res.status(400).json({ message: "Salary maximum must be a number" });
  }
  const nextMin = salaryMin !== undefined ? salaryMin : job.salaryMin;
  const nextMax = salaryMax !== undefined ? salaryMax : job.salaryMax;
  if (Number.isFinite(nextMin) && Number.isFinite(nextMax) && nextMin > nextMax) {
    return res.status(400).json({ message: "Salary minimum cannot be greater than salary maximum" });
  }
  if (salaryMin !== undefined) job.salaryMin = salaryMin;
  if (salaryMax !== undefined) job.salaryMax = salaryMax;

  if (req.body.salary !== undefined) {
    job.salary = String(req.body.salary).trim();
  } else if (salaryMin !== undefined || salaryMax !== undefined) {
    // No explicit display string provided, but the numeric range changed —
    // regenerate the display string so it doesn't go stale.
    job.salary = formatSalaryDisplay(job.salaryMin, job.salaryMax);
  }

  if (req.body.qualifications !== undefined) {
    job.qualifications = parsedQualifications;
  }

  // Structured basic requirements (age / education / experience / language).
  const basicRequirements = parseBasicRequirements(req.body);
  if (Object.keys(basicRequirements).length > 0) {
    const effective = {
      minAge: "minAge" in basicRequirements ? basicRequirements.minAge : job.minAge,
      maxAge: "maxAge" in basicRequirements ? basicRequirements.maxAge : job.maxAge,
      minExperienceYears:
        "minExperienceYears" in basicRequirements
          ? basicRequirements.minExperienceYears
          : job.minExperienceYears,
    };
    const basicReqError = validateBasicRequirements(effective);
    if (basicReqError) {
      return res.status(400).json({ message: basicReqError });
    }
    Object.entries(basicRequirements).forEach(([key, value]) => {
      job[key] = value;
    });
  }

  if (req.body.status === "closed") {
    job.isActive = false;
  }
  if (req.body.status === "active") {
    job.isActive = true;
  }

  job.updatedAt = new Date();

  await job.save();
  const jobObj = job.toObject();
  jobObj.qualifications = formatQualifications(jobObj.qualifications);

  await logAuditEvent({
    req,
    actorId: getUserId(req),
    actorRole,
    action,
    targetType: "job",
    targetId: String(job._id),
    severity: "info",
  });

  return res.json(jobObj);
};

exports.applyJobUpdate = applyJobUpdate;

// ---------------------------------------------------------------------
// Update an existing job
// ---------------------------------------------------------------------
exports.updateJob = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { id } = req.params;

    const job = await JobVacancy.findById(id);
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    if (String(job.employer) !== employerId) {
      return res.status(403).json({ message: "You can only update your own job" });
    }

    return await applyJobUpdate(req, res, job, "employer", "employer.job.updated");
  } catch (error) {
    return res.status(500).json({ message: "Failed to update job" });
  }
};

// ---------------------------------------------------------------------
// Permanently delete a job and its applications
// ---------------------------------------------------------------------
exports.deleteJob = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { id } = req.params;

    const job = await JobVacancy.findById(id);
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    if (String(job.employer) !== employerId) {
      return res.status(403).json({ message: "You can only delete your own job" });
    }

    // Delete all applications for this job
    await JobApplication.deleteMany({ vacancy: id });

    // Delete the job itself
    await JobVacancy.findByIdAndDelete(id);

    await logAuditEvent({
      req,
      actorId: employerId,
      actorRole: "employer",
      action: "employer.job.deleted",
      targetType: "job",
      targetId: String(id),
      severity: "warning",
      metadata: { title: job.title },
    });

    return res.json({ message: "Job permanently deleted" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to delete job" });
  }
};

// ---------------------------------------------------------------------
// Get applicants for a specific job (with jobseeker profiles)
// ---------------------------------------------------------------------
exports.getApplicantsForJob = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { jobId } = req.params;

    const job = await JobVacancy.findById(jobId);
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    if (String(job.employer) !== employerId) {
      return res.status(403).json({ message: "You can only view applicants for your own jobs" });
    }

    let applications = await JobApplication.find({ vacancy: jobId })
      .populate("applicant", APPLICANT_POPULATE_FIELDS)
      .sort({ createdAt: -1 });

    // Hide applications from jobseekers whose account is suspended/deleted.
    applications = applications.filter(
      (app) => app.applicant && app.applicant.isActive !== false
    );

    // Fetch jobseeker profiles for all applicants
    const applicantIds = applications.map(app => app.applicant?._id).filter(Boolean);
    const profiles = await JobseekerProfile.find({ userId: { $in: applicantIds } });
    const profileMap = profiles.reduce((map, profile) => {
      map[String(profile.userId)] = profile;
      return map;
    }, {});

    // Merge profile into each application
    const mergedApplications = applications.map(app => {
      const appObj = app.toObject();
      if (appObj.applicant) shapeApplicant(appObj, profileMap[String(appObj.applicant._id)]);
      return appObj;
    });

    return res.json(mergedApplications);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch applicants" });
  }
};

// ---------------------------------------------------------------------
// Update application status (and auto-start conversation)
// ---------------------------------------------------------------------
exports.updateApplicationStatus = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { applicationId } = req.params;
    const { status, employerNote, expectedStatus } = req.body;

    // Only the statuses of the flow (see data/applicationTransitions.js). The status the page showed must
    // come with the request, so a change made from a stale page can be refused.
    const allowed = Object.keys(TRANSITIONS);
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }
    if (typeof expectedStatus !== "string" || !expectedStatus.trim()) {
      return res.status(400).json({ code: "EXPECTED_STATUS_REQUIRED", message: "expectedStatus is required." });
    }

    const application = await JobApplication.findById(applicationId)
      .populate("vacancy", "title employer")
      .populate("applicant", "name");
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }

    if (!application.vacancy || String(application.vacancy.employer) !== employerId) {
      return res.status(403).json({ message: "You can only update applications for your own jobs" });
    }

    const previousStatus = application.status;
    const current = canonicalStatus(previousStatus);
    if (canonicalStatus(expectedStatus) !== current) {
      return res.status(409).json({
        code: "STATUS_CONFLICT",
        currentStatus: current,
        message: `This application is now ${current}; it was changed since you opened it. Refresh and try again.`,
      });
    }
    // The same status again is only a note edit (no move, no message to the applicant).
    const noteOnly = status === current;
    if (noteOnly && typeof employerNote !== "string") {
      return res.status(409).json({ code: "INVALID_TRANSITION", message: `This application is already ${current}.` });
    }
    if (!noteOnly) {
      const problem = transitionError(previousStatus, status);
      if (problem) return res.status(409).json(problem);
      if (status === "interview_scheduled") {
        return res.status(409).json({ code: "USE_SCHEDULE_INTERVIEW", message: "Schedule an interview to move this applicant to Interview scheduled." });
      }
      if (status === "interviewed" && !interviewHasPassed(application)) {
        return res.status(409).json({ code: "INTERVIEW_NOT_HELD", message: "The interview has not happened yet. Mark the applicant as interviewed after the scheduled time." });
      }
    }
    if (!noteOnly && status === "hired") {
      if (await hasActiveHire(application.applicant?._id || application.applicant, application._id)) {
        return res.status(409).json(ALREADY_HIRED_ELSEWHERE);
      }
      const state = await fillState(application.vacancy._id);
      if (state.full) {
        return res.status(409).json({ code: "SLOTS_FULL", message: `All ${state.slots} slot${state.slots === 1 ? "" : "s"} of this job are already filled.` });
      }
    }

    if (!noteOnly) {
      const reasonError = applyRejectionReason(application, status, req.body);
      if (reasonError) {
        return res.status(400).json({ message: reasonError });
      }
      setApplicationStatus(application, status);
    }
    if (typeof employerNote === "string") {
      application.employerNote = employerNote;
    }

    if (!(await saveStatusChange(application, previousStatus))) {
      return res.status(409).json({ code: "STATUS_CONFLICT", message: "This application was changed by someone else. Refresh and try again." });
    }

    const STATUS_AUDIT_ACTIONS = {
      under_review: "employer.application.under_review",
      shortlisted: "employer.application.shortlisted",
      interviewed: "employer.application.interviewed",
      approved: "employer.application.approved",
      rejected: "employer.application.rejected",
      hired: "employer.application.hired",
    };
    // The status change is saved. Everything from here to the refetch is
    // best-effort: a failing audit write, notification or auto-message must
    // not turn this into a 500 (the employer would retry a change that
    // already happened and the applicant could be notified twice).
    const postCommitCtx = { req, resourceType: "application", resourceId: application._id };
    if (!noteOnly) {
    await runPostCommit("application_status.audit", postCommitCtx, () => logAuditEvent({
      req,
      actorId: employerId,
      actorRole: "employer",
      action: STATUS_AUDIT_ACTIONS[status] || "employer.application.status_updated",
      targetType: "application",
      targetId: String(application._id),
      severity: status === "hired" ? "warning" : "info",
      metadata: { status, jobTitle: application.vacancy?.title || null },
    }));

    const io = req.app.get("io");
    if (!noteOnly && status === "hired") {
      await runPostCommit("application_status.close_if_filled", postCommitCtx, () => closeJobIfFilled(application.vacancy._id, io));
      // The applicant has a job now: their other open applications are withdrawn and everyone is told.
      await runPostCommit("application_status.withdraw_others", postCommitCtx, () =>
        withdrawOthersAfterHire({ hired: application, actorId: employerId, io, req })
      );
    }
    await runPostCommit("application_status.notify_applicant", postCommitCtx, () => createNotificationForUser({
      recipientId: application.applicant?._id,
      actorId: employerId,
      type: "application_status",
      title: "Application status updated",
      message: `Your application for ${application.vacancy?.title || "this job"} is now ${statusWords(status)}.${status === "rejected" ? describeRejection(application) : ""}`,
      relatedEntityType: "application",
      relatedEntityId: application._id,
      actionUrl: "/dashboard",
      metadata: {
        status,
        jobTitle: application.vacancy?.title || null,
        ...(status === "rejected" && application.rejectionReason ? { reason: application.rejectionReason } : {}),
      },
      io,
      preferenceKey: "notifyApplicationUpdate",
    }));

    // Send automated status update message to jobseeker
    if (["under_review", "shortlisted", "approved", "rejected", "hired"].includes(status)) {
      await runPostCommit("application_status.auto_message", postCommitCtx, async () => {
      const conversation = await ensureConversationBetweenUsers(employerId, application.applicant);

      const applicantName = application.applicant?.name || "there";
      const jobTitle = application.vacancy?.title || "this role";
      let autoContent = "";

      // Customize message based on status
      switch (status) {
        case "under_review":
          autoContent = `Hi ${applicantName}, we've reviewed your application for ${jobTitle}. We're impressed and would like to learn more about you!`;
          break;
        case "shortlisted":
          autoContent = `Great news, ${applicantName}! Your application for ${jobTitle} has been shortlisted. We'd love to move forward with you to the next stage.`;
          break;
        case "approved":
          autoContent = `Great news, ${applicantName}! Your application for ${jobTitle} has been approved. We'll be in touch with next steps soon.`;
          break;
        case "hired":
          autoContent = `Congratulations, ${applicantName}! We're pleased to offer you the position of ${jobTitle}. Please review the details and let us know if you have any questions.`;
          break;
        case "rejected":
          autoContent = `Hi ${applicantName}, thank you for your interest in ${jobTitle}. Unfortunately, we've decided to move forward with other candidates. We appreciate your time and wish you the best in your job search.`;
          break;
        default:
          autoContent = `Hi ${applicantName}, there's an update on your application for ${jobTitle}. Please check your profile for more details.`;
      }

      const autoMessage = await Message.create({
        conversationId: conversation._id,
        sender: employerId,
        content: autoContent,
        isRead: false,
      });

      conversation.lastMessage = autoMessage.content;
      conversation.lastMessageAt = autoMessage.createdAt;
      await conversation.save();

      if (io) {
        io.to(String(conversation._id)).emit("receive_message", {
          _id: autoMessage._id,
          conversationId: conversation._id,
          sender: employerId,
          content: autoMessage.content,
          createdAt: autoMessage.createdAt,
          isRead: false,
        });
      }
      });
    }

    }

    // Refetch with full details and profile
    const updatedApplication = await JobApplication.findById(applicationId)
      .populate("applicant", APPLICANT_POPULATE_FIELDS)
      .populate("vacancy", "title location");

    const updatedObj = updatedApplication.toObject();
    if (updatedObj.applicant) {
      const profile = await JobseekerProfile.findOne({ userId: updatedObj.applicant._id });
      shapeApplicant(updatedObj, profile);
    }

    return res.json(updatedObj);
  } catch (error) {
    return res.status(500).json({ message: "Failed to update application status" });
  }
};

// ---------------------------------------------------------------------
// Schedule (or reschedule) an applicant's interview
// ---------------------------------------------------------------------
const validateInterviewPayload = ({ scheduledAt, mode, location }) => {
  if (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) {
    return "A valid interview date/time is required";
  }
  if (new Date(scheduledAt) <= new Date()) {
    return "Interview date/time must be in the future";
  }
  if (!["onsite", "online"].includes(mode)) {
    return "Interview mode must be 'onsite' or 'online'";
  }
  if (!location || !location.trim()) {
    return mode === "online" ? "A meeting link is required" : "A location is required";
  }
  return null;
};

// Saves the interview onto one application and notifies the applicant
// (notification + the same automated-message pattern used for status
// changes, so it shows up in their Messages inbox too). Shared by the
// single-applicant and bulk scheduling endpoints.
const applyInterviewSchedule = async (application, employerId, { scheduledAt, mode, location, notes }, io) => {
  const isReschedule = Boolean(application.interview?.scheduledAt);

  const interview = {
    scheduledAt: new Date(scheduledAt),
    mode,
    location: location.trim(),
    notes: typeof notes === "string" ? notes.trim() : "",
    scheduledBy: employerId,
    updatedAt: new Date(),
    noShow: false,
  };
  const previousStatus = application.status;
  application.interview = interview;
  if (canonicalStatus(previousStatus) === "shortlisted") {
    // The first interview moves the application on; the guard keeps two employers from both doing it.
    setApplicationStatus(application, "interview_scheduled");
    if (!(await saveStatusChange(application, previousStatus, { interview }))) return null;
  } else {
    await application.save();
  }

  // Interview is saved; the notification and auto-message below are
  // best-effort so a failure there cannot report the scheduling as failed.
  const postCommitCtx = { userId: employerId, role: "employer", resourceType: "application", resourceId: application._id };
  const applicantName = application.applicant?.name || "there";
  const jobTitle = application.vacancy?.title || "this role";
  const dateLabel = application.interview.scheduledAt.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    dateStyle: "full",
    timeStyle: "short",
  });
  const modeLabel = mode === "online"
    ? `Online — join here: ${application.interview.location}`
    : `Onsite at: ${application.interview.location}`;
  const notesLine = application.interview.notes ? ` ${application.interview.notes}` : "";

  await runPostCommit("interview.notify_applicant", postCommitCtx, () => createNotificationForUser({
    recipientId: application.applicant?._id,
    actorId: employerId,
    type: "application_status",
    title: isReschedule ? "Interview rescheduled" : "Interview scheduled",
    message: `Your interview for ${jobTitle} is ${isReschedule ? "now" : ""} scheduled on ${dateLabel}.`,
    relatedEntityType: "application",
    relatedEntityId: application._id,
    actionUrl: "/applications",
    metadata: {
      jobTitle,
      interview: application.interview,
    },
    io,
    preferenceKey: "notifyApplicationUpdate",
  }));

  await runPostCommit("interview.auto_message", postCommitCtx, async () => {
    const conversation = await ensureConversationBetweenUsers(employerId, application.applicant);
    const autoContent = `Hi ${applicantName}, your interview for ${jobTitle} is ${isReschedule ? "now re" : ""}scheduled on ${dateLabel}. ${modeLabel}.${notesLine}`;

    const autoMessage = await Message.create({
      conversationId: conversation._id,
      sender: employerId,
      content: autoContent,
      isRead: false,
    });
    conversation.lastMessage = autoMessage.content;
    conversation.lastMessageAt = autoMessage.createdAt;
    await conversation.save();

    if (io) {
      io.to(String(conversation._id)).emit("receive_message", {
        _id: autoMessage._id,
        conversationId: conversation._id,
        sender: employerId,
        content: autoMessage.content,
        createdAt: autoMessage.createdAt,
        isRead: false,
      });
    }
  });

  return application;
};

exports.scheduleInterview = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { applicationId } = req.params;

    const validationError = validateInterviewPayload(req.body);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const application = await JobApplication.findById(applicationId)
      .populate("vacancy", "title employer")
      .populate("applicant", "name");
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }
    if (!application.vacancy || String(application.vacancy.employer) !== employerId) {
      return res.status(403).json({ message: "You can only schedule interviews for your own jobs" });
    }
    if (CLOSED_APPLICATION_STATUSES.includes(application.status)) {
      return res.status(400).json({
        message: `Cannot schedule an interview — this application is already ${application.status.toLowerCase()}`,
      });
    }
    if (!canScheduleInterview(application)) {
      return res.status(409).json({ code: "INVALID_TRANSITION", message: "Only shortlisted applicants can be scheduled for an interview." });
    }

    const saved = await applyInterviewSchedule(application, employerId, req.body, req.app.get("io"));
    if (!saved) {
      return res.status(409).json({ code: "STATUS_CONFLICT", message: "This application was changed by someone else. Refresh and try again." });
    }

    return res.json(application);
  } catch (error) {
    return res.status(500).json({ message: "Failed to schedule interview" });
  }
};

// ---------------------------------------------------------------------
// Schedule the same interview slot for two or more applicants at once
// ---------------------------------------------------------------------
exports.bulkScheduleInterview = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { applicationIds } = req.body;

    if (!Array.isArray(applicationIds) || applicationIds.length === 0) {
      return res.status(400).json({ message: "applicationIds must be a non-empty array" });
    }
    if (applicationIds.length > MAX_BULK_APPLICATIONS) {
      return res.status(400).json({ message: `You can update at most ${MAX_BULK_APPLICATIONS} applications at once` });
    }

    const validationError = validateInterviewPayload(req.body);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const applications = await JobApplication.find({ _id: { $in: applicationIds } })
      .populate("vacancy", "title employer")
      .populate("applicant", "name");

    const ownedApplications = applications.filter(
      (app) => app.vacancy && String(app.vacancy.employer) === employerId
    );

    if (ownedApplications.length === 0) {
      return res.status(403).json({ message: "You can only schedule interviews for your own jobs" });
    }

    const validApplications = ownedApplications.filter(
      (app) => !CLOSED_APPLICATION_STATUSES.includes(app.status) && canScheduleInterview(app)
    );

    if (validApplications.length === 0) {
      return res.status(400).json({ message: "Only shortlisted applicants can be scheduled for an interview." });
    }

    const io = req.app.get("io");
    const results = await Promise.all(
      validApplications.map((application) => applyInterviewSchedule(application, employerId, req.body, io))
    );
    const updated = results.filter(Boolean).length;

    return res.json({ updated, skipped: ownedApplications.length - updated });
  } catch (error) {
    return res.status(500).json({ message: "Failed to schedule interviews" });
  }
};

// ---------------------------------------------------------------------
// Mark an applicant who missed their scheduled interview — rejects the
// application and tells them why. This is always an explicit employer
// action (never a background job): there's no way for the system to know
// on its own whether someone actually showed up.
// ---------------------------------------------------------------------
// PUT /employer/applications/:applicationId/under-review
// Called when the employer opens a pending application to review it. The first call moves it to
// "under_review" and tells the applicant; every later call (and any application that is no longer pending)
// changes nothing. The guarded save means two tabs opening it at once still move it only once.
exports.markUnderReview = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const application = await JobApplication.findById(req.params.applicationId)
      .populate("vacancy", "title employer")
      .populate("applicant", "name");
    if (!application) return res.status(404).json({ message: "Application not found" });
    if (!application.vacancy || String(application.vacancy.employer) !== employerId) {
      return res.status(403).json({ message: "You can only update applications for your own jobs" });
    }

    const previousStatus = application.status;
    if (canonicalStatus(previousStatus) !== "pending") {
      return res.json({ changed: false, status: canonicalStatus(previousStatus) });
    }
    setApplicationStatus(application, "under_review");
    if (!(await saveStatusChange(application, previousStatus))) {
      // Someone moved it first (a second tab, or another action): nothing to do.
      return res.json({ changed: false, status: "under_review" });
    }

    const io = req.app.get("io");
    const ctx = { req, resourceType: "application", resourceId: application._id };
    const title = application.vacancy?.title || "this job";
    await runPostCommit("under_review.notify_applicant", ctx, () =>
      createNotificationForUser({
        recipientId: application.applicant?._id || application.applicant,
        actorId: employerId,
        type: "application_status",
        title: "Application under review",
        message: `Your application for ${title} is now under review.`,
        relatedEntityType: "application",
        relatedEntityId: application._id,
        actionUrl: "/applications",
        metadata: { status: "under_review", jobTitle: title },
        io,
        preferenceKey: "notifyApplicationUpdate",
      })
    );
    await runPostCommit("under_review.audit", ctx, () =>
      logAuditEvent({
        req,
        actorId: employerId,
        actorRole: "employer",
        action: "employer.application.under_review",
        targetType: "application",
        targetId: String(application._id),
        severity: "info",
        metadata: { status: "under_review", jobTitle: title },
      })
    );
    return res.json({ changed: true, status: "under_review" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to update the application" });
  }
};

// PUT /employer/applications/:applicationId/end-employment  (a hire resigned, was terminated, ...)
// The application stays "hired"; it gets an end date and a reason. The vacancy's slot is free again and the
// applicant can apply to other jobs.
exports.endEmployment = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const application = await JobApplication.findById(req.params.applicationId)
      .populate("vacancy", "title employer")
      .populate("applicant", "name");
    if (!application) return res.status(404).json({ message: "Application not found" });
    if (!application.vacancy || String(application.vacancy.employer) !== employerId) {
      return res.status(403).json({ message: "You can only update applications for your own jobs" });
    }
    if (!HIRED_STATUS_VALUES.includes(application.status)) {
      return res.status(409).json({ code: "NOT_HIRED", message: "Only a hired applicant's employment can be ended." });
    }
    if (application.employmentEndedAt) {
      return res.status(409).json({ code: "ALREADY_ENDED", message: "This employment is already marked as ended." });
    }
    const parsed = parseEnd(req.body, application.hiredAt);
    if (parsed.error) return res.status(400).json({ message: parsed.error });

    if (!(await recordEnd(application._id, { by: "employer", ...parsed }))) {
      return res.status(409).json({ code: "ALREADY_ENDED", message: "This employment is already marked as ended." });
    }

    // Saved. The rest is best-effort.
    const applicantId = application.applicant?._id || application.applicant;
    const ctx = { req, resourceType: "application", resourceId: application._id };
    const title = application.vacancy?.title || "this job";
    await runPostCommit("employment_end.profile", ctx, () => syncProfile(applicantId, application._id, parsed.reason));
    await runPostCommit("employment_end.notify_applicant", ctx, () =>
      createNotificationForUser({
        recipientId: applicantId,
        actorId: employerId,
        type: "application_status",
        title: "Employment ended",
        message: `Your employment as "${title}" was marked as ended. You can apply to other jobs again.`,
        relatedEntityType: "application",
        relatedEntityId: application._id,
        actionUrl: "/jobs",
        metadata: { endedBy: "employer" },
        io: req.app.get("io"),
        preferenceKey: "notifyApplicationUpdate",
      })
    );
    await runPostCommit("employment_end.audit", ctx, () =>
      logAuditEvent({
        req,
        actorId: employerId,
        actorRole: "employer",
        action: "employer.application.employment_ended",
        targetType: "application",
        targetId: String(application._id),
        severity: "warning",
        metadata: { reason: parsed.reason, reasonText: END_REASON_LABELS[parsed.reason], jobTitle: title },
      })
    );

    return res.json({ message: "Employment marked as ended.", employmentEndedAt: parsed.endedAt, employmentEndReason: parsed.reason });
  } catch (error) {
    return res.status(500).json({ message: "Failed to end employment" });
  }
};

exports.markInterviewNoShow = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { applicationId } = req.params;

    const application = await JobApplication.findById(applicationId)
      .populate("vacancy", "title employer")
      .populate("applicant", "name");
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }
    if (!application.vacancy || String(application.vacancy.employer) !== employerId) {
      return res.status(403).json({ message: "You can only update applications for your own jobs" });
    }
    if (!application.interview?.scheduledAt) {
      return res.status(400).json({ message: "This applicant has no scheduled interview" });
    }
    if (new Date(application.interview.scheduledAt) > new Date()) {
      return res.status(400).json({ message: "The scheduled interview hasn't happened yet" });
    }
    const problem = transitionError(application.status, "rejected");
    if (problem) return res.status(409).json(problem);
    // A no-show belongs to an interview that is still scheduled: after it is marked interviewed the applicant came.
    if (canonicalStatus(application.status) !== "interview_scheduled") {
      return res.status(400).json({ message: "This applicant has no scheduled interview" });
    }

    const previousStatus = application.status;
    setApplicationStatus(application, "rejected");
    application.rejectionReason = NO_SHOW_REASON;
    application.rejectionReasonOther = "";
    application.interview.noShow = true;
    application.interview.updatedAt = new Date();
    if (!(await saveStatusChange(application, previousStatus, { "interview.noShow": true, "interview.updatedAt": application.interview.updatedAt }))) {
      return res.status(409).json({ code: "STATUS_CONFLICT", message: "This application was changed by someone else. Refresh and try again." });
    }

    const io = req.app.get("io");
    const applicantName = application.applicant?.name || "there";
    const jobTitle = application.vacancy?.title || "this role";
    // The no-show is saved; notification and message are best-effort.
    const postCommitCtx = { req, resourceType: "application", resourceId: application._id };

    await runPostCommit("no_show.notify_applicant", postCommitCtx, () => createNotificationForUser({
      recipientId: application.applicant?._id,
      actorId: employerId,
      type: "application_status",
      title: "Application update",
      message: `Your application for ${jobTitle} was closed after missing the scheduled interview.`,
      relatedEntityType: "application",
      relatedEntityId: application._id,
      actionUrl: "/applications",
      metadata: { status: "rejected", jobTitle, reason: "interview_no_show" },
      io,
      preferenceKey: "notifyApplicationUpdate",
    }));

    await runPostCommit("no_show.auto_message", postCommitCtx, async () => {
      const conversation = await ensureConversationBetweenUsers(employerId, application.applicant);
      const autoContent = `Hi ${applicantName}, we were expecting you at your scheduled interview for ${jobTitle} but weren't able to connect. Since we didn't hear from you, we've moved forward with other candidates for this role. If this was a mistake, please reach out and let us know.`;

      const autoMessage = await Message.create({
        conversationId: conversation._id,
        sender: employerId,
        content: autoContent,
        isRead: false,
      });
      conversation.lastMessage = autoMessage.content;
      conversation.lastMessageAt = autoMessage.createdAt;
      await conversation.save();

      if (io) {
        io.to(String(conversation._id)).emit("receive_message", {
          _id: autoMessage._id,
          conversationId: conversation._id,
          sender: employerId,
          content: autoMessage.content,
          createdAt: autoMessage.createdAt,
          isRead: false,
        });
      }
    });

    return res.json(application);
  } catch (error) {
    return res.status(500).json({ message: "Failed to mark interview as a no-show" });
  }
};

// ---------------------------------------------------------------------
// Employer dashboard statistics
// ---------------------------------------------------------------------
exports.getEmployerStats = async (req, res) => {
  try {
    const employerId = getUserId(req);
    await autoCloseOverdueJobsForEmployer(employerId, req.app.get("io"));
    await applyInactivityAutoCloseForEmployer(employerId, req.app.get("io"));

    const jobs = await JobVacancy.find({ employer: employerId }).select("_id status");
    const jobIds = jobs.map((job) => job._id);

    const [totalApplicants, pendingReview, shortlisted, hired] = await Promise.all([
      JobApplication.countDocuments({ vacancy: { $in: jobIds } }),
      JobApplication.countDocuments({
        vacancy: { $in: jobIds },
        status: { $in: ["pending", "Applied"] },
      }),
      JobApplication.countDocuments({
        vacancy: { $in: jobIds },
        status: { $in: ["shortlisted", "interview_scheduled", "interviewed"] },
      }),
      JobApplication.countDocuments({
        vacancy: { $in: jobIds },
        status: { $in: ["hired", "Accepted"] },
      }),
    ]);

    const totalJobs = jobs.length;
    const activeJobs = jobs.filter((job) => job.status !== "closed").length;

    return res.json({
      totalJobs,
      activeJobs,
      totalApplicants,
      pendingReview,
      shortlisted,
      hired,
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch employer stats" });
  }
};

// ---------------------------------------------------------------------
// Bulk update application statuses
// ---------------------------------------------------------------------
exports.bulkUpdateApplicationStatuses = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { applicationIds, status, employerNote, expectedStatuses } = req.body;

    if (!Array.isArray(applicationIds) || applicationIds.length === 0) {
      return res.status(400).json({ message: "applicationIds must be a non-empty array" });
    }
    if (applicationIds.length > MAX_BULK_APPLICATIONS) {
      return res.status(400).json({ message: `You can update at most ${MAX_BULK_APPLICATIONS} applications at once` });
    }

    // A bulk move is a real move: only the target statuses of the flow (see data/applicationTransitions.js).
    // "under_review" is never picked: it is set by opening an application (markUnderReview), not by a bulk move.
    // Neither is "interview_scheduled" (set by scheduling) or "interviewed" (needs each interview time checked).
    const allowed = Object.keys(TRANSITIONS).filter((value) => !["pending", "under_review", "interview_scheduled", "interviewed"].includes(value));
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }
    if (!expectedStatuses || typeof expectedStatuses !== "object" || Array.isArray(expectedStatuses)) {
      return res.status(400).json({ code: "EXPECTED_STATUS_REQUIRED", message: "expectedStatuses is required." });
    }

    // Fetch all applications with their vacancies
    const applications = await JobApplication.find({ _id: { $in: applicationIds } })
      .populate("vacancy", "title employer")
      .populate("applicant", "name");

    if (applications.length === 0) {
      return res.status(404).json({ message: "No applications found" });
    }

    // Verify ownership and filter valid applications
    const validApplications = applications.filter(app => {
      return app.vacancy && String(app.vacancy.employer) === employerId;
    });

    if (validApplications.length === 0) {
      return res.status(403).json({ message: "You can only update applications for your own jobs" });
    }

    // Validate the optional rejection reason once, up front, so a bad reason
    // fails the whole request instead of half-updating the batch.
    if (status === "rejected") {
      const check = resolveReason(REJECTION_REASONS, req.body.rejectionReason, req.body.rejectionReasonOther);
      if (!check.ok) {
        return res.status(400).json({ message: check.message });
      }
    }

    // Only applications whose stored status is what the page showed AND that may take this move.
    // The rest are skipped and reported, never half-changed.
    const skipped = [];
    const eligible = [];
    const hiredNow = new Set();
    for (const application of validApplications) {
      const id = String(application._id);
      const seen = expectedStatuses[id];
      if (typeof seen !== "string" || canonicalStatus(seen) !== canonicalStatus(application.status)) {
        skipped.push({ id, code: "STATUS_CONFLICT", message: `Now ${canonicalStatus(application.status)}; it changed since you selected it.` });
        continue;
      }
      const problem = transitionError(application.status, status);
      if (problem) {
        skipped.push({ id, ...problem });
        continue;
      }
      if (status === "hired") {
        // One person is hired once: not already elsewhere, and not twice in this same batch.
        const applicantId = String(application.applicant?._id || application.applicant);
        if (hiredNow.has(applicantId) || await hasActiveHire(applicantId, application._id)) {
          skipped.push({ id, ...ALREADY_HIRED_ELSEWHERE });
          continue;
        }
        hiredNow.add(applicantId);
      }
      eligible.push(application);
    }
    if (eligible.length === 0) {
      return res.status(409).json({
        code: "INVALID_TRANSITION",
        message: `None of the selected applications can be moved to ${status}.`,
        skipped,
      });
    }

    // Update all eligible applications
    const updatePromises = eligible.map(async (application) => {
      const previousStatus = application.status;
      applyRejectionReason(application, status, req.body);
      setApplicationStatus(application, status);
      if (typeof employerNote === "string") {
        application.employerNote = employerNote;
      }
      if (!(await saveStatusChange(application, previousStatus))) {
        skipped.push({ id: String(application._id), code: "STATUS_CONFLICT", message: "Changed by someone else." });
        return null;
      }

      // Create notification for each applicant
      const io = req.app.get("io");
      await createNotificationForUser({
        recipientId: application.applicant?._id,
        actorId: employerId,
        type: "application_status",
        title: "Application status updated",
        message: `Your application for ${application.vacancy?.title || "this job"} is now ${statusWords(status)}.${status === "rejected" ? describeRejection(application) : ""}`,
        relatedEntityType: "application",
        relatedEntityId: application._id,
        actionUrl: "/dashboard",
        metadata: {
          status,
          jobTitle: application.vacancy?.title || null,
          ...(status === "rejected" && application.rejectionReason ? { reason: application.rejectionReason } : {}),
        },
        io,
        preferenceKey: "notifyApplicationUpdate",
      });

      // Send automated status update message for status changes
      if (["under_review", "shortlisted", "approved", "rejected", "hired"].includes(status)) {
        const conversation = await ensureConversationBetweenUsers(employerId, application.applicant);

        const applicantName = application.applicant?.name || "there";
        const jobTitle = application.vacancy?.title || "this role";
        let autoContent = "";

        switch (status) {
          case "under_review":
            autoContent = `Hi ${applicantName}, we've reviewed your application for ${jobTitle}. We're impressed and would like to learn more about you!`;
            break;
          case "shortlisted":
            autoContent = `Great news, ${applicantName}! Your application for ${jobTitle} has been shortlisted. We'd love to move forward with you to the next stage.`;
            break;
          case "approved":
            autoContent = `Great news, ${applicantName}! Your application for ${jobTitle} has been approved. We'll be in touch with next steps soon.`;
            break;
          case "hired":
            autoContent = `Congratulations, ${applicantName}! We're pleased to offer you the position of ${jobTitle}. Please review the details and let us know if you have any questions.`;
            break;
          case "rejected":
            autoContent = `Hi ${applicantName}, thank you for your interest in ${jobTitle}. Unfortunately, we've decided to move forward with other candidates. We appreciate your time and wish you the best in your job search.`;
            break;
          default:
            autoContent = `Hi ${applicantName}, there's an update on your application for ${jobTitle}. Please check your profile for more details.`;
        }

        const autoMessage = await Message.create({
          conversationId: conversation._id,
          sender: employerId,
          content: autoContent,
          isRead: false,
        });

        conversation.lastMessage = autoMessage.content;
        conversation.lastMessageAt = autoMessage.createdAt;
        await conversation.save();

        if (io) {
          io.to(String(conversation._id)).emit("receive_message", {
            _id: autoMessage._id,
            conversationId: conversation._id,
            sender: employerId,
            content: autoMessage.content,
            createdAt: autoMessage.createdAt,
            isRead: false,
          });
        }
      }

      return application._id;
    });

    const updatedIds = (await Promise.all(updatePromises)).filter(Boolean);
    if (status === "hired" && updatedIds.length) {
      const vacancyIds = [...new Set(eligible.map((application) => String(application.vacancy._id)))];
      await Promise.all(vacancyIds.map((id) => closeJobIfFilled(id, req.app.get("io"))));
    }

    await logAuditEvent({
      req,
      actorId: employerId,
      actorRole: "employer",
      action: "employer.application.bulk_status_updated",
      targetType: "application",
      targetId: "bulk",
      severity: status === "hired" ? "warning" : "info",
      metadata: { status, count: updatedIds.length, applicationIds: updatedIds.map(String) },
    });

    // Refetch all updated applications with full details
    const updatedApplications = await JobApplication.find({ _id: { $in: updatedIds } })
      .populate("applicant", APPLICANT_POPULATE_FIELDS)
      .populate("vacancy", "title location");

    // Fetch and merge jobseeker profiles
    const applicantIds = updatedApplications.map(app => app.applicant?._id).filter(Boolean);
    const profiles = await JobseekerProfile.find({ userId: { $in: applicantIds } });
    const profileMap = profiles.reduce((map, profile) => {
      map[String(profile.userId)] = profile;
      return map;
    }, {});

    const mergedApplications = updatedApplications.map(app => {
      const appObj = app.toObject();
      if (appObj.applicant) shapeApplicant(appObj, profileMap[String(appObj.applicant._id)]);
      return appObj;
    });

    // Everyone hired in this batch has a job now: their other open applications are withdrawn.
    if (status === "hired") {
      const io = req.app.get("io");
      for (const application of eligible.filter((item) => updatedIds.some((id) => String(id) === String(item._id)))) {
        await runPostCommit("bulk_status.withdraw_others", { req, resourceType: "application", resourceId: application._id }, () =>
          withdrawOthersAfterHire({ hired: application, actorId: employerId, io, req })
        );
      }
    }

    return res.json({
      updated: mergedApplications.length,
      applications: mergedApplications,
      skipped,
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to bulk update application statuses" });
  }
};

// ---------------------------------------------------------------------
// Employer profile statistics (for onboarding/progress)
// ---------------------------------------------------------------------
exports.getEmployerProfileStats = async (req, res) => {
  try {
    const employerId = getUserId(req);
    await autoCloseOverdueJobsForEmployer(employerId, req.app.get("io"));
    await applyInactivityAutoCloseForEmployer(employerId, req.app.get("io"));

    const jobs = await JobVacancy.find({ employer: employerId }).select("_id status");
    const jobIds = jobs.map((job) => job._id);

    const totalApplicants = await JobApplication.countDocuments({ vacancy: { $in: jobIds } });
    const activeJobs = jobs.filter((job) => job.status !== "closed").length;
    const closedJobs = jobs.filter((job) => job.status === "closed").length;

    return res.json({
      activeJobs,
      totalApplicants,
      closedJobs,
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch employer profile stats" });
  }
};

// ---------------------------------------------------------------------
// View a jobseeker's full profile — only if they've applied to one of
// this employer's jobs or follow this employer. Keeps employer access to
// jobseeker NSRP data scoped to people who've actually engaged with them,
// rather than opening every jobseeker's profile to every employer.
// ---------------------------------------------------------------------
exports.getConnectedJobseekerProfile = async (req, res) => {
  try {
    const employerId = String(getUserId(req));
    const { userId } = req.params;

    const targetUser = await User.findById(userId);
    if (!targetUser || targetUser.role !== "jobseeker") {
      return res.status(404).json({ message: "Jobseeker not found" });
    }
    if (targetUser.isActive === false) {
      return res.status(404).json({ message: "This profile is unavailable" });
    }
    // "Hidden" in Settings → Privacy means only the owner and PESO staff —
    // even an employer this jobseeker has applied to or followed is blocked.
    if (targetUser.privacy?.profileVisibility === "hidden") {
      return res.status(403).json({ message: "This jobseeker has hidden their profile" });
    }

    const employerJobIds = await JobVacancy.find({ employer: employerId }).distinct("_id");

    const [hasApplied, isFollower] = await Promise.all([
      employerJobIds.length
        ? JobApplication.exists({ applicant: userId, vacancy: { $in: employerJobIds } })
        : Promise.resolve(false),
      Follow.exists({ follower: userId, following: employerId }),
    ]);

    if (!hasApplied && !isFollower) {
      return res.status(403).json({ message: "You can only view profiles of applicants or followers" });
    }

    // 15-17 profiles are not shown to employers. The date of birth itself is
    // never returned to employers; they get an age tier instead.
    const ageTier = getAgeTier(targetUser.dateOfBirth);
    if (ageTier === TIERS.MINOR) {
      return res.status(403).json({ message: "This jobseeker has hidden their profile" });
    }

    const profile = await JobseekerProfile.findOne({ userId: targetUser._id });

    // Every field that leaves this endpoint goes through the projection helper:
    // government ID number, OCR text, login lock, tokens and other secrets are
    // absent, and phone and email appear only for an applicant, never a follower.
    const relationship = await resolveRelationship({
      viewer: { id: employerId, role: "employer" },
      target: targetUser,
    });
    const projected = projectJobseeker({
      viewer: { id: employerId, role: "employer" },
      target: targetUser,
      profile,
      relationship,
      // The person's banner (never included for a hidden-profile applicant: the
      // projection drops it in that mode).
      cover: await resolveCover(targetUser.cover),
    });
    if (!projected) {
      return res.status(403).json({ message: "This jobseeker has hidden their profile" });
    }

    return res.json({ user: projected.user, profile: projected.profile });
  } catch (error) {
    return sendError(res, error, "Failed to fetch jobseeker profile");
  }
};
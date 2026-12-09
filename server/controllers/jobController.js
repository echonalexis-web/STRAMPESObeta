const mongoose = require("mongoose");
const JobVacancy = require("../models/JobVacancy");
const JobApplication = require("../models/JobApplication");
const { setApplicationStatus, reactivationFields } = require("../services/applicationStatusService");
const JobseekerDocument = require("../models/JobseekerDocument");
const JobseekerProfile = require("../models/JobseekerProfile");
const User = require("../models/User");
const { computeChecklistMatch, computeUnifiedScore, applicantIndustryPreferenceScore } = require("../services/semanticService");
const { SEEKER_USER_FIELDS, SEEKER_PROFILE_FIELDS, buildSeekerForMatching } = require("../services/matchProfileService");
const { resolveJobWeightsForScoring } = require("../services/matchWeightsService");
const Message = require("../models/Message");
const { ensureConversationBetweenUsers } = require("./messageController");
const { getAgeDenial, sendAgeDenial } = require("../utils/ageAccess");
const { findPublicJob } = require("../services/publicJobsService");
const { getHomepageJobsPayload, getApplicationCountMap, getHiredCountMap, getApprovedCountMap, isFilledJob } = require("../utils/jobDisplay");
const EmployerProfile = require("../models/EmployerProfile");
const { scrubEmployerForJobPayload } = require("../services/profileProjection");
const { resolveCover } = require("../services/bannerTemplateService");
const { createNotificationForUser } = require("../services/notificationService");
const storageService = require("../services/storageService");
const { logAuditEvent } = require("../services/auditService");
const logger = require("../utils/logger");
const { WITHDRAWAL_REASONS, resolveReason } = require("../data/applicationReasons");
const { HIRED_VALUES } = require("../data/applicationTransitions");
const { parseEnd, recordEnd, syncProfile } = require("../services/employmentEndService");
const { END_REASON_LABELS } = require("../data/employmentEnd");

// A hired applicant has a job; they cannot apply to any other (server-side, whatever the page shows).
const ALREADY_HIRED = { code: "ALREADY_HIRED", message: "You're already hired and can't apply to other jobs." };
// A hire whose employment has ended no longer counts (employmentEndedAt is set).
const isAlreadyHired = (userId) => JobApplication.exists({ applicant: userId, status: { $in: HIRED_VALUES }, employmentEndedAt: null });
const { runPostCommit } = require("../utils/postCommit");

// Job visibility rules live in utils/jobVisibility.js (shared with the employer postings list).
const { isJobVisibleToJobseekers, isEmployerUnlisted } = require("../utils/jobVisibility");

// Helper to format qualifications for response
const formatQualifications = (qualifications) => {
  if (!qualifications || !Array.isArray(qualifications)) return [];
  return qualifications
    .filter(q => q && q.value)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
};

const normalizeApplicationStatusValue = (status) => String(status || "").trim().toLowerCase();

const getRate = (value, total) => {
  if (!total || Number(total) === 0) return 0;
  return Number(((Number(value || 0) / Number(total)) * 100).toFixed(2));
};

const toSequentialHiredCandidateIds = (hiredIds = []) => {
  const uniqueIds = [...new Set(hiredIds.filter(Boolean).map(String))];
  return uniqueIds.map((_, index) => String(index + 1));
};

exports.buildArchivedJobSnapshot = (job, metrics = {}) => {
  const totalApplicants = Number(metrics.totalApplicants || 0);
  const qualifiedCount = Number(metrics.qualifiedCount || 0);
  const shortlistedCount = Number(metrics.shortlistedCount || 0);
  const hiredIds = Array.isArray(metrics.hiredIds)
    ? metrics.hiredIds.filter(Boolean).map(String)
    : [];
  const hiredCandidateNames = Array.isArray(metrics.hiredCandidateNames)
    ? metrics.hiredCandidateNames.filter(Boolean).map(String)
    : [];
  const sequentialHiredIds = toSequentialHiredCandidateIds(hiredIds);
  const archivedAt = metrics.archivedAt ? new Date(metrics.archivedAt) : new Date(job.archivedAt || job.closedAt || new Date());
  const createdAt = job.createdAt ? new Date(job.createdAt) : new Date();
  const closedAt = job.closedAt ? new Date(job.closedAt) : new Date(archivedAt);
  const daysActive = Math.max(0, Math.ceil((new Date(archivedAt).getTime() - new Date(createdAt).getTime()) / 86400000));

  return {
    archiveReason: metrics.archiveReason || job.archiveReason || null,
    archivedAt: new Date(archivedAt),
    closedAt: new Date(closedAt),
    totalApplicants,
    qualifiedCount,
    shortlistedCount,
    hiredCount: hiredIds.length,
    hiredCandidateIds: sequentialHiredIds,
    hiredCandidateNames: hiredCandidateNames.length ? hiredCandidateNames : sequentialHiredIds,
    qualifiedRate: getRate(qualifiedCount, totalApplicants),
    shortlistedRate: getRate(shortlistedCount, totalApplicants),
    hireRate: getRate(hiredIds.length, totalApplicants),
    daysActive,
  };
};

// Old archiveReason values map onto the closeReason vocabulary (services/archivedJobsService.js).
const CLOSE_REASON_FOR_ARCHIVE = { manual_close: "manual", deadline_passed: "expired", quota_reached: "filled" };

// `closedBy` is who closed it ("employer" or "admin"). `recordCloseReason` is false when
// an already-closed job is only being archived, so a sweep's reason is not overwritten.
const archiveJobRecord = async (job, archiveReason = "manual_close", io = null, { closedBy = "employer", recordCloseReason = true } = {}) => {
  if (!job || job.archived) return job;

  // Withdrawn applications don't count toward the archived snapshot's
  // totals/rates — the candidate is no longer actually in the running.
  const applications = await JobApplication.find({ vacancy: job._id, status: { $ne: "withdrawn" } });
  const totalApplicants = applications.length;
  const qualifiedCount = applications.filter((app) => {
    const status = normalizeApplicationStatusValue(app.status);
    return ["under_review", "reviewed", "shortlisted", "interview_scheduled", "interviewed", "approved", "hired", "accepted"].includes(status);
  }).length;
  const shortlistedCount = applications.filter((app) => {
    const status = normalizeApplicationStatusValue(app.status);
    return ["shortlisted", "interview_scheduled", "interviewed", "approved", "hired", "accepted"].includes(status);
  }).length;
  const hiredApplications = applications.filter((app) => ["hired", "accepted"].includes(normalizeApplicationStatusValue(app.status)));
  const hiredCandidateIds = hiredApplications.map((app) => String(app.applicant));
  // The applications are not populated, so the hired people's names come from User.
  const hiredUsers = hiredCandidateIds.length ? await User.find({ _id: { $in: hiredCandidateIds } }).select("name").lean() : [];
  const nameById = new Map(hiredUsers.map((u) => [String(u._id), u.name]));
  const hiredCandidateNames = hiredCandidateIds.map((id) => nameById.get(id)).filter(Boolean).map(String);

  const snapshot = exports.buildArchivedJobSnapshot(job, {
    totalApplicants,
    qualifiedCount,
    shortlistedCount,
    hiredIds: hiredCandidateIds,
    hiredCandidateNames,
    archiveReason,
    archivedAt: new Date(),
  });

  job.status = "closed";
  job.closedAt = job.closedAt || snapshot.closedAt;
  job.archived = true;
  job.archivedAt = snapshot.archivedAt;
  job.archiveReason = archiveReason;
  if (recordCloseReason && !job.closeReason) {
    job.closeReason = closedBy === "admin" ? "admin" : CLOSE_REASON_FOR_ARCHIVE[archiveReason] || "manual";
    job.closedBy = closedBy;
  }
  job.archivedMetrics = {
    ...snapshot,
    archiveReason,
    archivedAt: snapshot.archivedAt,
  };

  await job.save();

  // Let applicants still in the running know the posting closed — they
  // otherwise only ever hear from the employer via an explicit status
  // change, and would never learn their pending application just went moot.
  const stillPendingApplicants = applications.filter((app) =>
    ["pending", "under_review", "reviewed", "shortlisted", "interview_scheduled", "interviewed", "approved"].includes(normalizeApplicationStatusValue(app.status))
  );
  await Promise.all(
    stillPendingApplicants.map((app) =>
      createNotificationForUser({
        recipientId: app.applicant,
        type: "system",
        title: "Job posting closed",
        message: `"${job.title}" has closed and is no longer accepting applications.`,
        relatedEntityType: "job",
        relatedEntityId: job._id,
        actionUrl: "/applications",
        metadata: { jobTitle: job.title, reason: archiveReason },
        io,
      })
    )
  );

  return job;
};

// ---------------------------------------------------------------------
// Get all active jobs (public) – with employer profiles
// Filters out closed jobs and jobs past their deadline
// Also filters out jobs where the user has applied and been hired
// ---------------------------------------------------------------------
exports.archiveJobRecord = archiveJobRecord;

exports.getJobs = async (req, res) => {
  try {
    let jobs = await JobVacancy.find({ isActive: true })
      .populate("employer", "name email role companyName industry companySize website businessAddress companyDescription verificationStatus phone isActive profileImage cover")
      .sort({ createdAt: -1 });

    // Filter out closed, expired, and archived jobs
    jobs = jobs.filter(job => isJobVisibleToJobseekers(job));

    // Hide jobs whose employer account is suspended/deactivated.
    jobs = jobs.filter(job => job.employer && !isEmployerUnlisted(job.employer));

    // If user is logged in as a jobseeker, filter out jobs where they've been hired
    if (req.user && req.user.role === "jobseeker") {
      const userHiredJobs = await JobApplication.find({
        applicant: req.user.id,
        status: { $in: ["hired", "Accepted"] }
      }).select("vacancy");
      
      const hiredJobIds = new Set(userHiredJobs.map(app => String(app.vacancy)));
      jobs = jobs.filter(job => !hiredJobIds.has(String(job._id)));
    }

    // Fetch employer profiles
    const employerIds = jobs.map(job => job.employer?._id).filter(Boolean);
    const profiles = await EmployerProfile.find({ userId: { $in: employerIds } });
    const profileMap = profiles.reduce((map, p) => {
      map[String(p.userId)] = p;
      return map;
    }, {});

    const jobIdsForCounts = jobs.map((job) => job._id);
    const [countMap, hiredCountMap] = await Promise.all([
      getApplicationCountMap(jobIdsForCounts),
      getHiredCountMap(jobIdsForCounts),
    ]);
    const jobsWithCounts = await Promise.all(jobs.map(async (job) => {
      const jobObj = job.toObject();
      const employer = jobObj.employer;
      if (employer && profileMap[String(employer._id)]) {
        employer.profile = profileMap[String(employer._id)];
      }
      // Registration data and contact-person details are never public, and a
      // signed-out visitor gets no employer email or phone.
      if (employer) {
        jobObj.employer = scrubEmployerForJobPayload(employer, req.user || null);
        jobObj.employer.cover = await resolveCover(employer.cover);
      }
      // A signed-out visitor never sees how many people applied.
      if (req.user) jobObj.applicationCount = Number(countMap[String(job._id)] || 0);
      jobObj.remainingSlots = Math.max(0, Number(jobObj.slots || 0) - Number(hiredCountMap[String(job._id)] || 0));
      jobObj.qualifications = formatQualifications(jobObj.qualifications);
      return jobObj;
    }));

    // A job whose slots are all taken is off the feed.
    res.json(jobsWithCounts.filter((job) => !isFilledJob(job)));
  } catch (error) {
    logger.error("Get jobs error:", error.message);
    res.status(500).json({ message: "Failed to fetch jobs" });
  }
};

// ---------------------------------------------------------------------
// Get featured jobs for homepage (with employer profiles)
// Filters out closed jobs, jobs past deadline, and archived jobs
// Also filters out jobs where the user has applied and been hired
// ---------------------------------------------------------------------
exports.getHomepageJobs = async (req, res) => {
  try {
    let jobs = await JobVacancy.find({ isActive: true, status: { $ne: "closed" } })
      .populate("employer", "name email role companyName industry companySize website businessAddress companyDescription verificationStatus phone isActive profileImage cover")
      .sort({ createdAt: -1 });

    // Filter out closed, expired, and archived jobs
    jobs = jobs.filter(job => isJobVisibleToJobseekers(job));

    // Hide jobs whose employer account is suspended/deactivated.
    jobs = jobs.filter(job => job.employer && !isEmployerUnlisted(job.employer));

    // If user is logged in as a jobseeker, filter out jobs where they've been hired
    if (req.user && req.user.role === "jobseeker") {
      const userHiredJobs = await JobApplication.find({
        applicant: req.user.id,
        status: { $in: ["hired", "Accepted"] }
      }).select("vacancy");
      
      const hiredJobIds = new Set(userHiredJobs.map(app => String(app.vacancy)));
      jobs = jobs.filter(job => !hiredJobIds.has(String(job._id)));
    }

    // Attach employer profiles
    const employerIds = jobs.map(job => job.employer?._id).filter(Boolean);
    const profiles = await EmployerProfile.find({ userId: { $in: employerIds } });
    const profileMap = profiles.reduce((map, p) => {
      map[String(p.userId)] = p;
      return map;
    }, {});

    const jobsWithProfile = await Promise.all(jobs.map(async job => {
      const jobObj = job.toObject();
      const employer = jobObj.employer;
      if (employer && profileMap[String(employer._id)]) {
        employer.profile = profileMap[String(employer._id)];
      }
      // /homepage has no authentication: never any employer email or phone.
      if (employer) {
        jobObj.employer = scrubEmployerForJobPayload(employer, null);
        jobObj.employer.cover = await resolveCover(employer.cover);
      }
      jobObj.qualifications = formatQualifications(jobObj.qualifications);
      return jobObj;
    }));

    // This route has no authentication, so it never carries an applicant count.
    const featuredJobs = (await getHomepageJobsPayload(jobsWithProfile, 4)).map(({ applicationCount, ...rest }) => rest);
    res.json(featuredJobs);
  } catch (error) {
    logger.error("Get homepage jobs error:", error.message);
    res.status(500).json({ message: "Failed to fetch featured jobs" });
  }
};

// ---------------------------------------------------------------------
// Get single job by ID (with employer profile)
// ---------------------------------------------------------------------
exports.getJobById = async (req, res) => {
  try {
    // A signed-out visitor gets the public view of a job, and only if it is publicly
    // available (the one visibility rule); anything else answers like a missing job.
    if (!req.user) {
      res.set("Cache-Control", "no-store");
      const publicJob = await findPublicJob(req.params.id);
      if (!publicJob) return res.status(404).json({ message: "Job not found" });
      return res.json(publicJob);
    }

    const job = await JobVacancy.findById(req.params.id)
      .populate("employer", "name email role companyName industry companySize website businessAddress companyDescription verificationStatus phone isActive profileImage cover");
    if (!job) return res.status(404).json({ message: "Job not found" });

    // Treat a suspended employer's posting as unavailable to the public.
    const viewerIsPrivileged =
      req.user && (req.user.role === "admin" || String(req.user.id) === String(job.employer?._id));
    if (job.employer && isEmployerUnlisted(job.employer) && !viewerIsPrivileged) {
      // Identical to a missing job: no title, no hint that the employer account
      // is suspended or deactivated.
      return res.status(404).json({ message: "Job not found" });
    }

    // Drafts were never published; archived postings stay readable only to
    // someone who applied (My Applications links back to them).
    if (!viewerIsPrivileged && req.user.role !== "superadmin") {
      const hidden =
        job.status === "draft" ||
        (job.archived && !(await JobApplication.exists({ applicant: req.user.id, vacancy: job._id })));
      if (hidden) return res.status(404).json({ message: "Job not found" });
    }

    // Attach employer profile
    const jobObj = job.toObject();
    if (jobObj.employer) {
      const profile = await EmployerProfile.findOne({ userId: jobObj.employer._id });
      if (profile) {
        jobObj.employer.profile = profile;
      }
      const rawCover = jobObj.employer.cover;
      jobObj.employer = scrubEmployerForJobPayload(jobObj.employer, req.user || null);
      jobObj.employer.cover = await resolveCover(rawCover);
    }

    const [countMap, hiredCountMap, approvedCountMap] = await Promise.all([
      getApplicationCountMap([job._id]),
      getHiredCountMap([job._id]),
      getApprovedCountMap([job._id]),
    ]);
    jobObj.applicationCount = Number(countMap[String(job._id)] || 0);
    // Like the applicant count, the approved count is for signed-in users only.
    if (req.user) jobObj.approvedCount = Number(approvedCountMap[String(job._id)] || 0);
    jobObj.remainingSlots = Math.max(0, Number(jobObj.slots || 0) - Number(hiredCountMap[String(job._id)] || 0));
    jobObj.qualifications = formatQualifications(jobObj.qualifications);

    // "Your match" panel data — only meaningful for the jobseeker actually
    // viewing it, and only when something on the job is even scoreable.
    // Both the literal checklist (requirements met/missing) and the fuzzy
    // per-dimension breakdown (relevanceScore/matchBreakdown/coverage) are
    // computed here from the SAME seeker object, so the "Why this match?"
    // panel (§A.3) always agrees with the must-have list on this page.
    if (req.user?.role === "jobseeker" || req.user?.role === "employee" || req.user?.role === "resident") {
      try {
        const [seekerUser, seekerProfile] = await Promise.all([
          User.findById(req.user.id).select(SEEKER_USER_FIELDS).lean(),
          JobseekerProfile.findOne({ userId: req.user.id }).select(SEEKER_PROFILE_FIELDS).lean(),
        ]);
        const seeker = buildSeekerForMatching(seekerUser, seekerProfile);
        jobObj.checklistMatch = computeChecklistMatch(jobObj, seeker);
        // P0-02 — resolve this job's configured weights and compute the
        // industry dimension the exact same way the job board does, so the
        // relevance score shown here always matches the board's for the
        // same applicant/job (markdowns/MATCHMAKING_DEPLOYMENT_CHECKLIST.md).
        const weights = await resolveJobWeightsForScoring(jobObj);
        const industryScoreOverride = applicantIndustryPreferenceScore(
          jobObj,
          seeker.profile.preferredIndustries,
          seeker.user.industryPreferenceLevel
        );
        const unified = computeUnifiedScore(jobObj, seeker, industryScoreOverride, weights);
        if (unified) {
          jobObj.relevanceScore = unified.score;
          jobObj.matchBreakdown = { coverage: unified.coverage, ...unified.breakdown };
          if (unified.disqualified) jobObj.disqualified = unified.disqualified;
        }
      } catch (err) {
        logger.error("Checklist match error:", { jobId: req.params.id, error: err.message });
      }
    }

    res.json(jobObj);
  } catch (error) {
    logger.error("Get job by ID error:", { jobId: req.params.id, error: error.message });
    res.status(500).json({ message: "Failed to fetch job details" });
  }
};

// ---------------------------------------------------------------------
// Can this jobseeker prepare documents for this job? (Studio "applying" mode)
// ---------------------------------------------------------------------
// Same rules as applyToJob, answered before anything is written: the job exists and is listed
// (a missing job and an unlisted employer answer the same 404), it is open, and the applicant has
// not already applied. Returns only what the letter needs; never employer contact details.
exports.getApplyContext = async (req, res) => {
  try {
    if (await isAlreadyHired(req.user.id)) return res.status(403).json(ALREADY_HIRED);

    const job = await JobVacancy.findById(req.params.id);
    if (!job) return res.status(404).json({ code: "JOB_NOT_FOUND", message: "This job could not be found." });

    const employer = job.employer && (await User.findById(job.employer).select("name companyName isActive accountStatus"));
    if (!employer || isEmployerUnlisted(employer)) {
      return res.status(404).json({ code: "JOB_NOT_FOUND", message: "This job could not be found." });
    }
    if (job.status !== "active" || !isJobVisibleToJobseekers(job)) {
      return res.status(400).json({ code: "JOB_CLOSED", message: "This job is no longer accepting applications." });
    }

    const existing = await JobApplication.findOne({ applicant: req.user.id, vacancy: job._id }).select("status").lean();
    if (existing && existing.status !== "withdrawn") {
      return res.status(409).json({ code: "ALREADY_APPLIED", message: "You have already applied to this job." });
    }

    return res.json({
      job: {
        _id: String(job._id),
        title: job.title,
        companyName: employer.companyName || employer.name || "",
        hiringManagerName: job.hiringManagerName || "",
        location: job.location || "",
      },
    });
  } catch (error) {
    logger.error("Get apply context error:", { jobId: req.params.id, error: error.message });
    return res.status(500).json({ message: "Failed to check this job" });
  }
};

// Resolves a `resumeDocumentId`/`coverLetterDocumentId` body field to the
// owning JobseekerDocument (or null), scoped to this jobseeker and kind, so
// an applicant can only ever attach a document from their own library.
const resolveOwnedDocument = async (documentId, ownerId, kind) => {
  if (!documentId || !mongoose.isValidObjectId(documentId)) return null;
  return JobseekerDocument.findOne({ _id: documentId, owner: ownerId, kind });
};

// ---------------------------------------------------------------------
// Apply to a job (jobseeker)
// ---------------------------------------------------------------------
// Optional "Include my photo in this application" (multipart sends strings). Old
// clients omit it and get false.
const wantsIncludePhoto = (body) => body && (body.includePhoto === true || body.includePhoto === "true");

exports.applyToJob = async (req, res) => {
  const resumeUpload = Array.isArray(req.files?.resume) ? req.files.resume[0] : req.file;
  const coverLetterUpload = Array.isArray(req.files?.coverLetterFile) ? req.files.coverLetterFile[0] : null;
  // Orphan cleanup on error is handled by the cleanupUploadedFiles middleware.
  let session;
  // Flips to true once commitTransaction succeeds. Before that, any failure
  // aborts the transaction and lets the upload cleanup run; after it, the
  // application is saved and later steps are best-effort only.
  let committed = false;

  try {
    // Defense in depth: the route already runs requireJobApplyAge, but this
    // endpoint creates the application, so it re-checks the age itself.
    const ageDenial = getAgeDenial(req.user, "jobApply");
    if (ageDenial) return sendAgeDenial(res, ageDenial);

    if (await isAlreadyHired(req.user.id)) return res.status(403).json(ALREADY_HIRED);

    const job = await JobVacancy.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    // A stale page or direct API call must not bypass the same publication,
    // deadline and employer-state rules used by the job board.
    if (job.status !== "active" || !isJobVisibleToJobseekers(job)) {
      return res.status(400).json({ message: "This job is no longer accepting applications." });
    }
    const employer = job.employer && await User.findById(job.employer).select("isActive accountStatus");
    if (!employer || isEmployerUnlisted(employer)) {
      return res.status(400).json({ message: "This job is no longer accepting applications." });
    }

    // A saved-document reference is only used when no fresh file was
    // uploaded for that slot, so a one-off replacement always wins.
    const resumeDocument = resumeUpload
      ? null
      : await resolveOwnedDocument(req.body.resumeDocumentId, req.user.id, "resume");
    const coverLetterDocument = coverLetterUpload
      ? null
      : await resolveOwnedDocument(req.body.coverLetterDocumentId, req.user.id, "coverLetter");

    session = await JobApplication.startSession();
    session.startTransaction();

    const existingApplication = await JobApplication.findOne({
      applicant: req.user.id,
      vacancy: job._id,
    }).session(session);

    // A withdrawn application is re-activatable (see below); anything else
    // existing for this (applicant, vacancy) pair blocks a second apply.
    if (existingApplication && existingApplication.status !== "withdrawn") {
      await session.abortTransaction();
      return res.status(400).json({ message: "You have already applied to this job" });
    }

    if (!resumeUpload && !resumeDocument) {
      await session.abortTransaction();
      return res.status(400).json({ message: "Please attach your resume before applying." });
    }

    if (!coverLetterUpload && !coverLetterDocument) {
      await session.abortTransaction();
      return res.status(400).json({ message: "Please attach a cover letter before applying." });
    }

    // A library pick must actually have been tailored for THIS job (see
    // JobseekerDocument.sourceJobId, set only by the Resume & Cover Letter
    // Studio's "tailor for this job" flow) — a fresh upload is accepted
    // as-is since there's no prior "tailored" state to check against it.
    // Enforced server-side, not just by ApplyModal only ever offering the
    // tailored document as a choice, so a direct API call can't skip it.
    if (coverLetterDocument && String(coverLetterDocument.sourceJobId || "") !== String(job._id)) {
      await session.abortTransaction();
      return res.status(400).json({ message: "Please tailor your cover letter for this job before applying." });
    }

    let application;
    if (existingApplication) {
      // Re-applying after a withdrawal reactivates the same row instead of
      // inserting a second one — the unique (applicant, vacancy) index only
      // allows one row per pair. The previously-withdrawn submission's own
      // stored files are replaced by the fresh ones below, same cleanup
      // rule as updateMyApplication: only remove storage that isn't backed
      // by the jobseeker's document library.
      const previousResume = existingApplication.resume;
      const previousResumeWasLibrary = Boolean(existingApplication.resumeDocumentId);
      const previousCoverLetterFile = existingApplication.coverLetterFile;
      const previousCoverLetterWasLibrary = Boolean(existingApplication.coverLetterDocumentId);

      existingApplication.set({
        ...reactivationFields(),
        employerNote: "",
        resume: resumeUpload ? resumeUpload.storedValue : resumeDocument.storedValue,
        resumeDocumentId: resumeDocument ? resumeDocument._id : null,
        coverLetter: req.body.coverLetter || "",
        coverLetterFile: coverLetterUpload ? coverLetterUpload.storedValue : coverLetterDocument ? coverLetterDocument.storedValue : "",
        coverLetterDocumentId: coverLetterDocument ? coverLetterDocument._id : null,
        includePhoto: wantsIncludePhoto(req.body),
        appliedAt: new Date(),
        interview: { scheduledAt: null, mode: null, location: "", notes: "", scheduledBy: null },
      });
      await existingApplication.save({ session });
      application = [existingApplication];

      if (previousResume && previousResume !== existingApplication.resume && !previousResumeWasLibrary) {
        Promise.resolve(storageService.remove(previousResume)).catch((err) =>
          logger.error("Failed to remove previous resume from storage on reapply", { applicationId: String(existingApplication._id), error: err.message })
        );
      }
      if (previousCoverLetterFile && previousCoverLetterFile !== existingApplication.coverLetterFile && !previousCoverLetterWasLibrary) {
        Promise.resolve(storageService.remove(previousCoverLetterFile)).catch((err) =>
          logger.error("Failed to remove previous cover letter from storage on reapply", { applicationId: String(existingApplication._id), error: err.message })
        );
      }
    } else {
      application = await JobApplication.create([{
        applicant: req.user.id,
        vacancy: job._id,
        resume: resumeUpload ? resumeUpload.storedValue : resumeDocument.storedValue,
        resumeDocumentId: resumeDocument ? resumeDocument._id : null,
        coverLetter: req.body.coverLetter || "",
        coverLetterFile: coverLetterUpload ? coverLetterUpload.storedValue : coverLetterDocument ? coverLetterDocument.storedValue : "",
        coverLetterDocumentId: coverLetterDocument ? coverLetterDocument._id : null,
        includePhoto: wantsIncludePhoto(req.body),
      }], { session });
    }

    await session.commitTransaction();
    committed = true;
    // The application row now references the uploaded files, so from here on
    // nothing may delete them (see cleanupUploadedFiles in middleware/upload.js).
    req.uploadsCommitted = true;

    // Everything below is best-effort: the application is saved, so a failing
    // notification or audit write must not turn this into an error response
    // (the user would retry and get "already applied", with files deleted).
    const postCommitCtx = { req, resourceType: "application", resourceId: application[0]._id };
    const io = req.app.get("io");
    await runPostCommit("application.notify_employer", postCommitCtx, () =>
      createNotificationForUser({
        recipientId: job.employer,
        actorId: req.user.id,
        type: "job_application",
        title: "New job application",
        message: `A candidate applied for ${job.title}.`,
        relatedEntityType: "application",
        relatedEntityId: application[0]._id,
        actionUrl: "/employer",
        metadata: {
          jobId: String(job._id),
          applicationId: String(application[0]._id),
        },
        io,
        preferenceKey: "notifyNewApplicant",
      })
    );

    // Fresh activity — this vacancy is no longer a candidate for the
    // "about to auto-close" warning until it goes quiet again.
    JobVacancy.updateOne({ _id: job._id }, { $set: { expiryWarnedAt: null } }).catch((err) =>
      logger.error("Failed to clear expiryWarnedAt after new application", { jobId: String(job._id), error: err.message })
    );

    logger.info(`Application submitted: ${application[0]._id} for job ${job._id} by user ${req.user.id}`);

    await runPostCommit("application.audit", postCommitCtx, () =>
      logAuditEvent({
        req,
        actorId: req.user.id,
        actorRole: "jobseeker",
        action: "job.application.created",
        targetType: "application",
        targetId: String(application[0]._id),
        severity: "info",
        metadata: { jobId: String(job._id), jobTitle: job.title },
      })
    );

    return res.json({ message: "Application submitted successfully", application: application[0] });
  } catch (error) {
    // Uploaded files are cleaned up by the cleanupUploadedFiles middleware on
    // error responses — unless the transaction already committed (above), in
    // which case the saved application owns them.
    //
    // Abort only a transaction that is still open, and never let a failing
    // abort mask the error that got us here (it used to skip the E11000
    // mapping and the log line below).
    if (!committed && session?.inTransaction()) {
      try {
        await session.abortTransaction();
      } catch (abortError) {
        logger.error("Failed to abort application transaction", {
          userId: req.user?.id,
          jobId: req.params.id,
          error: abortError.message,
        });
      }
    }

    // Two near-simultaneous requests can both pass the findOne duplicate
    // check above; the unique (applicant, vacancy) index on JobApplication
    // is what actually stops the second insert, surfacing here as E11000.
    if (error.code === 11000) {
      return res.status(400).json({ message: "You have already applied to this job" });
    }

    logger.error("Application submission error:", {
      userId: req.user?.id,
      jobId: req.params.id,
      error: error.message,
      stack: error.stack
    });

    res.status(500).json({
      message: process.env.NODE_ENV === "production"
        ? "Failed to submit application. Please try again later."
        : error.message
    });
  } finally {
    if (session) await session.endSession();
  }
};

// ---------------------------------------------------------------------
// Get all applications for a job (employer/admin)
// ---------------------------------------------------------------------
exports.getApplicationsForJob = async (req, res) => {
  try {
    const job = await JobVacancy.findById(req.params.id);
    if (!job) return res.status(404).json({ message: "Job not found" });

    if (job.employer.toString() !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    let applications = await JobApplication.find({ vacancy: job._id, status: { $ne: "withdrawn" } })
      .populate("applicant", "name email about isActive")
      .sort({ appliedAt: -1 });

    // Hide applications from jobseekers whose account is suspended/deleted.
    applications = applications.filter(
      (application) => application.applicant && application.applicant.isActive !== false
    );

    if (String(job.employer) === String(req.user.id)) {
      for (const application of applications) {
        const conversation = await ensureConversationBetweenUsers(req.user.id, application.applicant?._id);
        const hasExistingMessage = await Message.exists({ conversationId: conversation._id });

        if (!hasExistingMessage) {
          const applicantName = application.applicant?.name || "there";
          const autoContent = `Hi ${applicantName}, we've reviewed your application for ${job.title}. We'd like to get in touch with you.`;

          const autoMessage = await Message.create({
            conversationId: conversation._id,
            sender: req.user.id,
            content: autoContent,
            isRead: false,
          });

          conversation.lastMessage = autoMessage.content;
          conversation.lastMessageAt = autoMessage.createdAt;
          await conversation.save();
        }
      }
    }

    res.json(applications);
  } catch (error) {
    logger.error("Get applications error:", { jobId: req.params.id, error: error.message });
    res.status(500).json({ message: "Failed to fetch applications" });
  }
};

// ---------------------------------------------------------------------
// Get current user's applications (jobseeker)
// ---------------------------------------------------------------------
const MY_APPLICATIONS_POPULATE = {
  path: "vacancy",
  select: "title location employer qualifications",
  populate: {
    path: "employer",
    select: "name email companyName isActive profileImage",
  },
};

const normalizeMyApplications = async (applications) =>
  Promise.all(
    applications.map(async (application) => {
      const data = application.toObject();
      const vacancy = data?.vacancy;

      if (!vacancy) {
        return data;
      }

      // Format qualifications
      if (vacancy.qualifications) {
        vacancy.qualifications = formatQualifications(vacancy.qualifications);
      }

      const employerValue = vacancy.employer;
      const alreadyPopulated = employerValue && typeof employerValue === "object" && employerValue.name;

      // Surface a marker the client uses to show "Employer unavailable"
      // instead of a working job link when the employer is suspended.
      if (employerValue && typeof employerValue === "object" && employerValue.isActive === false) {
        vacancy.employerUnavailable = true;
      }

      if (alreadyPopulated) {
        return data;
      }

      const employerId =
        typeof employerValue === "string"
          ? employerValue
          : employerValue?._id
            ? String(employerValue._id)
            : null;

      if (!employerId) {
        vacancy.employer = { name: "Unknown", companyName: "No company name" };
        return data;
      }

      const employerProfile = await User.findById(employerId).select("name email companyName isActive").lean();
      vacancy.employer = employerProfile || { name: "Unknown", companyName: "No company name" };
      if (employerProfile && employerProfile.isActive === false) {
        vacancy.employerUnavailable = true;
      }

      return data;
    })
  );

// Tab keys the client filters by, mapped to the raw (case-insensitive) status
// values stored on legacy and current documents.
const MY_APPLICATIONS_STATUS_TABS = {
  pending: ["pending", "applied"],
  // "reviewed" tolerated here for any row not yet migrated by
  // server/scripts/migrateApplicationStatuses.js.
  under_review: ["under_review", "reviewed"],
  shortlisted: ["shortlisted"],
  interview: ["interview_scheduled", "interviewed"],
  approved: ["approved"],
  accepted: ["accepted", "hired"],
  rejected: ["rejected"],
  withdrawn: ["withdrawn"],
};

// PUT /jobs/applications/:applicationId/end-employment  (the applicant: "I'm no longer employed here")
exports.endMyEmployment = async (req, res) => {
  try {
    const application = await JobApplication.findById(req.params.applicationId).populate("vacancy", "title employer");
    if (!application || String(application.applicant) !== String(req.user.id)) {
      return res.status(404).json({ message: "Application not found" });
    }
    if (!HIRED_VALUES.includes(application.status)) {
      return res.status(409).json({ code: "NOT_HIRED", message: "Only a hired application can be marked as ended." });
    }
    if (application.employmentEndedAt) {
      return res.status(409).json({ code: "ALREADY_ENDED", message: "This employment is already marked as ended." });
    }
    const parsed = parseEnd(req.body, application.hiredAt);
    if (parsed.error) return res.status(400).json({ message: parsed.error });

    if (!(await recordEnd(application._id, { by: "applicant", ...parsed }))) {
      return res.status(409).json({ code: "ALREADY_ENDED", message: "This employment is already marked as ended." });
    }

    // Saved. The rest is best-effort: it never turns a saved end into an error.
    const ctx = { req, resourceType: "application", resourceId: application._id };
    await runPostCommit("employment_end.profile", ctx, () => syncProfile(req.user.id, application._id, parsed.reason));
    const title = application.vacancy?.title || "this job";
    await runPostCommit("employment_end.notify_employer", ctx, () =>
      createNotificationForUser({
        recipientId: application.vacancy?.employer,
        actorId: req.user.id,
        type: "application_status",
        title: "Employment ended",
        message: `${req.user.name || "A hired applicant"} marked their employment as "${title}" as ended (${END_REASON_LABELS[parsed.reason]}).`,
        relatedEntityType: "application",
        relatedEntityId: application._id,
        actionUrl: "/employer",
        metadata: { reason: parsed.reason, endedBy: "applicant" },
        io: req.app.get("io"),
      })
    );
    await runPostCommit("employment_end.audit", ctx, () =>
      logAuditEvent({
        req,
        actorId: req.user.id,
        actorRole: "jobseeker",
        action: "jobseeker.application.employment_ended",
        targetType: "application",
        targetId: String(application._id),
        severity: "info",
        metadata: { reason: parsed.reason, jobTitle: title },
      })
    );

    return res.json({ message: "Employment marked as ended.", employmentEndedAt: parsed.endedAt, employmentEndReason: parsed.reason });
  } catch (error) {
    logger.error("End my employment error:", { userId: req.user?.id, error: error.message });
    return res.status(500).json({ message: "Failed to end employment" });
  }
};

exports.getMyApplications = async (req, res) => {
  try {
    const baseFilter = { applicant: req.user.id };
    const isPaginatedRequest =
      req.query.page !== undefined || req.query.limit !== undefined || req.query.status !== undefined;

    if (!isPaginatedRequest) {
      const applications = await JobApplication.find(baseFilter)
        .populate(MY_APPLICATIONS_POPULATE)
        .sort({ appliedAt: -1 });

      return res.json(await normalizeMyApplications(applications));
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 5, 1), 100);
    const tab = String(req.query.status || "all").trim().toLowerCase();

    const filter = { ...baseFilter };
    if (tab !== "all" && MY_APPLICATIONS_STATUS_TABS[tab]) {
      filter.status = {
        $in: MY_APPLICATIONS_STATUS_TABS[tab].map((value) => new RegExp(`^${value}$`, "i")),
      };
    }

    const [total, applications, statusBuckets] = await Promise.all([
      JobApplication.countDocuments(filter),
      JobApplication.find(filter)
        .populate(MY_APPLICATIONS_POPULATE)
        .sort({ appliedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      JobApplication.aggregate([
        // aggregate() skips Mongoose's automatic query casting, so the
        // applicant id must be cast to ObjectId explicitly here.
        { $match: { applicant: new mongoose.Types.ObjectId(req.user.id) } },
        { $group: { _id: { $toLower: "$status" }, count: { $sum: 1 } } },
      ]),
    ]);

    const bucketCount = {};
    statusBuckets.forEach((bucket) => {
      bucketCount[bucket._id || "pending"] = bucket.count;
    });

    const counts = {
      all: statusBuckets.reduce((sum, bucket) => sum + bucket.count, 0),
      pending: (bucketCount.pending || 0) + (bucketCount.applied || 0),
      under_review: (bucketCount.under_review || 0) + (bucketCount.reviewed || 0),
      shortlisted: bucketCount.shortlisted || 0,
      interview: (bucketCount.interview_scheduled || 0) + (bucketCount.interviewed || 0),
      approved: bucketCount.approved || 0,
      accepted: (bucketCount.accepted || 0) + (bucketCount.hired || 0),
      rejected: bucketCount.rejected || 0,
      withdrawn: bucketCount.withdrawn || 0,
    };

    return res.json({
      items: await normalizeMyApplications(applications),
      total,
      totalPages: Math.max(Math.ceil(total / limit), 1),
      currentPage: page,
      counts,
    });
  } catch (error) {
    logger.error("Get my applications error:", { userId: req.user.id, error: error.message });
    res.status(500).json({ message: "Failed to fetch your applications" });
  }
};

// ---------------------------------------------------------------------
// Update my application (jobseeker)
// ---------------------------------------------------------------------
exports.updateMyApplication = async (req, res) => {
  try {
    const application = await JobApplication.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }

    if (application.applicant.toString() !== req.user.id) {
      return res.status(403).json({ message: "You can only update your own applications" });
    }

    const resumeUpload = Array.isArray(req.files?.resume) ? req.files.resume[0] : req.file;
    const coverLetterUpload = Array.isArray(req.files?.coverLetterFile) ? req.files.coverLetterFile[0] : null;
    const resumeDocument = resumeUpload
      ? null
      : await resolveOwnedDocument(req.body.resumeDocumentId, req.user.id, "resume");
    const coverLetterDocument = coverLetterUpload
      ? null
      : await resolveOwnedDocument(req.body.coverLetterDocumentId, req.user.id, "coverLetter");

    if (resumeUpload || resumeDocument) {
      const previous = application.resume;
      // Never delete storage for a file that was borrowed from the jobseeker's
      // document library — it may still back other applications there.
      const previousWasLibrary = Boolean(application.resumeDocumentId);
      application.resume = resumeUpload ? resumeUpload.storedValue : resumeDocument.storedValue;
      application.resumeDocumentId = resumeDocument ? resumeDocument._id : null;
      if (previous && previous !== application.resume && !previousWasLibrary) {
        Promise.resolve(storageService.remove(previous)).catch((err) =>
          logger.error("Failed to remove replaced resume from storage", { applicationId: req.params.id, error: err.message })
        );
      }
    }

    if (coverLetterUpload || coverLetterDocument) {
      const previous = application.coverLetterFile;
      const previousWasLibrary = Boolean(application.coverLetterDocumentId);
      application.coverLetterFile = coverLetterUpload ? coverLetterUpload.storedValue : coverLetterDocument.storedValue;
      application.coverLetterDocumentId = coverLetterDocument ? coverLetterDocument._id : null;
      application.coverLetter = "";
      if (previous && previous !== application.coverLetterFile && !previousWasLibrary) {
        Promise.resolve(storageService.remove(previous)).catch((err) =>
          logger.error("Failed to remove replaced cover letter from storage", { applicationId: req.params.id, error: err.message })
        );
      }
    }

    // Optional "Include my photo in this application" change (omitted = unchanged).
    if (req.body && (req.body.includePhoto === true || req.body.includePhoto === "true" || req.body.includePhoto === false || req.body.includePhoto === "false")) {
      application.includePhoto = wantsIncludePhoto(req.body);
    }
    await application.save();

    const populated = await JobApplication.findById(application._id)
      .populate({
        path: "vacancy",
        select: "title location employer qualifications",
        populate: {
          path: "employer",
          select: "name email companyName",
        },
      });

    const normalizedApplication = populated?.toObject ? populated.toObject() : populated;
    if (normalizedApplication?.vacancy) {
      // Format qualifications
      if (normalizedApplication.vacancy.qualifications) {
        normalizedApplication.vacancy.qualifications = formatQualifications(normalizedApplication.vacancy.qualifications);
      }

      const employerValue = normalizedApplication.vacancy.employer;
      const alreadyPopulated = employerValue && typeof employerValue === "object" && employerValue.name;

      if (!alreadyPopulated) {
        const employerId =
          typeof employerValue === "string"
            ? employerValue
            : employerValue?._id
              ? String(employerValue._id)
              : null;

        if (employerId) {
          const employerProfile = await User.findById(employerId).select("name email companyName").lean();
          normalizedApplication.vacancy.employer = employerProfile || { name: "Unknown", companyName: "No company name" };
        }
      }
    }

    logger.info(`Application updated: ${req.params.id} by user ${req.user.id}`);

    await logAuditEvent({
      req,
      actorId: req.user.id,
      actorRole: "jobseeker",
      action: "job.application.updated",
      targetType: "application",
      targetId: String(req.params.id),
      severity: "info",
    });

    res.json({ message: "Application updated successfully", application: normalizedApplication });
  } catch (error) {
    logger.error("Update application error:", { applicationId: req.params.id, error: error.message });
    res.status(500).json({ 
      message: process.env.NODE_ENV === "production" 
        ? "Failed to update application" 
        : error.message 
    });
  }
};

// ---------------------------------------------------------------------
// Delete my application (jobseeker)
// ---------------------------------------------------------------------
exports.deleteMyApplication = async (req, res) => {
  try {
    const application = await JobApplication.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }

    if (application.applicant.toString() !== req.user.id) {
      return res.status(403).json({ message: "You can only delete your own applications" });
    }

    if (application.status === "hired") {
      return res.status(400).json({
        message: "You can't withdraw an application after being hired. Contact the employer or an administrator.",
      });
    }

    // Withdrawal is a status change, not a delete — the row (and its audit
    // trail) persists so the applicant and employer can both still see that
    // it was withdrawn, and a re-apply (see applyToJob) reactivates this
    // same row rather than needing a second one. Stored files are no longer
    // removed here for the same reason: the record they belong to still
    // exists.
    const reason = resolveReason(WITHDRAWAL_REASONS, req.body?.withdrawalReason, req.body?.withdrawalReasonOther);
    if (!reason.ok) {
      return res.status(400).json({ message: reason.message });
    }
    application.withdrawalReason = reason.reason;
    application.withdrawalReasonOther = reason.reasonOther;
    setApplicationStatus(application, "withdrawn");
    await application.save();
    logger.info(`Application withdrawn: ${req.params.id} by user ${req.user.id}`);

    await logAuditEvent({
      req,
      actorId: req.user.id,
      actorRole: "jobseeker",
      action: "job.application.deleted",
      targetType: "application",
      targetId: String(application._id),
      severity: "info",
    });

    res.json({ message: "Application withdrawn successfully", id: application._id });
  } catch (error) {
    logger.error("Delete application error:", { applicationId: req.params.id, error: error.message });
    res.status(500).json({ message: "Failed to delete application" });
  }
};

// ---------------------------------------------------------------------
// Close a job (employer or admin) - marks job as closed
// If deadline is past, this happens automatically
// If no deadline, employer can manually close it
// ---------------------------------------------------------------------
exports.closeJob = async (req, res) => {
  try {
    const job = await JobVacancy.findById(req.params.id);
    if (!job) return res.status(404).json({ message: "Job not found" });

    if (job.employer.toString() !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({ message: "You can only close your own job postings" });
    }

    if (job.archived) {
      return res.json({ message: "Job already archived", job: job.toObject() });
    }

    const io = req.app.get("io");
    const isAdminActingOnAnothersJob = req.user.role === "admin" && job.employer.toString() !== req.user.id;

    job.status = "closed";
    job.closedAt = new Date();
    const archivedJob = await archiveJobRecord(job, "manual_close", io, { closedBy: isAdminActingOnAnothersJob ? "admin" : "employer" });

    if (isAdminActingOnAnothersJob) {
      await createNotificationForUser({
        recipientId: job.employer,
        actorId: req.user.id,
        type: "admin_action",
        title: "Your job posting was closed",
        message: `An administrator closed your job posting "${job.title}".`,
        relatedEntityType: "job",
        relatedEntityId: job._id,
        actionUrl: "/employer",
        io,
      });
    }

    logger.info(`Job closed and archived: ${req.params.id} by user ${req.user.id}`);

    await logAuditEvent({
      req,
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "employer.job.closed",
      targetType: "job",
      targetId: String(req.params.id),
      severity: "info",
    });

    res.json({ message: "Job closed and archived successfully", job: archivedJob.toObject() });
  } catch (error) {
    logger.error("Close job error:", { jobId: req.params.id, error: error.message });
    res.status(500).json({ message: "Failed to close job" });
  }
};

// ---------------------------------------------------------------------
// Archive a job (employer or admin) - marks closed job as archived
// Archived jobs don't appear in employer's active list but are stored
// ---------------------------------------------------------------------
exports.archiveJob = async (req, res) => {
  try {
    const job = await JobVacancy.findById(req.params.id);
    if (!job) return res.status(404).json({ message: "Job not found" });

    if (job.employer.toString() !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({ message: "You can only archive your own job postings" });
    }

    if (job.archived) {
      return res.json({ message: "Job already archived", job: job.toObject() });
    }

    const io = req.app.get("io");
    const isAdminActingOnAnothersJob = req.user.role === "admin" && job.employer.toString() !== req.user.id;
    const wasOpenBeforeArchive = job.status !== "closed";

    if (wasOpenBeforeArchive) {
      job.status = "closed";
      job.closedAt = job.closedAt || new Date();
    }

    const archivedJob = await archiveJobRecord(job, req.body?.reason || "manual_close", io, {
      closedBy: isAdminActingOnAnothersJob ? "admin" : "employer",
      recordCloseReason: wasOpenBeforeArchive,
    });

    if (isAdminActingOnAnothersJob && wasOpenBeforeArchive) {
      await createNotificationForUser({
        recipientId: job.employer,
        actorId: req.user.id,
        type: "admin_action",
        title: "Your job posting was closed",
        message: `An administrator archived your job posting "${job.title}".`,
        relatedEntityType: "job",
        relatedEntityId: job._id,
        actionUrl: "/employer",
        io,
      });
    }

    logger.info(`Job archived: ${req.params.id} by user ${req.user.id}`);

    await logAuditEvent({
      req,
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "employer.job.archived",
      targetType: "job",
      targetId: String(req.params.id),
      severity: "info",
    });

    res.json({ message: "Job archived successfully", job: archivedJob.toObject() });
  } catch (error) {
    logger.error("Archive job error:", { jobId: req.params.id, error: error.message });
    res.status(500).json({ message: "Failed to archive job" });
  }
};

// ---------------------------------------------------------------------
// Reopen a closed job (employer or admin)
// ---------------------------------------------------------------------
exports.reopenJob = async (req, res) => {
  try {
    const job = await JobVacancy.findById(req.params.id);
    if (!job) return res.status(404).json({ message: "Job not found" });

    if (job.employer.toString() !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({ message: "You can only reopen your own job postings" });
    }

    // Only allow reopening if job is closed
    if (job.status !== "closed") {
      return res.status(400).json({ message: "Only closed jobs can be reopened" });
    }

    // Update job status back to active
    job.status = "active";
    job.closedAt = null;
    job.archived = false;
    await job.save();

    if (req.user.role === "admin" && job.employer.toString() !== req.user.id) {
      await createNotificationForUser({
        recipientId: job.employer,
        actorId: req.user.id,
        type: "admin_action",
        title: "Your job posting was reopened",
        message: `An administrator reopened your job posting "${job.title}".`,
        relatedEntityType: "job",
        relatedEntityId: job._id,
        actionUrl: "/employer",
        io: req.app.get("io"),
      });
    }

    logger.info(`Job reopened: ${req.params.id} by user ${req.user.id}`);

    await logAuditEvent({
      req,
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "employer.job.reopened",
      targetType: "job",
      targetId: String(req.params.id),
      severity: "info",
    });

    res.json({ message: "Job reopened successfully", job: job.toObject() });
  } catch (error) {
    logger.error("Reopen job error:", { jobId: req.params.id, error: error.message });
    res.status(500).json({ message: "Failed to reopen job" });
  }
};

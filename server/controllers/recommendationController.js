const JobVacancy = require('../models/JobVacancy');
const JobseekerProfile = require('../models/JobseekerProfile');
const Follow = require('../models/Follow');
const { rankJobsBySkills, computeChecklistMatch } = require('../services/semanticService');
const { SEEKER_USER_FIELDS, SEEKER_PROFILE_FIELDS, buildSeekerForMatching } = require('../services/matchProfileService');
const { seekerSkillLabels } = require('../utils/skillRefs');
const { buildWeightsByJobId } = require('../services/matchWeightsService');
const { getApplicationCountMap, getHiredCountMap } = require('../utils/jobDisplay');
const { escapeRegex } = require('../utils/sanitize');
const { canPersonalizeRecommendations } = require('../utils/personalizationEligibility');
const logger = require('../utils/logger');
const User = require('../models/User');
const { getListedEmployerIds, withListedEmployers } = require('../utils/jobVisibility');
const { scrubEmployerForJobPayload } = require('../services/profileProjection');
const { buildSections, SECTION_KEYS } = require('../services/jobBoardSections');

// A signed-out caller can page through at most this many results and ask for at most
// this many per page. (Signed-in callers are unchanged.)
const VISITOR_MAX_LIMIT = 24;
const VISITOR_MAX_SKIP = 1000;

exports.hybridSearch = async (req, res) => {
  try {
    const {
      industry,
      workNature,
      jobType,
      location,
      salaryMin,
      salaryMax,
      q,
      page,
      limit = 50,
      skip,
      sortBy,
      onlyMeetsRequired,
      sections,
      prefPage,
      closePage,
    } = req.query;

    // Browse Jobs asks for `sections=true`: jobs are split into preferred / close / other
    // BEFORE paging and each section is paged on its own (page = other, prefPage, closePage).
    // Without it the response is the original single flat page, which other screens still use.
    const sectionsMode = ['true', '1', 'all'].includes(String(sections));

    const normalizedSortBy = ['newest', 'salary'].includes(sortBy) ? sortBy : 'match';
    const requireAllMustHaves = onlyMeetsRequired === 'true' || onlyMeetsRequired === true;

    const userId = req.user?.id || req.user?._id;
    const isVisitor = !req.user;

    const parsedLimit = isVisitor
      ? Math.min(Math.max(1, Number(limit) || 50), VISITOR_MAX_LIMIT)
      : Math.max(1, Number(limit) || 50);
    const parsedPage = Math.max(1, Number(page) || 1);
    const requestedSkip = Number.isFinite(Number(skip)) && Number(skip) >= 0
      ? Number(skip)
      : (parsedPage - 1) * parsedLimit;
    const parsedSkip = isVisitor ? Math.min(requestedSkip, VISITOR_MAX_SKIP) : requestedSkip;
    const now = new Date();

    await JobVacancy.updateMany(
      {
        status: "active",
        archived: { $ne: true },
        applicationDeadline: { $ne: null, $lt: now },
      },
      {
        $set: {
          status: "closed",
          closedAt: now,
        },
      }
    );

    logger.debug('[Job Board] search started', { userId: userId ? String(userId) : null });

    // --- 1. Build filter ---
    const filter = { isActive: true, status: { $ne: 'closed' }, archived: { $ne: true } };
    if (industry) {
      // `industry` may arrive as a repeated query param (array), or as a
      // single/comma-separated string — normalize to a list either way.
      // `$in` against JobVacancy.industry (now an array field) matches a job
      // tagged with ANY of the requested industries, and still works
      // unchanged against a not-yet-migrated string-valued document.
      const industries = Array.isArray(industry)
        ? industry
        : String(industry).split(',').map((s) => s.trim()).filter(Boolean);
      if (industries.length) filter.industry = { $in: industries };
    }
    if (workNature) filter.workNature = workNature;
    if (jobType) filter.jobType = jobType;
    if (location) filter.location = { $regex: escapeRegex(location), $options: 'i' };

    // Match jobs whose salary range overlaps the requested range, rather than
    // requiring the job's entire range to sit inside it (which would wrongly
    // exclude e.g. a 15k-25k job from a 20k-30k search).
    if (salaryMin !== undefined && Number.isFinite(Number(salaryMin))) {
      filter.salaryMax = { $ne: null, $gte: Number(salaryMin) };
    }
    if (salaryMax !== undefined && Number.isFinite(Number(salaryMax))) {
      filter.salaryMin = { $ne: null, $lte: Number(salaryMax) };
    }

    // Postings of a suspended, banned or deactivated employer are unlisted:
    // one employer gate, shared with every other public job query.
    // Only postings of an employer that exists and is listed (a deleted or removed
    // account's orphaned postings never show).
    filter.employer = { $in: await getListedEmployerIds() };

    if (q) {
      const qRegex = escapeRegex(String(q).trim().slice(0, 100));
      // Same fields the suggestions offer: title, description, a company name
      // or a listed qualification/skill, so picking a suggestion finds its job.
      const companyIds = await User.find({
        role: 'employer',
        companyName: { $regex: qRegex, $options: 'i' },
      }).distinct('_id');
      filter.$or = [
        { title: { $regex: qRegex, $options: 'i' } },
        { description: { $regex: qRegex, $options: 'i' } },
        { 'qualifications.value': { $regex: qRegex, $options: 'i' } },
      ];
      if (companyIds.length) filter.$or.push({ employer: { $in: companyIds } });
    }

    // --- 2. Get user skills, preferred industries, and preference level ---
    let hasSkills = false;
    let skills = [];
    let preferredIndustries = [];
    let industryPreferenceLevel = 'flexible';
    let expectedSalaryMin = null;
    let expectedSalaryMax = null;
    let preferredOccupations = [];
    let workHistory = [];
    let educationalAttainment = null;
    let workExperienceBand = null;
    let desiredJobTitle = null;
    let seekerDateOfBirth = null;
    let languageProficiency = null;
    // Credential-bearing fields — previously never selected here (see
    // server/services/matchProfileService.js), so the `credentials`
    // dimension read near-zero for every applicant on the job board
    // regardless of what licenses/eligibilities/trainings they actually
    // hold, and the checklist card falsely listed them as "Missing".
    let professionalLicenses = [];
    let eligibilities = [];
    let vocationalTrainings = [];
    let course = null;
    let yearGraduated = null;
    // Location/employment-type fields — without these, the `location` and
    // `employmentType` dimensions have no applicant-side signal and return
    // null (skipped) for every job on the board.
    let presentAddress = null;
    let preferredWorkLocationLocal = [];
    let preferredJobTypes = [];
    let preferredWorkNature = [];

    if (userId) {
      try {
        const profile = await JobseekerProfile.findOne({ userId })
          .select(SEEKER_PROFILE_FIELDS)
          .lean();
        const User = require('../models/User');
        const user = await User.findById(userId)
          .select(`${SEEKER_USER_FIELDS} preferredIndustries industryPreferenceLevel`)
          .lean();

        logger.debug('[Job Board] profile lookup', { userId: String(userId), hasProfile: Boolean(profile) });

        // Skills can live on either the normalized profile or the legacy
        // User document — merge both so scoring never silently misses one.
        const skillSet = new Set();
        // Plus the skillIds and NSRP skill picks, as catalog labels (matching compares them by id).
        [
          ...(Array.isArray(profile?.skills) ? profile.skills : []),
          ...(Array.isArray(user?.skills) ? user.skills : []),
          ...seekerSkillLabels(profile || {}, user || {}),
        ].forEach(skill => {
          const normalized = String(skill).trim();
          if (normalized) skillSet.add(normalized);
        });
        skills = Array.from(skillSet);
        hasSkills = skills.length > 0;

        // Fetch preferred industries from both profile and user model (use user model as source of truth)
        preferredIndustries = Array.isArray(user?.preferredIndustries) ? user.preferredIndustries :
                            (Array.isArray(profile?.preferredIndustries) ? profile.preferredIndustries : []);
        industryPreferenceLevel = user?.industryPreferenceLevel || 'flexible';
        expectedSalaryMin = Number.isFinite(profile?.expectedSalaryMin) ? profile.expectedSalaryMin : null;
        expectedSalaryMax = Number.isFinite(profile?.expectedSalaryMax) ? profile.expectedSalaryMax : null;
        preferredOccupations = Array.isArray(profile?.preferredOccupations) ? profile.preferredOccupations : [];
        workHistory = Array.isArray(profile?.workHistory) ? profile.workHistory : [];
        educationalAttainment = user?.educationalAttainment || null;
        workExperienceBand = user?.workExperience || null;
        desiredJobTitle = user?.desiredJobTitle || null;
        seekerDateOfBirth = user?.dateOfBirth || null;
        languageProficiency = profile?.languageProficiency || null;
        professionalLicenses = Array.isArray(profile?.professionalLicenses) ? profile.professionalLicenses : [];
        eligibilities = Array.isArray(profile?.eligibilities) ? profile.eligibilities : [];
        vocationalTrainings = Array.isArray(profile?.vocationalTrainings) ? profile.vocationalTrainings : [];
        course = profile?.course || null;
        yearGraduated = profile?.yearGraduated || null;
        presentAddress = profile?.presentAddress || null;
        preferredWorkLocationLocal = Array.isArray(profile?.preferredWorkLocationLocal) ? profile.preferredWorkLocationLocal : [];
        preferredJobTypes = Array.isArray(profile?.preferredJobTypes) ? profile.preferredJobTypes : [];
        preferredWorkNature = Array.isArray(profile?.preferredWorkNature) ? profile.preferredWorkNature : [];

        logger.debug('[Job Board] seeker signal loaded', {
          userId: String(userId),
          skillCount: skills.length,
          preferredIndustryCount: preferredIndustries.length,
          industryPreferenceLevel,
        });
      } catch (err) {
        logger.error('[Job Board] Error fetching skills/preferences:', err);
      }
    }

    logger.debug('[Job Board] search context', {
      userId: userId ? String(userId) : null,
      hasSkills,
      preferredIndustryCount: preferredIndustries.length,
    });

    // --- 2.6. Followed employers are fast-tracked to the top of recommendations ---
    let followedEmployerIds = new Set();
    if (userId) {
      try {
        const follows = await Follow.find({ follower: userId }).select('following');
        followedEmployerIds = new Set(follows.map((f) => String(f.following)));
      } catch (err) {
        console.error('[Job Board] Error fetching followed employers:', err);
      }
    }

    // --- 2.5. Get user's applied jobs (to filter them out) ---
    let appliedJobIds = new Set();
    if (userId) {
      try {
        const JobApplication = require('../models/JobApplication');
        // A withdrawn application should reappear as a normal, un-applied
        // job on the board — applyToJob reactivates that same row if the
        // seeker applies again, so it shouldn't stay hidden as "applied".
        const userApplications = await JobApplication.find({
          applicant: userId,
          status: { $ne: 'withdrawn' },
        }).select('vacancy');
        appliedJobIds = new Set(userApplications.map(app => String(app.vacancy)));
        console.log(`[Job Board] User has applied to ${appliedJobIds.size} jobs`);
      } catch (err) {
        console.error('[Job Board] Error fetching user applications:', err);
      }
    }

    // --- 3. Fetch jobs ---
    const jobs = await JobVacancy.find(filter)
      // Must mirror every job field computeChecklistMatch()/computeUnifiedScore()
      // read (see jobController.getJobById, which fetches the full document) —
      // omitting one here silently drops that dimension's points only on the
      // board, producing a match % that disagrees with the job detail page for
      // the same applicant/job.
      .select('title description responsibilities qualifications industry workNature jobType location salary slots createdAt salaryMin salaryMax employer status isActive archived applicationDeadline minAge maxAge minEducationLevel educationOrEquivalentExperience minExperienceYears languageRequirements')
      .populate('employer', 'name email phone companyName companyDescription website verificationStatus industry companySize businessAddress profileImage')
      .sort({ createdAt: -1 })
      .lean();

    if (!jobs.length) {
      console.log('[Job Board] No jobs found.');
      if (sectionsMode) {
        return res.json({
          sections: buildSections([], { limit: parsedLimit }),
          total: 0,
          unfilteredTotal: 0,
          limit: parsedLimit,
          hasSkills,
          preferredIndustries,
          industryPreferenceLevel,
        });
      }
      return res.json({ jobs: [], total: 0, hasSkills });
    }

    // --- 3.5 Get application counts for all jobs ---
    const jobIds = jobs.map(job => job._id);
    const [countMap, hiredCountMap] = await Promise.all([
      getApplicationCountMap(jobIds),
      getHiredCountMap(jobIds),
    ]);

    const visibleJobs = jobs.filter((job) => {
      if (job.archived || job.status === "closed") return false;
      if (Number(job.slots || 0) > 0 && Number(hiredCountMap[String(job._id)] || 0) >= Number(job.slots)) return false;
      if (!job.applicationDeadline) return true;

      const deadline = new Date(job.applicationDeadline);
      if (Number.isNaN(deadline.getTime())) return true;

      return deadline >= now;
    });

    let rankedJobs = [];

    // --- 4. Filter out jobs user has already applied to ---
    let filteredJobs = visibleJobs.filter(job => !appliedJobIds.has(String(job._id)));
    if (appliedJobIds.size > 0) {
      console.log(`[Job Board] Filtered out ${jobs.length - filteredJobs.length} applied jobs`);
    }

    // --- 5. Apply strict mode filtering if needed ---
    let finalFilteredJobs = filteredJobs;
    if (industryPreferenceLevel === 'strict' && preferredIndustries.length > 0) {
      finalFilteredJobs = filteredJobs.filter((job) => {
        const jobIndustries = Array.isArray(job.industry) ? job.industry : [job.industry].filter(Boolean);
        return jobIndustries.some((ind) => preferredIndustries.includes(ind));
      });
      console.log(`[Job Board] Strict mode: ${finalFilteredJobs.length}/${filteredJobs.length} jobs match preferred industries`);
    }

    // --- 6. Ranking ---
    // Personalize whenever the seeker has any usable signal, not just skills /
    // industry — a freshly completed NSRP profile often has an occupation,
    // education level and work history before discrete "skills" are typed in.
    //
    // P0-03 (markdowns/MATCHMAKING_DEPLOYMENT_CHECKLIST.md): licenses,
    // language, salary preference, location, and employment-type are also
    // supported signals (see the "Credential-bearing fields"/"Location/
    // employment-type fields" comments above) and must not be silently
    // ignored just because skills/industry/occupation/history/education/
    // desired-title are all empty — delegated to the shared helper so the
    // eligibility rule can be unit-tested in isolation
    // (server/utils/personalizationEligibility.js).
    const canPersonalize = canPersonalizeRecommendations({
      hasSkills,
      preferredIndustries,
      preferredOccupations,
      workHistory,
      educationalAttainment,
      desiredJobTitle,
      professionalLicenses,
      eligibilities,
      vocationalTrainings,
      languageProficiency,
      expectedSalaryMin,
      expectedSalaryMax,
      presentAddress,
      preferredWorkLocationLocal,
      preferredJobTypes,
      preferredWorkNature,
    });

    // Starts equal to finalFilteredJobs.length; onlyMeetsRequired narrows it
    // to however many of those actually survive the checklist filter, so
    // pagination (below) counts the set actually being paged through.
    let matchedTotal = finalFilteredJobs.length;
    // The count BEFORE onlyMeetsRequired narrows it — stays equal to
    // matchedTotal when the filter is off. §A.4: "pair onlyMeetsRequired
    // with the count of what it hides" needs both numbers so a filter that
    // empties the board can say how many it hid, not just show zero.
    let unfilteredMatchedTotal = finalFilteredJobs.length;

    if (canPersonalize) {
      // §C.1 — batch-resolve every job's effective weights (per-vacancy
      // override → that job's employer default → admin default → code
      // fallback) in 3 queries total, regardless of how many jobs or
      // employers are in this result set — never one query per job.
      const weightsByJobId = await buildWeightsByJobId(finalFilteredJobs);
      const ranked = rankJobsBySkills(finalFilteredJobs, skills, {
        // Sections mode ranks the whole set; each section is cut into pages afterwards.
        limit: sectionsMode ? Infinity : parsedLimit,
        skip: sectionsMode ? 0 : parsedSkip,
        weightsByJobId,
        preferredIndustries,
        industryPreferenceLevel,
        followedEmployerIds,
        expectedSalaryMin,
        expectedSalaryMax,
        preferredOccupations,
        workHistory,
        educationalAttainment,
        workExperienceBand,
        desiredJobTitle,
        seekerDateOfBirth,
        languageProficiency,
        professionalLicenses,
        eligibilities,
        vocationalTrainings,
        course,
        yearGraduated,
        presentAddress,
        preferredWorkLocationLocal,
        preferredJobTypes,
        preferredWorkNature,
        sortBy: normalizedSortBy,
        onlyMeetsRequired: requireAllMustHaves,
      });
      rankedJobs = ranked.items;
      matchedTotal = ranked.total;
      unfilteredMatchedTotal = ranked.unfilteredTotal;
    } else {
      const isFollowedJob = (job) => {
        const employerId = job.employer?._id || job.employer;
        return Boolean(employerId && followedEmployerIds.has(String(employerId)));
      };

      // Still-minimal seeker signal (no skills/industry/etc. on file) is
      // enough to compute the literal "requirements met" checklist, even
      // though it's not enough to personalize ranking above. Built through
      // the same buildSeekerForMatching() shape every other call site uses
      // (see server/services/matchProfileService.js), so this path can't
      // silently drop a field the others have.
      const minimalSeeker = buildSeekerForMatching(
        { skills, educationalAttainment, workExperience: workExperienceBand, desiredJobTitle, dateOfBirth: seekerDateOfBirth },
        {
          skills, expectedSalaryMin, expectedSalaryMax, preferredOccupations, preferredIndustries,
          workHistory, languageProficiency, professionalLicenses, eligibilities, vocationalTrainings,
          course, yearGraduated, presentAddress, preferredWorkLocationLocal, preferredJobTypes, preferredWorkNature,
        }
      );

      let withChecklist = finalFilteredJobs.map((job) => ({
        ...job,
        relevanceScore: 0,
        isFollowedEmployer: isFollowedJob(job),
        checklistMatch: computeChecklistMatch(job, minimalSeeker),
      }));
      unfilteredMatchedTotal = withChecklist.length;

      if (requireAllMustHaves) {
        withChecklist = withChecklist.filter((job) => {
          const m = job.checklistMatch;
          if (!m || m.disqualified) return false;
          return m.totalMustHaves === 0 || m.metMustHaves === m.totalMustHaves;
        });
        matchedTotal = withChecklist.length;
      }

      if (normalizedSortBy === 'salary') {
        const payOf = (job) => (Number.isFinite(job.salaryMax) ? job.salaryMax : Number.isFinite(job.salaryMin) ? job.salaryMin : -1);
        withChecklist.sort((a, b) => payOf(b) - payOf(a));
      } else {
        // Stable sort: followed-employer jobs float to the top, then the
        // displayed checklist % (highest first) — even a seeker too bare to
        // personalize ranking still has a computed checklistMatch.percent,
        // and the board should never show it out of order with that number.
        // Ties keep their existing (newest-first) order.
        withChecklist.sort((a, b) => {
          const aFollowed = a.isFollowedEmployer;
          const bFollowed = b.isFollowedEmployer;
          if (aFollowed !== bFollowed) return aFollowed ? -1 : 1;
          const aPercent = a.checklistMatch?.percent ?? -1;
          const bPercent = b.checklistMatch?.percent ?? -1;
          return bPercent - aPercent;
        });
      }

      rankedJobs = sectionsMode ? withChecklist : withChecklist.slice(parsedSkip, parsedSkip + parsedLimit);
    }

    // --- 7. Attach application counts and format ---
    const decorateJob = (job) => {
      const jobObj = { ...job };
      if (isVisitor) {
        // Signed-out callers get no employer email or phone and no applicant count.
        jobObj.employer = scrubEmployerForJobPayload(jobObj.employer, null);
      } else {
        jobObj.applicationCount = Number(countMap[String(job._id)] || 0);
      }
      jobObj.remainingSlots = Math.max(0, Number(jobObj.slots || 0) - Number(hiredCountMap[String(job._id)] || 0));
      return jobObj;
    };

    // --- 8. Response ---
    if (sectionsMode) {
      const built = buildSections(rankedJobs, {
        preferredIndustries,
        sortBy: normalizedSortBy,
        limit: parsedLimit,
        pages: { preferred: prefPage, close: closePage, other: page },
      });
      const sectionPayload = {};
      for (const key of SECTION_KEYS) {
        sectionPayload[key] = { ...built[key], items: built[key].items.map(decorateJob) };
      }
      return res.json({
        sections: sectionPayload,
        total: matchedTotal,
        unfilteredTotal: unfilteredMatchedTotal,
        limit: parsedLimit,
        hasSkills,
        preferredIndustries,
        industryPreferenceLevel,
      });
    }

    const jobsWithCounts = rankedJobs.map(decorateJob);

    res.json({
      jobs: jobsWithCounts,
      total: matchedTotal,
      // Count before the onlyMeetsRequired filter narrowed it — equal to
      // `total` when the filter is off. Lets the UI say "N hidden by this
      // filter" instead of leaving an emptied board unexplained.
      unfilteredTotal: unfilteredMatchedTotal,
      limit: parsedLimit,
      skip: parsedSkip,
      pagination: {
        total: matchedTotal,
        page: parsedPage,
        pages: Math.max(1, Math.ceil(matchedTotal / parsedLimit)),
        limit: parsedLimit,
      },
      hasSkills,
      preferredIndustries, // Send back to frontend so it can update user context
      industryPreferenceLevel,
    });
  } catch (error) {
    console.error('[Job Board] ERROR:', error);
    res.status(500).json({ message: 'Server error during job search' });
  }
};

// ---------------------------------------------------------------------------
// GET /recommendations/jobs/suggest?q=  — live search suggestions.
// Minimum 2 characters after trimming, regex-escaped, at most 8 suggestions,
// listed jobs only (same board rules and employer gate as the feed), deduplicated.
// ---------------------------------------------------------------------------
const SUGGEST_MIN_CHARS = 2;
const SUGGEST_MAX = 8;
const SUGGEST_MAX_QUERY = 60;

exports.SUGGEST_MIN_CHARS = SUGGEST_MIN_CHARS;
exports.SUGGEST_MAX = SUGGEST_MAX;

exports.suggestJobs = async (req, res) => {
  try {
    const raw = Array.isArray(req.query.q) ? req.query.q[0] : req.query.q;
    const q = String(raw ?? '').trim().slice(0, SUGGEST_MAX_QUERY);
    if (q.length < SUGGEST_MIN_CHARS) return res.json({ suggestions: [] });

    const rx = new RegExp(escapeRegex(q), 'i');
    const now = new Date();
    const base = {
      isActive: true,
      status: { $ne: 'closed' },
      archived: { $ne: true },
      $or: [{ applicationDeadline: null }, { applicationDeadline: { $gt: now } }],
    };
    const listed = await withListedEmployers(base);

    const companyIds = await User.find({ role: 'employer', companyName: { $regex: rx } }).distinct('_id');
    const jobs = await JobVacancy.find({
      $and: [
        listed,
        {
          $or: [
            { title: { $regex: rx } },
            { 'qualifications.value': { $regex: rx } },
            ...(companyIds.length ? [{ employer: { $in: companyIds } }] : []),
          ],
        },
      ],
    })
      .select('title qualifications employer')
      .populate('employer', 'companyName')
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();

    const out = [];
    const seen = new Set();
    const push = (type, text) => {
      const value = String(text || '').trim();
      if (!value || !rx.test(value)) return;
      const key = `${type}:${value.toLowerCase()}`;
      if (seen.has(key) || out.length >= SUGGEST_MAX) return;
      seen.add(key);
      out.push({ type, text: value });
    };
    for (const job of jobs) {
      push('title', job.title);
      push('company', job.employer?.companyName);
      for (const qual of job.qualifications || []) push('skill', qual?.value);
      if (out.length >= SUGGEST_MAX) break;
    }
    res.json({ suggestions: out });
  } catch (error) {
    logger.error('Job suggestions error:', error.message);
    res.status(500).json({ message: 'Failed to load suggestions' });
  }
};

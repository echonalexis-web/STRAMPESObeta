// Browse Jobs sections. Every ranked job (after all filters) goes to exactly ONE section, and the
// section is decided BEFORE pagination, so a page can never mix up or skip jobs:
//   1. preferred  matches one of the seeker's preferred industries (the "Preferred" badge)
//   2. close      exactly one must-have unmet (and at least one met)
//   3. other      everything else
// A job that is both preferred and close lands in "preferred" only.
//
// Pure functions, no I/O. The two predicates repeat the rules the board always used on the
// client (utils/industries.js jobMatchesAnyIndustry, and the closeMatchJobs filter in
// pages/JobBoard.jsx); do not change them here without changing the badge.

const SECTION_KEYS = ["preferred", "close", "other"];

const isPreferredJob = (job, preferredIndustries) => {
  if (!Array.isArray(preferredIndustries) || preferredIndustries.length === 0) return false;
  const jobIndustries = Array.isArray(job?.industry) ? job.industry : [job?.industry].filter(Boolean);
  return jobIndustries.some((industry) => preferredIndustries.includes(industry));
};

const isCloseMatchJob = (job) => {
  const m = job?.checklistMatch;
  // metMustHaves > 0 keeps "close" meaning "almost there": a job whose only must-have is unmet
  // (0% match) must not be labelled close.
  return Boolean(m && m.totalMustHaves > 0 && m.metMustHaves > 0 && m.totalMustHaves - m.metMustHaves === 1);
};

const sectionOf = (job, preferredIndustries) => {
  if (isPreferredJob(job, preferredIndustries)) return "preferred";
  if (isCloseMatchJob(job)) return "close";
  return "other";
};

const timeOf = (job) => {
  const t = new Date(job?.createdAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
};
const payOf = (job) => {
  if (Number.isFinite(job?.salaryMax)) return job.salaryMax;
  if (Number.isFinite(job?.salaryMin)) return job.salaryMin;
  return -1;
};
const idOf = (job) => String(job?._id ?? "");

// Total order: primary key, then newest first, then job id. Never returns 0 for two different jobs,
// so the same input always gives the same page contents.
const comparatorFor = (sortBy) => {
  const primary =
    sortBy === "newest" ? () => 0
    : sortBy === "salary" ? (a, b) => payOf(b) - payOf(a)
    : (a, b) => (b.checklistMatch?.percent ?? -1) - (a.checklistMatch?.percent ?? -1);
  return (a, b) => {
    const byPrimary = primary(a, b);
    if (byPrimary !== 0) return byPrimary;
    const byDate = timeOf(b) - timeOf(a);
    if (byDate !== 0) return byDate;
    const ia = idOf(a);
    const ib = idOf(b);
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  };
};

const toPage = (value) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 1 ? n : 1;
};

// jobs: ranked jobs with `checklistMatch`. pages: { preferred, close, other } 1-based.
// Returns { preferred, close, other } each { items, total, page, totalPages }; a page past the end
// is clamped to the last page. Each item gets `boardSection`.
const buildSections = (jobs, { preferredIndustries = [], sortBy = "match", limit = 9, pages = {} } = {}) => {
  const size = Math.max(1, Math.floor(Number(limit)) || 9);
  const buckets = { preferred: [], close: [], other: [] };
  for (const job of Array.isArray(jobs) ? jobs : []) {
    const key = sectionOf(job, preferredIndustries);
    buckets[key].push({ ...job, boardSection: key });
  }
  const compare = comparatorFor(sortBy);
  const out = {};
  for (const key of SECTION_KEYS) {
    const sorted = buckets[key].sort(compare);
    const totalPages = Math.max(1, Math.ceil(sorted.length / size));
    const page = Math.min(toPage(pages[key]), totalPages);
    out[key] = { items: sorted.slice((page - 1) * size, page * size), total: sorted.length, page, totalPages };
  }
  return out;
};

module.exports = { SECTION_KEYS, isPreferredJob, isCloseMatchJob, sectionOf, comparatorFor, buildSections };

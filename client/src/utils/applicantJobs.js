// Applicants tab, job list view: search + sort over the employer's jobs.
// `funnelFor(jobId)` returns { total, new, shortlisted, hired, rejected }.

export const APPLICANT_JOB_SORTS = ["attention", "newest", "oldest", "applicants"];

const created = (job) => new Date(job?.createdAt || 0).getTime() || 0;

export function filterApplicantJobs(jobs, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return jobs;
  return jobs.filter(
    (job) =>
      String(job.title || "").toLowerCase().includes(q) ||
      String(job.location || "").toLowerCase().includes(q)
  );
}

// Default "attention": jobs with unreviewed applicants first (most first), then newest posted.
export function sortApplicantJobs(jobs, funnelFor, sort = "attention") {
  const list = [...jobs];
  list.sort((a, b) => {
    if (sort === "oldest") return created(a) - created(b);
    if (sort === "newest") return created(b) - created(a);
    if (sort === "applicants") {
      return funnelFor(b._id).total - funnelFor(a._id).total || created(b) - created(a);
    }
    return funnelFor(b._id).new - funnelFor(a._id).new || created(b) - created(a);
  });
  return list;
}

// The jobId in /employer/applicants/job/:jobId, read from the route's splat. null on the list view.
export function jobIdFromSplat(splat) {
  const match = /^job\/([^/]+)\/?$/.exec(String(splat || ""));
  return match ? decodeURIComponent(match[1]) : null;
}

export const applicantsListPath = () => "/employer/applicants";
export const applicantsJobPath = (jobId) => `/employer/applicants/job/${encodeURIComponent(jobId)}`;

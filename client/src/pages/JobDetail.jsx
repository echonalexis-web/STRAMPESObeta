import { useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { loginStateFor } from "../utils/returnTo";
import { AuthContext } from "../context/AuthContext";
import { adminAPI, jobAPI, displayFileName } from "../services/api";
import { useToast, useConfirm } from "../components/feedback/context";
import "../styles/report.css";
import AppModal from "../components/AppModal";
import EmployerAvatar from "../components/EmployerAvatar";
import ProfileLink from "../components/ProfileLink";
import ReportButton from "../components/ReportButton";
import JobFavoriteButton from "../components/JobFavoriteButton";
import QualificationsDisplay from "../components/QualificationsDisplay";
import SecureFileLink from "../components/SecureFileLink";
import ApplyModal from "../components/ApplyModal";
import AgeApplyNotice from "../components/AgeApplyNotice";
import { ALREADY_HIRED_MESSAGE, hasHiredApplication } from "../constants/applicationTransitions";
import { isJobVacancyEligibleAge } from "../utils/age";
import VacancyCard from "../components/VacancyCard";
import MatchBreakdownPanel from "../components/MatchBreakdownPanel";
import { useFollow } from "../hooks/useFollow";
import useParallaxLayer from "../hooks/useParallaxLayer";
import { FaPlus, FaCheck, FaTimes, FaExclamationTriangle } from "react-icons/fa";
import { ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { MATCH_TIER_CLASS } from "../utils/qualifications";
import { vacancyStatusLabel } from "../utils/vacancyStatus";
import "../styles/qualifications-editor.css";
import "../styles/job-detail.css";

// Hero ring outlines on a parallax layer — signed-in view only, so the guest
// (PublicNavbar) hero stays static exactly as before. Its own component so
// the layer registers when the hero mounts (after loading), not on the
// page's first render.
function ParallaxHeroRings() {
  const ringsRef = useParallaxLayer(0.12);
  return <span ref={ringsRef} className="jd-hero-rings mx-parallax" aria-hidden="true" />;
}

const RequirementRow = ({ met, label }) => (
  <div className={`job-req-row ${met ? "is-met" : "is-missing"}`}>
    <span className="job-req-row-icon">{met ? <FaCheck /> : <FaTimes />}</span>
    <span className="job-req-row-label">{label}</span>
    <span className="job-req-row-status">{met ? "You have this" : "Missing"}</span>
  </div>
);

// Long free text (job / employer description) collapses to a few lines on
// narrow screens with a "Show more" toggle. The clamp itself is CSS-only
// (job-detail.css, <768px); this only measures whether the text actually
// overflows so short text never gets a pointless button.
function ExpandableText({ text, className = "", id }) {
  const ref = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const measure = () => {
      if (el.classList.contains("is-expanded")) return;
      setClamped(el.scrollHeight - el.clientHeight > 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <p
        ref={ref}
        id={id}
        className={`jd-clamp ${expanded ? "is-expanded" : ""} ${className}`.trim()}
      >
        {text}
      </p>
      {clamped && (
        <button
          type="button"
          className="jd-more-btn"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}

const STATUS_META = {
  pending:     { label: "Pending review", tone: "pending" },
  applied:     { label: "Pending review", tone: "pending" },
  reviewed:    { label: "Reviewed",       tone: "pending" },
  shortlisted: { label: "Shortlisted",    tone: "shortlisted" },
  interview_scheduled: { label: "Interview scheduled", tone: "shortlisted" },
  interviewed: { label: "Interviewed",    tone: "shortlisted" },
  accepted:    { label: "Accepted",       tone: "accepted" },
  hired:       { label: "Hired",          tone: "accepted" },
  rejected:    { label: "Not selected",   tone: "rejected" },
};

const statusMeta = (status) =>
  STATUS_META[String(status || "").toLowerCase()] || { label: status || "Pending review", tone: "pending" };

export default function JobDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const confirm = useConfirm();
  const { t } = useTranslation();
  const { user } = useContext(AuthContext);

  const [job, setJob] = useState(null);
  const [myApplication, setMyApplication] = useState(null);
  const [alreadyHired, setAlreadyHired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unavailableTitle, setUnavailableTitle] = useState("");
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [recommendedJobs, setRecommendedJobs] = useState([]);
  const [recLoading, setRecLoading] = useState(false);
  const [recHasSkills, setRecHasSkills] = useState(true);
  const [recApplications, setRecApplications] = useState([]);
  const [recApplyJobId, setRecApplyJobId] = useState(null);

  // A visitor who logs in from here comes back to this job afterwards.
  const location = useLocation();
  const goToLogin = () => navigate("/login", { state: loginStateFor(location) });
  const isAdminUser = user?.role === "admin";
  const isJobseeker = user?.role === "jobseeker";
  const editMode = searchParams.get("mode") === "edit";
  const userId = user?._id || user?.id;

  const employerId = job?.employer?._id || job?.employer?.id || null;
  const { isFollowing, loading: followLoading, toggleFollow } = useFollow(employerId);
  const canFollowEmployer =
    Boolean(user && employerId) && String(employerId) !== String(userId) && !isAdminUser;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      setUnavailableTitle("");
      try {
        const jobReq = jobAPI.getJobById(id);
        const appsReq = isJobseeker ? jobAPI.getMyApplications() : Promise.resolve(null);
        const [jobRes, appsRes] = await Promise.all([jobReq, appsReq]);
        if (cancelled) return;
        setJob(jobRes.data);
        if (appsRes && Array.isArray(appsRes.data)) {
          setMyApplication(
            appsRes.data.find((a) => String(a.vacancy?._id) === String(id)) || null
          );
          setAlreadyHired(hasHiredApplication(appsRes.data));
        } else {
          setMyApplication(null);
          setAlreadyHired(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.message || "Failed to load job details");
          setUnavailableTitle(err.response?.data?.title || "");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [id, isJobseeker, userId]);

  // Reopens Apply after a round trip to the Resume & Cover Letter Studio to
  // tailor a cover letter for this job (see ApplyModal's "Tailor a cover
  // letter for this job" link and ResumeStudio's handleSaveToLibrary, which
  // sends the jobseeker back here with ?apply=1). The param is stripped
  // right away so refreshing or navigating back here later doesn't reopen it.
  useEffect(() => {
    if (loading || !job || searchParams.get("apply") !== "1") return;
    setApplyModalOpen(true);
    navigate(`/jobs/${id}`, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, job, searchParams]);

  // When the job turns out to be unavailable, back the replacement page with
  // a short list of matching openings so the dead end still leads somewhere.
  useEffect(() => {
    if (loading || job || !error) return;
    let cancelled = false;
    const loadRecommendations = async () => {
      setRecLoading(true);
      try {
        const recReq = jobAPI.searchJobsWithSemantic({ limit: 4 });
        const appsReq = isJobseeker ? jobAPI.getMyApplications() : Promise.resolve(null);
        const [recRes, appsRes] = await Promise.all([recReq, appsReq]);
        if (cancelled) return;
        setRecommendedJobs(Array.isArray(recRes.data?.jobs) ? recRes.data.jobs : []);
        setRecHasSkills(recRes.data?.hasSkills !== undefined ? recRes.data.hasSkills : true);
        setRecApplications(appsRes && Array.isArray(appsRes.data) ? appsRes.data : []);
      } catch {
        if (!cancelled) {
          setRecommendedJobs([]);
          setRecApplications([]);
        }
      } finally {
        if (!cancelled) setRecLoading(false);
      }
    };
    loadRecommendations();
    return () => { cancelled = true; };
  }, [loading, error, job, isJobseeker]);

  const formatDate = (value) => {
    if (!value) return "Not specified";
    return new Date(value).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const handleApplyClick = () => {
    if (!user) {
      setShowAuthPrompt(true);
      return;
    }
    setApplyModalOpen(true);
  };

  const handleApplySuccess = () => {
    if (editMode && myApplication) {
      toast.success("Application updated.");
      navigate(`/jobs/${id}`, { replace: true });
      return;
    }
    toast.success("Application submitted!");
    navigate("/applications");
  };

  const handleWithdraw = async () => {
    if (!myApplication) return;
    const ok = await confirm({
      title: "Withdraw this application?",
      message: "Your application for this job will be removed. You can apply again while the vacancy is open.",
      confirmLabel: "Withdraw",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await jobAPI.deleteApplication(myApplication._id);
      toast.success("Application withdrawn.");
      navigate("/applications");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to withdraw application.");
    }
  };

  const handleAuthLogin = () => {
    setShowAuthPrompt(false);
    goToLogin();
  };

  const handleAuthRegister = () => {
    setShowAuthPrompt(false);
    navigate("/register");
  };

  const handleAdminToggleJobStatus = async () => {
    const nextStatus = job?.status === "closed" ? "active" : "closed";
    try {
      await adminAPI.updateJobStatus(id, nextStatus);
      const { data } = await jobAPI.getJobById(id);
      setJob(data);
      toast.success(nextStatus === "closed" ? "Job posting closed." : "Job posting reopened.");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update job status.");
    }
  };

  const employerName = job?.employer?.companyName || job?.employer?.name || "Employer";
  const employerDescription = job?.employer?.companyDescription || "No employer description provided.";

  if (loading) {
    return (
      <div className="job-detail-page">
        <div className="jd-skel" role="status" aria-live="polite">
          <span className="ds-sr-only">Loading job details...</span>
          <div className="jd-skel__hero ds-skeleton" aria-hidden="true" />
          <div className="jd-skel__card ds-skeleton" aria-hidden="true" />
          <div className="jd-skel__card jd-skel__card--tall ds-skeleton" aria-hidden="true" />
        </div>
      </div>
    );
  }

  if (error && !job) {
    const isRecJobApplied = (jobId) =>
      recApplications.some((app) => String(app.vacancy?._id) === String(jobId));

    return (
      <div className="job-detail-page">
        <div className="job-unavailable-wrap">
          <nav className="job-unavailable-crumbs" aria-label="Breadcrumb">
            <button type="button" className="job-unavailable-crumb-link" onClick={() => navigate("/jobs")}>
              Browse Jobs
            </button>
            {unavailableTitle ? (
              <>
                <span className="job-unavailable-crumb-sep" aria-hidden="true">›</span>
                <span className="job-unavailable-crumb-current">{unavailableTitle}</span>
              </>
            ) : null}
          </nav>

          <div className="job-unavailable-banner">
            <span className="job-unavailable-banner-icon" aria-hidden="true">
              <FaExclamationTriangle />
            </span>
            <div className="job-unavailable-banner-body">
              <div className="job-unavailable-banner-head">
                <h2>This Job Posting is No Longer Available</h2>
                <span className="job-unavailable-badge">Closed</span>
              </div>
              <p>{error}</p>
            </div>
            <button type="button" className="job-unavailable-back-btn" onClick={() => navigate("/jobs")}>
              ← Back to Jobs
            </button>
          </div>

          <section className="job-unavailable-recs">
            <div className="job-unavailable-recs-head">
              <div>
                <h3>Recommended Openings For You</h3>
                <p>Based on your saved profile preferences in STRAM PESO</p>
              </div>
              <button type="button" className="job-unavailable-recs-viewall" onClick={() => navigate("/jobs")}>
                View all matching →
              </button>
            </div>

            {recLoading ? (
              <p className="job-unavailable-recs-status">Loading recommendations…</p>
            ) : recommendedJobs.length === 0 ? (
              <p className="job-unavailable-recs-status">No matching openings right now. Check back soon.</p>
            ) : (
              <div className="job-unavailable-recs-grid">
                {recommendedJobs.map((recJob) => (
                  <VacancyCard
                    key={recJob._id}
                    job={recJob}
                    applied={isRecJobApplied(recJob._id)}
                    followed={Boolean(recJob.isFollowedEmployer)}
                    matchAvailable={recHasSkills}
                    onOpen={() => navigate(`/jobs/${recJob._id}`)}
                    onApply={() => setRecApplyJobId(recJob._id)}
                    canApply={isJobVacancyEligibleAge(user?.dateOfBirth)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <ApplyModal
          isOpen={Boolean(recApplyJobId)}
          onClose={() => setRecApplyJobId(null)}
          jobId={recApplyJobId}
          job={recommendedJobs.find((recJob) => recJob._id === recApplyJobId) || null}
          onSuccess={() => {
            toast.success("Application submitted!");
            setRecApplyJobId(null);
            navigate("/applications");
          }}
        />
      </div>
    );
  }

  if (!job) return <div className="report-container"><p>Job not found.</p></div>;

  const openings = Number(job.slots || 1);
  // A withdrawn application no longer counts as "applied" — the apply form
  // reappears so the jobseeker can resubmit, which reactivates the same
  // (withdrawn) row server-side instead of creating a duplicate.
  const hasApplied = Boolean(myApplication) && myApplication.status !== "withdrawn";
  const showEditForm = isJobseeker && editMode && hasApplied;
  // 15-17 may view jobs but not apply: the Apply controls are replaced by a
  // notice that links to SPES. The server blocks the apply call regardless.
  const ageBlocked = isJobseeker && !hasApplied && !isJobVacancyEligibleAge(user?.dateOfBirth);
  // Hired on any job: no applying to this one (the server refuses it too).
  const hiredBlocked = isJobseeker && !hasApplied && alreadyHired;
  const showApplyForm = isJobseeker && !ageBlocked && !hiredBlocked && !hasApplied && !editMode;
  const showStatusCard = isJobseeker && hasApplied && !editMode;
  const status = hasApplied ? statusMeta(myApplication.status) : null;

  // "Your match" — only present for a jobseeker viewer, and only when the
  // job states something scoreable (see server: jobController.getJobById /
  // semanticService.computeChecklistMatch).
  const checklist = job.checklistMatch || null;
  const requiredReqItems = checklist?.items?.filter((item) => !item.optional) || [];
  const preferredReqItems = checklist?.items?.filter((item) => item.optional) || [];
  const matchTierClass = checklist ? MATCH_TIER_CLASS[checklist.tier] || "low" : "na";
  // Sticky bottom apply bar (mobile only, see job-detail.css): same handler
  // and labels as the in-card button; guests get the existing login prompt.
  const showApplyBar = showApplyForm || showEditForm || (!user && !isAdminUser);

  return (
    <div className={`job-detail-page ${showApplyBar ? "has-apply-bar" : ""}`.trim()}>
      <section className="job-hero">
        {user ? <ParallaxHeroRings /> : <span className="jd-hero-rings" aria-hidden="true" />}
        <div className="job-hero-inner">
          <button type="button" className="job-hero-back" onClick={() => navigate("/jobs")}>
            ← Browse jobs
          </button>
          <h1>{job.title}</h1>
          <div className="job-hero-employer">
            {/* Hover card on pointer devices; the link opens the company page. */}
            <ProfileLink userId={employerId} role="employer" className="job-hero-company">
              <EmployerAvatar employer={job.employer} name={employerName} className="job-hero-logo" />
              <span className="job-hero-company-name">{employerName}</span>
            </ProfileLink>
            {!user && (
              <button type="button" className="job-hero-follow" onClick={() => setShowAuthPrompt(true)}>
                <FaPlus /> {t("publicJobs.loginToFollow")}
              </button>
            )}
            {canFollowEmployer && (
              <button
                type="button"
                className={`job-hero-follow ${isFollowing ? "is-following" : ""}`}
                onClick={toggleFollow}
                disabled={followLoading}
                aria-pressed={isFollowing}
              >
                {isFollowing ? <><FaCheck /> Following</> : <><FaPlus /> Follow</>}
              </button>
            )}
          </div>
          <div className="job-hero-meta">
            <span className="job-chip">{job.location}</span>
            {/* `job-chip--fact` chips repeat in the fact strip below; the
                signed-in view hides them there (job-detail.css). */}
            <span className="job-chip job-chip--fact">{job.jobType || "Full-time"}</span>
            <span className="job-chip job-chip--fact">{job.salary ? `₱${job.salary}` : "Salary negotiable"}</span>
            <span className="job-chip job-chip--fact">{openings} opening{openings === 1 ? "" : "s"}</span>
          </div>
          {/* Fact strip — same existing fields as the chips above. Shown only
              in the signed-in layout (hidden for guests in job-detail.css). */}
          <dl className="jd-facts">
            <div className="jd-facts__item">
              <dt>{t("jobDetail.facts.type")}</dt>
              <dd>{job.jobType || t("jobDetail.fullTime")}</dd>
            </div>
            <div className="jd-facts__item">
              <dt>{t("jobDetail.facts.salary")}</dt>
              <dd>{job.salary ? `₱${job.salary}` : t("jobDetail.salaryNegotiable")}</dd>
            </div>
            <div className="jd-facts__item">
              <dt>{t("jobDetail.facts.vacancies")}</dt>
              <dd>{openings}</dd>
            </div>
            <div className="jd-facts__item">
              <dt>{t("jobDetail.facts.deadline")}</dt>
              <dd>{formatDate(job.applicationDeadline)}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="job-detail-layout">
        <main className="job-main-column">
          {showStatusCard && (
            <div className={`job-applied-ribbon tone-${status.tone}`}>
              <span className="dot" aria-hidden="true"></span>
              You applied on {formatDate(myApplication.appliedAt)} · {status.label}
            </div>
          )}

          <section className="job-section">
            <h3>{t("jobDetail.aboutJob")}</h3>
            <ExpandableText
              id="job-description-text"
              className="job-description-text"
              text={job.description || "No description provided."}
            />
          </section>

          <section className="job-section">
            <h3>{t("jobDetail.requirements")}</h3>
            {checklist ? (
              <div className="job-req-card">
                {(checklist.basicEligibility?.education ||
                  checklist.basicEligibility?.experience ||
                  checklist.basicEligibility?.languages?.length > 0) && (
                  <div className="job-req-group">
                    <div className="job-req-group-label">Basic eligibility</div>
                    {checklist.basicEligibility.education && (
                      <RequirementRow
                        met={checklist.basicEligibility.education.met}
                        label={`Education: ${checklist.basicEligibility.education.label}`}
                      />
                    )}
                    {checklist.basicEligibility.experience && (
                      <RequirementRow
                        met={checklist.basicEligibility.experience.met}
                        label={`Experience: ${checklist.basicEligibility.experience.label}`}
                      />
                    )}
                    {checklist.basicEligibility.languages?.map((lang) => (
                      <RequirementRow key={lang.language} met={lang.met} label={`${lang.language} proficiency`} />
                    ))}
                  </div>
                )}

                {requiredReqItems.length > 0 && (
                  <div className="job-req-group">
                    <div className="job-req-group-label">Required</div>
                    {requiredReqItems.map((item) => (
                      <RequirementRow key={`${item.type}-${item.value}`} met={item.met} label={item.value} />
                    ))}
                  </div>
                )}

                {preferredReqItems.length > 0 && (
                  <div className="job-req-group">
                    <div className="job-req-group-label">Preferred</div>
                    {preferredReqItems.map((item) => (
                      <RequirementRow key={`${item.type}-${item.value}`} met={item.met} label={item.value} />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <QualificationsDisplay qualifications={job.qualifications || []} />
            )}
          </section>

          {job.matchBreakdown && (
            <section className="job-section">
              {/* Open by default for signed-in viewers; `open` is false for
                  guests, which renders the same collapsed markup as before. */}
              <details className="job-why-match" open={Boolean(user)}>
                <summary>{t("jobDetail.whyMatch")}</summary>
                <MatchBreakdownPanel
                  breakdown={job.matchBreakdown}
                  disqualified={job.disqualified}
                  audience="applicant"
                />
              </details>
            </section>
          )}
        </main>

        <aside className="job-apply-column">
          {isAdminUser ? (
            <div className="apply-card admin-actions-card">
              <h3>Admin Actions</h3>
              <p className="apply-card-note">Admin accounts can review and manage this job posting but cannot apply.</p>
              <div className="admin-job-actions">
                <button type="button" className="btn-admin-action" onClick={handleAdminToggleJobStatus}>
                  {job?.status === "closed" ? "Reopen Job" : "Close Job"}
                </button>
              </div>
            </div>
          ) : !user ? (
            <div className="apply-card">
              <h3>Apply for this position</h3>
              <p className="apply-card-note">Log in or create an account to apply for this job.</p>
              <div className="admin-job-actions">
                <button type="button" className="btn-admin-action" onClick={goToLogin}>{t("publicJobs.loginToApply")}</button>
                <button type="button" className="btn-admin-action" style={{ background: "#fff", color: "#1a5c2a" }} onClick={() => navigate("/register")}>Register</button>
              </div>
            </div>
          ) : showStatusCard ? (
            <div className="apply-card">
              <h3>Your application</h3>
              <span className={`status-pill tone-${status.tone}`}>{status.label}</span>
              <dl className="app-rail-dl">
                <dt>Applied</dt>
                <dd>{formatDate(myApplication.appliedAt)}</dd>
                {myApplication.statusUpdatedAt && (
                  <>
                    <dt>Last update</dt>
                    <dd>{formatDate(myApplication.statusUpdatedAt)}</dd>
                  </>
                )}
                <dt>Résumé</dt>
                <dd>
                  {myApplication.resume ? (
                    <SecureFileLink value={myApplication.resume} className="resume-link">
                      {displayFileName(myApplication.resume) || "View résumé"}
                    </SecureFileLink>
                  ) : "Not provided"}
                </dd>
                <dt>Cover letter</dt>
                <dd>
                  {myApplication.coverLetter ? (
                    <p className="app-cover-letter-text">{myApplication.coverLetter}</p>
                  ) : myApplication.coverLetterFile ? (
                    <SecureFileLink value={myApplication.coverLetterFile} className="resume-link">
                      {displayFileName(myApplication.coverLetterFile) || "View cover letter"}
                    </SecureFileLink>
                  ) : "None"}
                </dd>
              </dl>
              {myApplication.status === "rejected" && myApplication.rejectionReason && (
                <p className="app-employer-note">
                  <strong>Reason for rejection:</strong>{" "}
                  {myApplication.rejectionReason === "Other" ? myApplication.rejectionReasonOther : myApplication.rejectionReason}
                </p>
              )}
              {myApplication.employerNote && (
                <p className="app-employer-note"><strong>Note from employer:</strong> {myApplication.employerNote}</p>
              )}
              <div className="app-rail-actions">
                <button type="button" className="btn-rail" onClick={() => navigate(`/jobs/${id}/apply?mode=edit`)}>
                  Edit application
                </button>
                <button type="button" className="btn-rail btn-rail-danger" onClick={handleWithdraw}>
                  Withdraw
                </button>
              </div>
            </div>
          ) : hiredBlocked ? (
            <div className="apply-card">
              <p role="status">{ALREADY_HIRED_MESSAGE}</p>
            </div>
          ) : ageBlocked ? (
            <div className="apply-card">
              <AgeApplyNotice />
            </div>
          ) : (showApplyForm || showEditForm) ? (
            <div className="apply-card">
              <h3>{showEditForm ? "Update your application" : "Apply for this position"}</h3>

              {showApplyForm && checklist && (
                <div className={`job-match-panel tier-${matchTierClass}`}>
                  <div className="job-match-head">
                    <span className="job-match-tier">{checklist.tier} match</span>
                    <span className="job-match-percent">{checklist.percent}%</span>
                  </div>
                  <div className="job-match-bar">
                    <div className={`job-match-bar-fill tier-${matchTierClass}`} style={{ width: `${checklist.percent}%` }} />
                  </div>
                  {checklist.totalMustHaves > 0 && (
                    <p className="job-match-musthaves">
                      You meet {checklist.metMustHaves} of {checklist.totalMustHaves} must-haves
                    </p>
                  )}
                </div>
              )}

              {showEditForm && (
                <p className="apply-card-note">Attach a new file only for what you want to change.</p>
              )}
              <div className="form-group">
                <div className="job-apply-actions-row">
                  <button type="button" className="btn-apply" onClick={handleApplyClick}>
                    {showEditForm ? "Edit application" : "Apply now"}
                  </button>
                  {showApplyForm && (
                    <span className="job-save-job-wrap" title="Save this job">
                      <JobFavoriteButton jobId={job._id} hideCount variant="ribbon" />
                      <span className="job-save-job-label">Save job</span>
                    </span>
                  )}
                </div>
                {showEditForm && (
                  <button
                    type="button"
                    className="btn-rail"
                    style={{ marginTop: "0.6rem" }}
                    onClick={() => navigate(`/jobs/${id}`)}
                  >
                    Cancel
                  </button>
                )}
              </div>
              {error && <p className="feedback-error">{error}</p>}
            </div>
          ) : null}

          <section className="job-section job-details-section">
            <h3>{t("jobDetail.jobDetails")}</h3>
            <div className="job-details-grid">
              <div className="job-detail-item">
                <span className="job-detail-label">Date Posted</span>
                <strong>{formatDate(job.createdAt)}</strong>
              </div>
              <div className="job-detail-item">
                <span className="job-detail-label">Application Deadline</span>
                <strong>{formatDate(job.applicationDeadline)}</strong>
              </div>
              <div className="job-detail-item">
                <span className="job-detail-label">Total Slots</span>
                <strong>{openings}</strong>
              </div>
              <div className="job-detail-item">
                <span className="job-detail-label">Remaining Slots</span>
                <strong>{Number(job.remainingSlots ?? openings)}</strong>
              </div>
              <div className="job-detail-item">
                <span className="job-detail-label">Vacancy Status</span>
                <strong>{vacancyStatusLabel(job)}</strong>
              </div>
              {user && job.approvedCount !== undefined ? (
                <div className="job-detail-item">
                  <span className="job-detail-label">Approved Applicants</span>
                  <strong>{Number(job.approvedCount || 0)}</strong>
                </div>
              ) : null}
              {user ? (
                <div className="job-detail-item">
                  <span className="job-detail-label">Applications</span>
                  <strong>{Number(job.applicationCount || 0)}</strong>
                </div>
              ) : null}
            </div>
          </section>

          <section className="employer-card">
            <h3>{t("jobDetail.employerInfo")}</h3>
            {job.employer?.verificationStatus === "verified" && (
              <p className="jd-verified">
                <ShieldCheck size={18} aria-hidden="true" />
                <span>{t("jobDetail.verifiedNotice")}</span>
              </p>
            )}
            <dl className="employer-dl">
              <dt>Company</dt>
              <dd>
                {isAdminUser && job.employer?._id ? (
                  <button type="button" className="job-link-button" onClick={() => navigate(`/admin/users/${job.employer._id}`)}>
                    {employerName}
                  </button>
                ) : employerName}
              </dd>
              <dt>Employer name</dt>
              <dd>
                {isAdminUser && job.employer?._id ? (
                  <button type="button" className="job-link-button" onClick={() => navigate(`/admin/users/${job.employer._id}`)}>
                    {job.employer?.name || "Not provided"}
                  </button>
                ) : (job.employer?.name || "Not provided")}
              </dd>
              <dt>Verification</dt>
              <dd>{job.employer?.verificationStatus || "Not provided"}</dd>
              <dt>Description</dt>
              <dd>
                <ExpandableText id="employer-description-text" text={employerDescription} />
              </dd>
            </dl>
            {user && !isAdminUser && job._id ? (
              <div className="employer-card-report">
                <ReportButton
                  targetType="job"
                  targetId={job._id}
                  targetOwnerId={job.employer?._id}
                  label="Report this job"
                  variant="link"
                />
              </div>
            ) : null}
          </section>
        </aside>
      </div>

      {showApplyBar && (
        <div className="jd-apply-bar" role="region" aria-label="Apply for this job">
          <div className="jd-apply-bar__info">
            <strong>{job.title}</strong>
            <span>{employerName}</span>
          </div>
          <span className="jd-apply-bar__save" title="Save this job">
            <JobFavoriteButton jobId={job._id} hideCount variant="ribbon" />
          </span>
          <button type="button" className="jd-apply-bar__btn" onClick={handleApplyClick}>
            {showEditForm ? "Edit application" : "Apply now"}
          </button>
        </div>
      )}

      <ApplyModal
        isOpen={applyModalOpen}
        onClose={() => setApplyModalOpen(false)}
        jobId={id}
        job={job}
        editMode={showEditForm}
        existingApplication={myApplication}
        onSuccess={handleApplySuccess}
      />

      <AppModal
        isOpen={showAuthPrompt}
        onClose={() => setShowAuthPrompt(false)}
        title="Login required"
      >
        <p className="job-auth-modal-copy">Please log in or register to apply for this job.</p>
        <div className="job-auth-modal-actions">
          <button type="button" className="green-btn" onClick={handleAuthLogin}>Login</button>
          <button type="button" className="outline-btn" onClick={handleAuthRegister}>Register</button>
        </div>
      </AppModal>
    </div>
  );
}

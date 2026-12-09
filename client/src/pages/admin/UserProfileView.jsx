import { formatPhoneDisplay, phoneHref } from "../../utils/phoneIntl";
import { useContext, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext";
import AccountInsights from "../../components/AccountInsights";
import { useTranslation } from "react-i18next";
import {
  FaArrowLeft,
  FaBriefcase,
  FaBuilding,
  FaCalendarAlt,
  FaEnvelope,
  FaFileAlt,
  FaIdBadge,
  FaMapMarkerAlt,
  FaUser,
} from "react-icons/fa";
import { adminAPI } from "../../services/api";
import SecureFileLink from "../../components/SecureFileLink";
import { IdOcrSummary } from "../../components/IdOcrReview";
import IdEvidence from "../../components/IdEvidence";
import { GovernmentIdStatusSummary, GovernmentIdReviewControl } from "../../components/GovernmentIdStatus";
import StateBlock from "../../components/StateBlock";
import PesoAssessmentCard from "../../components/admin/PesoAssessmentCard";
import UnlockLoginControl from "../../components/UnlockLoginControl";
import ResetPasswordControl from "../../components/ResetPasswordControl";
import { isUsernameSignupEnabled } from "../../utils/usernameSignup";
import useParallaxLayer from "../../hooks/useParallaxLayer";
import { downloadBlob } from "../../utils/exportUtils";
import "../../styles/adminUserProfile.css";

const formatDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
};

const formatAddress = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "object") {
    const parts = [value.street, value.barangay, value.municipality, value.province, value.region].filter(Boolean);
    return parts.length ? parts.join(", ") : null;
  }
  return null;
};

const initialsFromName = (name) => {
  if (!name) return "U";
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
};

const Field = ({ label, value, full = false, children }) => {
  const isEmpty = children ? false : value === null || value === undefined || value === "";
  return (
    <div className={`aup-dl__row${full ? " aup-dl__row--full" : ""}`}>
      <dt>{label}</dt>
      <dd className={isEmpty ? "is-empty" : ""}>{children || (isEmpty ? "Not provided" : value)}</dd>
    </div>
  );
};

const DocLink = ({ value, label = "View document" }) =>
  value ? (
    <SecureFileLink className="aup-doclink" value={value}>
      <FaFileAlt aria-hidden="true" /> {label}
    </SecureFileLink>
  ) : null;

// Header ring art: the band's single decorative parallax layer. Its own
// component so the layer registers when the loaded header mounts (the page
// first renders a loading skeleton).
const HeaderArt = () => {
  const artRef = useParallaxLayer(0.1, 24);
  return <span ref={artRef} className="ds-pagehead__art mx-parallax aup-header__art" aria-hidden="true" />;
};

export default function UserProfileView() {
  const { t } = useTranslation();
  const { userId } = useParams();
  const navigate = useNavigate();
  // The insights endpoint is superadmin-only (the server enforces it); admins
  // simply do not get the section.
  const { user: viewer } = useContext(AuthContext);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportingNsrp, setExportingNsrp] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const loadUser = async () => {
      try {
        const { data } = await adminAPI.getUserById(userId);
        if (!isMounted) return;
        setUser(data?.user || null);
        setProfile(data?.profile || null);
      } catch (err) {
        if (isMounted) {
          setError(err.response?.data?.message || "Failed to load user profile");
          setUser(null);
          setProfile(null);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadUser();
    return () => {
      isMounted = false;
    };
  }, [userId]);

  if (loading) {
    return (
      <div className="aup-page">
        <div className="aup-shell" role="status" aria-live="polite">
          <span className="ds-sr-only">{t("admin.userProfile.loading")}</span>
          <div className="aup-header" aria-hidden="true">
            <div className="aup-skel" style={{ width: 120, background: "rgba(255,255,255,0.25)" }} />
            <div className="aup-id">
              <div className="aup-skel" style={{ width: 78, height: 78, borderRadius: "50%", background: "rgba(255,255,255,0.25)" }} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="aup-skel" style={{ width: 90, background: "rgba(255,255,255,0.25)" }} />
                <div className="aup-skel aup-skel--lg" style={{ width: "50%", background: "rgba(255,255,255,0.25)" }} />
              </div>
            </div>
          </div>
          <div className="aup-grid" aria-hidden="true">
            {[0, 1].map((i) => (
              <div className="aup-card" key={i}>
                <div className="aup-skel aup-skel--lg" style={{ width: 160, marginBottom: 18 }} />
                {[0, 1, 2, 3].map((r) => (
                  <div className="aup-skel" style={{ width: `${70 - r * 8}%`, marginBottom: 12 }} key={r} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="aup-page">
        <div className="aup-shell">
          <StateBlock
            kind={error ? "error" : "empty"}
            className="aup-state-block"
            title={error ? t("admin.userProfile.errorTitle") : t("admin.userProfile.notFound")}
            description={error || t("admin.userProfile.notFoundDescription")}
            action={
              <button type="button" className="ds-btn ds-btn--primary" onClick={() => navigate(-1)}>
                {t("profile.goBack")}
              </button>
            }
          />
        </div>
      </div>
    );
  }

  const isEmployer = user.role === "employer";
  const isJobseeker = user.role === "jobseeker" || user.role === "resident" || user.role === "employee";
  const roleLabel = isEmployer ? "Employer" : isJobseeker ? "Jobseeker" : "Administrator";
  const isActive = user.isActive !== false;
  const verification = user.verificationStatus || "unverified";

  const skills = Array.isArray(profile?.skills) ? profile.skills : [];
  const joined = formatDate(user.createdAt);
  const updated = formatDate(user.updatedAt);
  const businessAddress = formatAddress(
    profile?.businessAddress || user?.businessAddress || profile?.address || user?.address,
  );
  const summary = profile?.companyDescription || profile?.bio || "";
  const resumeRef = profile?.resumeFile || null;
  const permitRef = profile?.businessPermitUrl || null;
  const registrationRef = profile?.registrationDocUrl || null;

  const handleExportNsrpForm = async () => {
    try {
      setExportingNsrp(true);
      const { data } = isEmployer
        ? await adminAPI.exportUserNsrpForm2(userId)
        : await adminAPI.exportUserNsrpForm1(userId);
      downloadBlob(isEmployer ? `NSRP-Form-2-${userId}.pdf` : `NSRP-Form-1-${userId}.pdf`, data);
    } catch (err) {
      console.error("Failed to export NSRP form", err);
    } finally {
      setExportingNsrp(false);
    }
  };

  return (
    <div className="aup-page">
      <div className="aup-shell">
        <header className="aup-header">
          <HeaderArt />
          <div className="aup-header__toprow">
            <button type="button" className="aup-back" onClick={() => navigate(-1)}>
              <FaArrowLeft aria-hidden="true" /> Go back
            </button>
            {isEmployer || isJobseeker ? (
              <button
                type="button"
                className="aup-back"
                onClick={handleExportNsrpForm}
                disabled={exportingNsrp}
              >
                <FaFileAlt aria-hidden="true" />
                {exportingNsrp ? "Preparing…" : `Export NSRP Form ${isEmployer ? "2" : "1"}`}
              </button>
            ) : null}
          </div>

          <div className="aup-id">
            <div className="aup-avatar" aria-hidden="true">{initialsFromName(user.name)}</div>
            <div className="aup-id__text">
              <h1 className="aup-name">{user.name || "Unnamed User"}</h1>
              <div className="aup-chips">
                <span className="aup-chip aup-chip--role">{roleLabel}</span>
                <span className={`aup-chip ${isActive ? "aup-chip--active" : "aup-chip--inactive"}`}>
                  {isActive ? "Active" : "Inactive"}
                </span>
                {isEmployer ? (
                  <span className={`aup-chip aup-chip--${verification}`}>{verification}</span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="aup-quickfacts">
            {user.email ? (
              <span className="aup-quickfact"><FaEnvelope aria-hidden="true" /> {user.email}</span>
            ) : user.username ? (
              <span className="aup-quickfact"><FaUser aria-hidden="true" /> @{user.username}</span>
            ) : null}
            {joined ? (
              <span className="aup-quickfact"><FaCalendarAlt aria-hidden="true" /> Joined {joined}</span>
            ) : null}
            <span className="aup-quickfact"><FaIdBadge aria-hidden="true" /> {user._id || userId}</span>
          </div>
        </header>

        <main className="aup-grid">
          <section className="aup-card">
            <div className="aup-card__head">
              <span className="aup-card__icon"><FaUser aria-hidden="true" /></span>
              <h2>Account details</h2>
            </div>
            <dl className="aup-dl">
              <Field label="Email" value={user.email} />
              <Field label="Username" value={user.username} />
              <Field label="Phone" value={formatPhoneDisplay(user.phone)} />
              <Field label="Role" value={user.role} />
              <Field label="Account status" value={isActive ? "Active" : "Inactive"} />
              <Field label="Joined" value={joined} />
              <Field label="Last updated" value={updated} />
            </dl>
            {user.loginLock?.lockedUntil && new Date(user.loginLock.lockedUntil) > new Date() ? (
              <UnlockLoginControl userId={user._id || userId} />
            ) : null}
            {/* PESO staff reset at the counter, after checking an ID in person. The server
                allows it for any jobseeker while the feature is on, and for an account with
                no email at any time. */}
            {["jobseeker", "employee", "resident"].includes(user.role) && (isUsernameSignupEnabled() || !user.email) ? (
              <ResetPasswordControl userId={String(user._id || userId)} />
            ) : null}
          </section>

          <section className="aup-card">
            <div className="aup-card__head">
              <span className="aup-card__icon">{isEmployer ? <FaBuilding aria-hidden="true" /> : <FaBriefcase aria-hidden="true" />}</span>
              <h2>{isEmployer ? "Company details" : "Professional details"}</h2>
            </div>
            <dl className="aup-dl">
              {isEmployer ? (
                <>
                  <Field label="Company name" value={profile?.companyName} />
                  <Field label="Industry" value={profile?.industry} />
                  <Field label="Trade name" value={profile?.tradeName} />
                  <Field label="Contact person" value={profile?.contactPersonName} />
                  <Field label="Website" value={profile?.website} />
                  <Field label="Business address" value={businessAddress} full />
                </>
              ) : (
                <>
                  <Field label="Desired role" value={profile?.desiredJobTitle} />
                  <Field label="Availability" value={profile?.availabilityStatus} />
                  <Field label="Education" value={profile?.educationalAttainment} />
                  <Field label="Work experience" value={profile?.workExperience} />
                  <Field label="Current location" value={formatAddress(profile?.presentAddress || user.address)} />
                  <Field label="Permanent address" value={formatAddress(profile?.permanentAddress)} />
                </>
              )}
            </dl>
          </section>

          <section className="aup-card aup-card--wide">
            <div className="aup-card__head">
              <span className="aup-card__icon"><FaCalendarAlt aria-hidden="true" /></span>
              <h2>Overview</h2>
            </div>
            <p className={`aup-copy${summary ? "" : " is-empty"}`}>
              {summary || "No profile summary has been provided for this user yet."}
            </p>
            {isJobseeker || skills.length > 0 ? (
              <div className="aup-tags">
                {skills.length > 0 ? (
                  skills.map((skill) => (
                    <span key={skill} className="aup-tag">{skill}</span>
                  ))
                ) : (
                  <span className="aup-tags__empty">No skill tags added.</span>
                )}
              </div>
            ) : null}
          </section>

          <section className="aup-card aup-card--wide">
            <div className="aup-card__head">
              <span className="aup-card__icon"><FaMapMarkerAlt aria-hidden="true" /></span>
              <h2>Contact &amp; documents</h2>
            </div>
            <dl className="aup-dl">
              <Field label="Primary address" value={formatAddress(profile?.address || user.address)} full />
              <Field label="Email">
                {user.email ? <a href={`mailto:${user.email}`}>{user.email}</a> : <span className="is-empty">Not provided</span>}
              </Field>
              <Field label="Phone">
                {user.phone ? <a href={`tel:${phoneHref(user.phone)}`}>{formatPhoneDisplay(user.phone)}</a> : <span className="is-empty">Not provided</span>}
              </Field>
              <Field label="Resume">
                {resumeRef ? <DocLink value={resumeRef} label="View resume" /> : "Not uploaded"}
              </Field>
              {!isEmployer && <Field label={t("staffRecovery.fields.governmentIdFile")} full>
                <IdEvidence value={user.validIdFile} label={t("staffRecovery.fields.governmentIdFile")} />
                <p>{user.governmentIdType} {user.governmentIdNumber}</p>
                <IdOcrSummary ocr={user.governmentIdOcr} />
                <GovernmentIdStatusSummary source={user} />
                {user.validIdFile && (
                  <GovernmentIdReviewControl
                    userId={String(user._id || user.id)}
                    onReviewed={(result) => setUser((prev) => ({ ...prev, governmentIdVerificationStatus: result.status, governmentIdRejectionReason: result.rejectionReason }))}
                  />
                )}
              </Field>}
              {isEmployer ? (
                <>
                  <Field label="Business permit">
                    {permitRef ? <DocLink value={permitRef} label="View permit" /> : "Not uploaded"}
                  </Field>
                  <Field label="Registration document">
                    {registrationRef ? <DocLink value={registrationRef} label="View document" /> : "Not uploaded"}
                  </Field>
                </>
              ) : null}
            </dl>
          </section>
          {isJobseeker ? (
            <PesoAssessmentCard
              assessment={profile?.pesoAssessment || null}
              onSave={async (payload) => {
                const { data } = await adminAPI.updatePesoAssessment(String(user._id || userId), payload);
                setProfile((prev) => ({ ...(prev || {}), pesoAssessment: data?.pesoAssessment || null }));
              }}
            />
          ) : null}
        </main>

        {viewer?.role === "superadmin" && (isEmployer || isJobseeker) ? (
          <AccountInsights userId={String(user._id || userId)} />
        ) : null}
      </div>
    </div>
  );
}

import { useContext, useMemo, useState, useEffect, useRef } from "react";
import { useScrollTopOnChange } from "../../hooks/useScrollTopOnChange";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import PhoneInput from "../../components/PhoneInput";
import { FieldError, FieldGroup } from "../../components/FormField";
import { ariaFor, mapServerError } from "../../utils/formErrors";
import { getEmployerStepErrors, employerReachability } from "../../utils/employerWizardSteps";
import { AuthContext } from "../../context/AuthContext";
import { authAPI, usersAPI, employerAccountAPI } from "../../services/api";
import "../../styles/onboarding.css";
import LocationSelect from "../../components/LocationSelect";
import AvatarPicker from "../../components/AvatarPicker";
import { usePersistentState } from "../../hooks/usePersistentState";
import { WORKFORCE_SIZE_OPTIONS, workforceSizeLabel } from "../../data/employerProfile";
import { useToast } from "../../components/feedback/context";
import { useSystemOptions } from "../../hooks/useSystemOptions";
import { useUsernameAvailability } from "../../hooks/useUsernameAvailability";
import { VALID_INDUSTRIES as INDUSTRIES_FALLBACK } from "../../constants/industries";
import {
  OFFICE_TYPE_OPTIONS,
  CLASSIFICATION_TYPE_OPTIONS,
  CLASSIFICATION_SUBTYPE_OPTIONS,
} from "../../constants/employerClassification";
import { getToken } from "../../utils/authStorage";

const STEP_LABELS = ["Company Information", "Contact Details", "Review & Submit", "Attach Profile Picture"];

const getInitialForm = (user) => ({
  companyName: user?.companyName || "",
  industry: user?.industry || "",
  companySize: user?.companySize || "",
  businessAddress: user?.businessAddress || user?.address || "",
  phone: user?.phone || "",
  website: user?.website || "",
  companyDescription: user?.companyDescription || "",
  tradeName: "",
  acronym: "",
  tin: "",
  officeType: "",
  employerClassificationType: "",
  employerClassificationSubtype: "",
  totalWorkforceSize: "",
  ownerName: "",
  contactPersonName: "",
  contactPersonPosition: "",
  fax: "",
  businessAddressStructured: { street: "", barangay: "", municipality: "", province: "", region: "" },
  // Seeded from whatever the account already has (auto-suggested at
  // registration/Google sign-up, or chosen at registration) — this step
  // just lets them review/change it. Set via its own authAPI.setUsername()
  // call on final submit, not through the completeOnboarding payload — see
  // submitOnboarding.
  username: user?.username || "",
});

export default function EmployerOnboarding() {
  const { user, login, setUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const toast = useToast();
  const { t } = useTranslation();

  // Admin-maintainable catalog (item 11) — live from the server, with the
  // old hardcoded list as a fallback for first paint / offline. This list
  // previously had its own, differently-worded set of industries from every
  // other industry picker in the app ("Retail" vs "Retail & Wholesale",
  // "Technology" vs "Information Technology (IT)", etc.) — using the shared
  // catalog here means an employer sees the same choices at signup as
  // everywhere else afterward.
  const { options: industries } = useSystemOptions("industry", { fallback: INDUSTRIES_FALLBACK });

  const defaultState = {
    form: getInitialForm(user),
    step: 1,
  };

  // Normalize form to ensure nested objects exist
  const normalizeForm = (formData) => {
    const defaultForm = getInitialForm(user);
    return {
      ...defaultForm,
      ...formData,
      businessAddressStructured: { ...defaultForm.businessAddressStructured, ...(formData?.businessAddressStructured || {}) },
    };
  };

  // Scoped to the signed-in account — see JobSeekerOnboarding for why a
  // bare "employerOnboarding" key would leak one account's draft into
  // whichever different account next lands on this page in the same browser.
  const currentUserId = user?._id || user?.id || null;
  const [persistedState, setPersistedState, clearPersistedState] = usePersistentState(
    currentUserId ? `employerOnboarding_${currentUserId}` : null,
    defaultState
  );

  const safeState = (persistedState && typeof persistedState === 'object' && persistedState.form)
    ? { ...persistedState, form: normalizeForm(persistedState.form) }
    : defaultState;

  const { form, step } = safeState;
  // Only live-checks while the typed value actually differs from what the
  // account already has — see getInitialForm's comment on why `username`
  // starts out pre-filled with that existing value.
  const usernameCheck = useUsernameAvailability(form.username, { currentValue: user?.username || "" });
  const setForm = (updater) => setPersistedState(prev => {
    const newForm = typeof updater === 'function' ? updater(prev.form) : updater;
    return { ...prev, form: newForm };
  });
  const setStep = (updater) => setPersistedState(prev => {
    const newVal = typeof updater === 'function' ? updater(prev.step) : updater;
    return { ...prev, step: newVal };
  });

  // The form scrolls inside .onboarding-scroll, not the window: start every
  // step at its top.
  const scrollRef = useRef(null);
  useScrollTopOnChange(scrollRef, step);

  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [errors, setErrors] = useState({});
  // Polite status line for the step list ("Complete Company Information first.").
  const [navNotice, setNavNotice] = useState("");
  // Set once onboarding is submitted so the required photo step (4) can render
  // without the "already completed" guard below bouncing the user to the dashboard.
  const [finished, setFinished] = useState(false);
  // Blocks the Finish button on step 4 until a profile picture is uploaded.
  const [avatarUrl, setAvatarUrl] = useState(user?.profileImage || "");

  useEffect(() => {
    if (!finished && (user?.hasCompletedOnboarding === true || user?.onboardingComplete === true)) {
      navigate("/employer-dashboard");
    }
    if (user && user.role !== "employer") {
      navigate("/dashboard");
    }
    // Must check the same per-user key the persisted state itself uses —
    // checking the old flat key here would always read empty (nothing
    // writes to it anymore) and reset a legitimate draft on every mount.
    if (user && currentUserId && !localStorage.getItem(`employerOnboarding_${currentUserId}`)) {
      setForm(getInitialForm(user));
    }
  }, [user, navigate, finished]);

  const progress = useMemo(() => (Math.min(step, 4) / 4) * 100, [step]);

  const updateField = (name, value) => {
    setForm(prev => ({ ...prev, [name]: value }));
    setErrors(prev => ({ ...prev, [name]: "" }));
  };

  const updateAddress = (field, value) => {
    setForm(prev => ({
      ...prev,
      businessAddressStructured: { ...prev.businessAddressStructured, [field]: value }
    }));
  };

  const FIELD_ORDER = {
    1: ["companyName", "industry", "companySize", "businessAddress"],
    2: ["phone", "website", "companyDescription"],
  };

  // Shows the step's errors on the fields and focuses the first one.
  const showStepErrors = (target) => {
    const found = getEmployerStepErrors(target, form);
    setErrors(found);
    const first = (FIELD_ORDER[target] || []).find((name) => found[name]);
    if (first) {
      window.requestAnimationFrame(() => {
        const el = document.getElementById(first);
        if (el) {
          el.scrollIntoView({ block: "center" });
          el.focus({ preventScroll: true });
        }
      });
    }
    return Object.keys(found).length > 0;
  };

  const handleNext = () => {
    setNavNotice("");
    if ((step === 1 || step === 2) && showStepErrors(step)) return;
    setSubmitError("");
    setErrors({});
    setStep(prev => Math.min(prev + 1, 3));
  };

  const handleBack = () => {
    setSubmitError("");
    setNavNotice("");
    setErrors({});
    setStep(prev => Math.max(prev - 1, 1));
  };

  // Free movement (same rule as the jobseeker wizard): a step opens when every
  // required step before it is complete; after the submit only the photo is left.
  const navInfo = employerReachability(step, form, finished);
  const goToStep = (target) => {
    if (target === step) return;
    const info = navInfo[target - 1];
    if (!info.reachable) {
      setNavNotice(info.submitted ? t("wizardNav.submittedLocked") : t("wizardNav.lockedReason", { step: STEP_LABELS[(info.blockedBy || 1) - 1] }));
      return;
    }
    setSubmitError("");
    setNavNotice("");
    setErrors({});
    setStep(target);
  };

  const submitOnboarding = async () => {
    setSubmitError("");
    setSaving(true);
    try {
      const payload = {
        companyName: form.companyName.trim(),
        industry: form.industry,
        companySize: form.companySize,
        businessAddress: form.businessAddress.trim(),
        website: form.website.trim(),
        companyDescription: form.companyDescription.trim(),
        phone: form.phone.trim(),
        tradeName: form.tradeName.trim(),
        acronym: form.acronym.trim(),
        tin: form.tin.trim(),
        officeType: form.officeType,
        employerClassification: {
          type: form.employerClassificationType,
          subtype: form.employerClassificationSubtype
        },
        totalWorkforceSize: form.totalWorkforceSize,
        ownerName: form.ownerName.trim(),
        contactPersonName: form.contactPersonName.trim(),
        contactPersonPosition: form.contactPersonPosition.trim(),
        fax: form.fax.trim(),
        businessAddressStructured: form.businessAddressStructured,
      };
      const { data } = await usersAPI.completeOnboarding(payload);

      const trimmedUsername = (form.username || "").trim();
      if (trimmedUsername && trimmedUsername.toLowerCase() !== (user?.username || "").toLowerCase()) {
        try {
          await authAPI.setUsername(trimmedUsername);
        } catch (usernameErr) {
          toast.error(usernameErr?.response?.data?.message || "Could not set the username.");
        }
      }

      const token = getToken();
      if (token && data.user) login(token, data.user);
      // Advance to the optional profile-photo step instead of leaving now.
      setFinished(true);
      setStep(4);
      setSaving(false);
    } catch (err) {
      // A field-level answer ({ code, field }) goes back onto its field; anything
      // else keeps the banner and the toast.
      const mapped = mapServerError(err);
      if (mapped.field === "phone" || mapped.field === "mobileSecondary") {
        setErrors({ phone: { key: mapped.key, params: mapped.params, message: mapped.message } });
        setStep(2);
      } else {
        const message = mapped.message || "Failed to complete onboarding. Please try again.";
        setSubmitError(message);
        toast.error(message);
      }
      setSaving(false);
    }
  };

  const finishOnboarding = () => {
    clearPersistedState();
    navigate("/employer-dashboard");
  };

  return (
    <div className="onboarding-shell">
      <aside className="onboarding-rail">
        <div className="onboarding-rail-brand">STRAM PESO</div>
        <p className="onboarding-rail-subtitle">Setting up your employer profile</p>
        <div className="onboarding-rail-progress-track">
          <div className="onboarding-rail-progress-fill" style={{ width: `${progress}%` }}></div>
        </div>
        <ol className="onboarding-steps">
          {STEP_LABELS.map((label, i) => {
            const idx = i + 1;
            const info = navInfo[i];
            const locked = info.status === "locked";
            const state = info.status === "done" || (finished && idx < step) ? "done" : info.status === "current" ? "current" : locked ? "locked" : "upcoming";
            const reasonId = `employer-step-reason-${idx}`;
            const reason = info.submitted ? t("wizardNav.submittedLocked") : locked ? t("wizardNav.lockedReason", { step: STEP_LABELS[(info.blockedBy || 1) - 1] }) : "";
            return (
              <li key={label} className={`onboarding-step-item ${state}`}>
                <button
                  type="button"
                  className="onboarding-step-button"
                  onClick={() => goToStep(idx)}
                  aria-current={state === "current" ? "step" : undefined}
                  aria-disabled={locked || state === "current" ? "true" : undefined}
                  aria-describedby={locked ? reasonId : undefined}
                  disabled={saving}
                  aria-label={t("wizardNav.goTo", { label })}
                >
                  <span className="onboarding-step-index" aria-hidden="true">{state === "done" ? "✓" : idx}</span>
                  <span className="onboarding-step-label">
                    {label}
                    {locked && <span id={reasonId} className="sr-only"> ({t("wizardNav.stateLocked")}. {reason})</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="onboarding-rail-notice" role="status" aria-live="polite">{navNotice}</p>
        <div className="onboarding-rail-autosave">{t("wizardNav.draftLocal")}</div>
      </aside>

      <div className="onboarding-panel">
        <header className="onboarding-topbar">
          <div className="onboarding-progress-meta">Step {step} of {STEP_LABELS.length}</div>
          <h1 className="onboarding-topbar-title">{STEP_LABELS[step - 1]}</h1>
          <div className="onboarding-progress-track">
            <div className="onboarding-progress-fill" style={{ width: `${progress}%` }}></div>
          </div>
        </header>

        <div className="onboarding-scroll" ref={scrollRef}>
          <div className="onboarding-canvas">
          {submitError && <div className="onboarding-error" role="alert">{submitError}</div>}

      {step === 1 && (
        <div className="onboarding-step">
          <p className="onboarding-subtitle">This helps job seekers learn about who you are.</p>
          <div className="onboarding-fields">
            <label>Company Name *
              <input type="text" {...ariaFor(errors, "companyName")} value={form.companyName} onChange={e => updateField("companyName", e.target.value)} disabled={saving} placeholder="e.g. ABC Corporation" />
              <FieldError id="companyName" error={errors.companyName} />
            </label>
            <label>Industry / Sector *
              <select {...ariaFor(errors, "industry")} value={form.industry} onChange={e => updateField("industry", e.target.value)} disabled={saving}>
                <option value="">Select industry</option>
                {industries.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
              <FieldError id="industry" error={errors.industry} />
            </label>
            <FieldGroup id="companySize" legend={<span className="onboarding-label">Company Size *</span>} error={errors.companySize}>
              <div className="pill-row">
                {WORKFORCE_SIZE_OPTIONS.map(({ value, label }) => (
                  <button key={value} type="button" aria-pressed={form.companySize === value} className={`pill-btn ${form.companySize === value ? "active" : ""}`} onClick={() => updateField("companySize", value)} disabled={saving}>{label}</button>
                ))}
              </div>
            </FieldGroup>

            <FieldGroup id="businessAddress" legend={<span className="onboarding-label">Business Address *</span>} error={errors.businessAddress}>
              <LocationSelect
                value={form.businessAddress}
                onChange={(loc, structured) => {
                  // LocationSelect always hands back both the display string
                  // and its structured breakdown — capture both, not just the
                  // string, so the NSRP "Business Address (Structured)"
                  // fields (Edit Profile → NSRP Details) are pre-filled from
                  // what's entered here instead of coming back empty later.
                  setForm((prev) => ({
                    ...prev,
                    businessAddress: loc,
                    businessAddressStructured: {
                      ...prev.businessAddressStructured,
                      barangay: structured?.barangay || "",
                      municipality: structured?.city || structured?.municipality || "",
                      province: structured?.province || "",
                      region: structured?.region || "",
                    },
                  }));
                  setErrors((prev) => ({ ...prev, businessAddress: "" }));
                }}
                disabled={saving}
                required
              />
            </FieldGroup>

            <div className="onboarding-field-grid">
              <label>Trade Name (if any) <input type="text" value={form.tradeName} onChange={e => updateField("tradeName", e.target.value)} disabled={saving} /></label>
              <label>Acronym <input type="text" value={form.acronym} onChange={e => updateField("acronym", e.target.value)} disabled={saving} /></label>
            </div>
            <div className="onboarding-field-grid">
              <label>TIN (Tax Identification Number) <input type="text" value={form.tin} onChange={e => updateField("tin", e.target.value)} disabled={saving} /></label>
              <label>Total Workforce Size
                <select value={form.totalWorkforceSize} onChange={e => updateField("totalWorkforceSize", e.target.value)} disabled={saving}>
                  <option value="">Select</option>
                  {WORKFORCE_SIZE_OPTIONS.map(({ value, label }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <span className="onboarding-label">Office Type</span>
              <div className="pill-row">
                {OFFICE_TYPE_OPTIONS.map(({ value, label }) => (
                  <button key={value} type="button" className={`pill-btn ${form.officeType === value ? "active" : ""}`} onClick={() => updateField("officeType", value)} disabled={saving}>{label}</button>
                ))}
              </div>
            </div>
            <div className="onboarding-field-grid">
              <label>Employer Classification Type
                <select value={form.employerClassificationType} onChange={e => updateField("employerClassificationType", e.target.value)} disabled={saving}>
                  <option value="">Select</option>
                  {CLASSIFICATION_TYPE_OPTIONS.map(({ value, label }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              {form.employerClassificationType && (
                <label>Subtype
                  <select value={form.employerClassificationSubtype} onChange={e => updateField("employerClassificationSubtype", e.target.value)} disabled={saving}>
                    <option value="">Select</option>
                    {(CLASSIFICATION_SUBTYPE_OPTIONS[form.employerClassificationType] || []).map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="onboarding-step">
          <p className="onboarding-subtitle">Provide your contact details and optional online presence.</p>
          <div className="onboarding-fields">
            <PhoneInput id="phone" name="phone" label="Phone Number" value={form.phone} onChange={(v) => updateField("phone", v)} error={errors.phone} required allowLandline disabled={saving} />
            <label>Website / Facebook Page
              <input type="url" {...ariaFor(errors, "website")} placeholder="https://facebook.com/yourcompany" value={form.website} onChange={e => updateField("website", e.target.value)} disabled={saving} />
              <FieldError id="website" error={errors.website} />
            </label>
            <label>Company Description *
              <textarea className="onboarding-textarea" {...ariaFor(errors, "companyDescription")} placeholder="Briefly describe what your company does..." value={form.companyDescription} onChange={e => updateField("companyDescription", e.target.value.slice(0, 500))} disabled={saving} maxLength="500" />
              <FieldError id="companyDescription" error={errors.companyDescription} />
              <span className="onboarding-char-counter">{form.companyDescription.length} / 500 characters</span>
            </label>

            <div className="onboarding-field-grid">
              <label>Owner / President Name <input type="text" value={form.ownerName} onChange={e => updateField("ownerName", e.target.value)} disabled={saving} /></label>
              <label>Authorized Contact Person <input type="text" value={form.contactPersonName} onChange={e => updateField("contactPersonName", e.target.value)} disabled={saving} /></label>
            </div>
            <div className="onboarding-field-grid">
              <label>Contact Person Position <input type="text" value={form.contactPersonPosition} onChange={e => updateField("contactPersonPosition", e.target.value)} disabled={saving} /></label>
              <label>Fax <input type="text" value={form.fax} onChange={e => updateField("fax", e.target.value)} disabled={saving} /></label>
            </div>
            <div>
              <label htmlFor="onboarding-employer-username">
                Username <span className="onboarding-optional">(optional)</span>
              </label>
              <input
                id="onboarding-employer-username"
                type="text"
                placeholder="A second way to sign in, instead of your email"
                value={form.username || ""}
                onChange={(e) => updateField("username", e.target.value)}
                disabled={saving}
                autoComplete="username"
                maxLength={30}
              />
              {usernameCheck.status === "checking" && (
                <span className="onboarding-field-hint">Checking…</span>
              )}
              {usernameCheck.status === "available" && (
                <span className="onboarding-field-hint onboarding-field-hint--ok">✓ Available</span>
              )}
              {usernameCheck.status === "unavailable" && (
                <span className="onboarding-field-error">{usernameCheck.message}</span>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="onboarding-step">
          <p className="onboarding-subtitle">Review your details before finishing setup.</p>
          <div className="onboarding-summary-card">
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Company Name</span><span className="onboarding-summary-value">{form.companyName || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Industry</span><span className="onboarding-summary-value">{form.industry || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Company Size</span><span className="onboarding-summary-value">{workforceSizeLabel(form.companySize) || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Business Address</span><span className="onboarding-summary-value">{form.businessAddress || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Phone Number</span><span className="onboarding-summary-value">{form.phone || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Website</span><span className="onboarding-summary-value">{form.website || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Description</span><span className="onboarding-summary-value">{form.companyDescription || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Trade Name</span><span className="onboarding-summary-value">{form.tradeName || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">TIN</span><span className="onboarding-summary-value">{form.tin || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Office Type</span><span className="onboarding-summary-value">{form.officeType || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Employer Classification</span><span className="onboarding-summary-value">{form.employerClassificationType ? `${form.employerClassificationType}${form.employerClassificationSubtype ? ` - ${form.employerClassificationSubtype}` : ''}` : "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Workforce Size</span><span className="onboarding-summary-value">{workforceSizeLabel(form.totalWorkforceSize) || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Owner</span><span className="onboarding-summary-value">{form.ownerName || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Contact Person</span><span className="onboarding-summary-value">{form.contactPersonName || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Contact Position</span><span className="onboarding-summary-value">{form.contactPersonPosition || "-"}</span></div>
            <div className="onboarding-summary-row"><span className="onboarding-summary-label">Fax</span><span className="onboarding-summary-value">{form.fax || "-"}</span></div>
          </div>
          <div className="onboarding-review-links">
            <button type="button" className="onboarding-edit-link" onClick={() => setStep(1)} disabled={saving}>← Edit company information</button>
            <button type="button" className="onboarding-edit-link" onClick={() => setStep(2)} disabled={saving}>← Edit contact details</button>
          </div>
          <button type="button" className="onboarding-primary onboarding-primary-full" onClick={submitOnboarding} disabled={saving}>
            {saving ? <span className="onboarding-button-loader"><span className="onboarding-spinner"></span> Finishing setup...</span> : "Finish Setup →"}
          </button>
        </div>
      )}

      {step === 4 && (
        <div className="onboarding-step">
          <p className="onboarding-subtitle">
            Required — this appears on your job posts and employer profile. JPG, PNG, or WEBP, up to 5MB.
          </p>
          <AvatarPicker
            name={form.companyName || user?.name}
            initialUrl={user?.profileImage}
            uploadFn={(file) => employerAccountAPI.uploadAvatar(user?._id || user?.id, file)}
            onUploaded={(url) => {
              setUser((prev) => ({ ...prev, profileImage: url }));
              setAvatarUrl(url);
            }}
          />
          {!avatarUrl && (
            <p className="onboarding-field-error">
              Please upload a profile picture to finish setting up your account.
            </p>
          )}
          <button
            type="button"
            className="onboarding-primary onboarding-primary-full"
            onClick={finishOnboarding}
            disabled={!avatarUrl}
          >
            Go to Dashboard →
          </button>
        </div>
      )}

          </div>
        </div>

        {step <= 2 && (
          <footer className="onboarding-footer-bar">
            <div className="onboarding-nav">
              <button type="button" className="onboarding-secondary" onClick={handleBack} disabled={step === 1 || saving}>Back</button>
              <button type="button" className="onboarding-primary" onClick={handleNext} disabled={saving}>Next</button>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
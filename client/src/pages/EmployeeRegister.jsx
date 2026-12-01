import { useState, useContext, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { authAPI } from "../services/api";
import GoogleTermsButton from "../components/GoogleTermsButton";
import TermsConsentModal from "../components/TermsConsentModal";
import PasswordField from "../components/PasswordField";
import { useTranslation } from "react-i18next";
import { useToast } from "../components/feedback/context";
import RegistrationLayout from "../components/RegistrationLayout";
import UsernameField from "../components/UsernameField";
import { useUsernameField } from "../hooks/useUsernameField";
import { businessUsernameCandidates } from "../utils/usernameSuggest";
import { isUsernameFormatValid } from "../utils/usernameRules";
import { FaEnvelope, FaLock, FaUserPlus } from "react-icons/fa";
import { clearSession } from "../utils/authStorage";

const normalizeRole = (role) => (role === "employee" || role === "resident" ? "jobseeker" : role);

const validatePassword = (password) => {
  const errors = [];
  if (password.length < 8) {
    errors.push("at least 8 characters");
  }
  if (!/[A-Z]/.test(password)) {
    errors.push("one uppercase letter");
  }
  if (!/[a-z]/.test(password)) {
    errors.push("one lowercase letter");
  }
  if (!/[0-9]/.test(password)) {
    errors.push("one number");
  }
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    errors.push("one special character");
  }
  return errors;
};

const formatApiError = (err, fallback = "Registration failed") => {
  const status = err?.response?.status;
  const data = err?.response?.data;

  if (data?.message?.toLowerCase().includes("email") && 
      (data?.message?.toLowerCase().includes("already") || 
       data?.message?.toLowerCase().includes("exists") ||
       data?.message?.toLowerCase().includes("taken"))) {
    return "This email is already registered. Please use a different email or log in.";
  }

  if (data?.errors && typeof data.errors === "object") {
    const messages = Object.values(data.errors).flat();
    if (messages.length > 0) {
      return messages.join(" ");
    }
  }

  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const message = data.errors.join(" ");
    return status ? `${message} (HTTP ${status})` : message;
  }

  if (typeof data === "string" && data.trim()) {
    return status ? `${data} (HTTP ${status})` : data;
  }

  const message = data?.message || data?.error || err?.message;

  if (message) {
    return status ? `${message} (HTTP ${status})` : message;
  }

  if (err?.code === "ERR_NETWORK") {
    return "Network error: Cannot connect to server. Please check your connection.";
  }

  if (err?.code === "ECONNABORTED") {
    return "Request timed out. Please try again.";
  }

  return fallback;
};

export default function EmployerRegister() {
  const { t } = useTranslation();
  // Terms are accepted in TermsConsentModal (opened by "Create Employer
  // Account" or the Google button), not with a checkbox on the form.
  const [termsOpen, setTermsOpen] = useState(false);
  // Employers attest they are 18 or older. No date of birth is collected or stored for employers.
  const [confirmedAdult, setConfirmedAdult] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
  });
  // Optional. Suggested from the business name; see Register.jsx's matching comment.
  const usernameCandidates = useMemo(() => businessUsernameCandidates(formData.name), [formData.name]);
  const usernameField = useUsernameField(usernameCandidates);
  const [usernameServerError, setUsernameServerError] = useState("");
  const usernameFormatBad = Boolean(usernameField.value.trim()) && !isUsernameFormatValid(usernameField.value);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [devVerifyUrl, setDevVerifyUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState([]);
  const [touched, setTouched] = useState({});
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();
  const toast = useToast();

  // A toast alongside the inline banner so the error is seen immediately,
  // regardless of scroll position.
  const showError = (message) => {
    setError(message);
    if (message) toast.error(message);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });

    if (name === "password") {
      const errors = validatePassword(value);
      setPasswordErrors(errors);
      if (error && error.includes("email")) {
        showError("");
      }
    }
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    setTouched({ ...touched, [name]: true });
    if (name === "password") {
      setIsPasswordFocused(false);
    }
  };

  const handleFocus = (e) => {
    if (e.target.name === "password") {
      setIsPasswordFocused(true);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    showError("");
    setSuccess("");
    setDevVerifyUrl("");

    // ─── Empty-field validation ───
    const newTouched = { name: true, email: true, password: true };
    setTouched(newTouched);

    if (!formData.name.trim() && !formData.email.trim() && !formData.password) {
      showError("Please fill in all required fields.");
      return;
    }
    if (!formData.name.trim()) {
      showError("Please enter the business name.");
      return;
    }
    if (!formData.email.trim()) {
      showError("Please enter the business email.");
      return;
    }
    if (!formData.password) {
      showError("Please enter a password.");
      return;
    }

    // Validate password
    const passwordValidationErrors = validatePassword(formData.password);
    if (passwordValidationErrors.length > 0) {
      setPasswordErrors(passwordValidationErrors);
      return;
    }

    // Basic email validation
    if (!formData.email.includes("@") || !formData.email.includes(".")) {
      showError("Please enter a valid email address.");
      return;
    }

    // Name validation
    if (formData.name.trim().length < 2) {
      showError("Please enter the business name.");
      return;
    }

    // Optional field — see Register.jsx's matching comment.
    if (usernameFormatBad) {
      showError(t("errors.codes.USERNAME_INVALID"));
      return;
    }
    if (usernameField.value.trim() && usernameField.availability.status === "unavailable") {
      showError(usernameField.availability.message || "That username is already taken.");
      return;
    }

    if (!confirmedAdult) {
      showError(t("errors.codes.EMPLOYER_ADULT_ATTESTATION_REQUIRED"));
      return;
    }

    // Everything checks out: ask for the Terms and Conditions before creating
    // the account. createAccount() runs only after "I agree".
    setTermsOpen(true);
  };

  const createAccount = async () => {
    setTermsOpen(false);
    setLoading(true);

    try {
      const trimmedData = {
        confirmAdult: true,
        acceptTerms: true,
        name: formData.name.trim(),
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        username: usernameField.value.trim(),
      };

      const response = await authAPI.registerEmployer(trimmedData);

      if (response.data?.message || response.status === 201 || response.status === 200) {
        setSuccess("Account created! We've sent a verification link to your email — verify it, then log in to upload your business documents for verification.");
        setDevVerifyUrl(response.data?.devVerifyUrl || "");
        setFormData({
          name: "",
          email: "",
          password: "",
        });
        setTouched({});
        usernameField.reset();
        setTimeout(() => {
          navigate("/login");
        }, 2500);
      }
    } catch (err) {
      console.error("Registration error:", err);
      if (err?.response?.data?.field === "username") setUsernameServerError(err.response.data.message || "");
      showError(formatApiError(err, "Registration failed. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  // The 18+ confirmation for a Google sign-up is part of the terms dialog
  // (see the employerAdult point), so no form checkbox is needed first.
  const handleGoogleCredential = async (credential) => {
    showError("");
    setSuccess("");
    setLoading(true);
    try {
      const { data } = await authAPI.google(credential, "employer", true, { acceptTerms: true });
      const token = data.token;
      const userData = data.user || {};
      if (!token) throw new Error("Invalid response from server");

      const mergedUser = { ...userData, role: normalizeRole(userData.role) };
      login(token, mergedUser);

      const onboardingDone =
        typeof mergedUser.hasCompletedOnboarding === "boolean"
          ? mergedUser.hasCompletedOnboarding
          : mergedUser.onboardingComplete;

      // A brand-new Google account (or one that never finished onboarding) goes
      // to onboarding; the role is already "employer" so it renders the
      // employer flow. An existing account just lands on its dashboard.
      if (data.isNewUser || onboardingDone === false) {
        navigate("/onboarding");
      } else if (mergedUser.role === "employer") {
        navigate("/employer-dashboard");
      } else {
        navigate("/dashboard");
      }
    } catch (err) {
      console.error("Google sign-in error:", err);
      const d = err?.response?.data;
      if (err?.response?.status === 403 && d?.code === "ACCOUNT_SUSPENDED") {
        if (d.appealToken) localStorage.setItem("appealToken", d.appealToken);
        localStorage.setItem(
          "suspensionInfo",
          JSON.stringify({
            accountStatus: d.accountStatus || "suspended",
            suspensionReason: d.suspensionReason || null,
            suspendedAt: d.suspendedAt || null,
          })
        );
        clearSession();
        navigate("/account-suspended");
        return;
      }
      showError(formatApiError(err, "Google sign-in failed"));
    } finally {
      setLoading(false);
    }
  };

  const showPasswordRequirements = touched.password && passwordErrors.length > 0 && isPasswordFocused;
  const showPasswordSuccess = touched.password && passwordErrors.length === 0 && formData.password.length > 0;

  return (
    <RegistrationLayout employer>
      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="success-message" role="alert">
          {success}
          {devVerifyUrl && (
            <>
              <br />
              <strong>Dev:</strong> email isn&rsquo;t wired up yet &mdash;{" "}
              <a href={devVerifyUrl}>open the verification link</a>.
            </>
          )}
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="name">Business Name</label>
          <input
            id="name"
            type="text"
            name="name"
            placeholder="Enter the business name"
            value={formData.name}
            onChange={handleChange}
            onBlur={handleBlur}
            onFocus={handleFocus}
            required
            disabled={loading}
            autoComplete="name"
            className={touched.name && !formData.name.trim() ? "is-error" : ""}
          />
        </div>

        <div className="form-group">
          <label htmlFor="email">Business Email</label>
          <div className="auth-input-wrap">
            <FaEnvelope className="auth-input-icon" aria-hidden="true" />
            <input
              id="email"
              type="email"
              name="email"
              placeholder="Enter the business email"
              value={formData.email}
              onChange={handleChange}
              onBlur={handleBlur}
              onFocus={handleFocus}
              required
              disabled={loading}
              autoComplete="email"
              className={touched.email && !formData.email.trim() ? "is-error" : ""}
            />
          </div>
        </div>
        <UsernameField
          field={usernameField}
          label={<>Username <span className="optional-label">(optional)</span></>}
          placeholder={t("register.usernameLabel")}
          disabled={loading}
          serverError={usernameServerError}
          onInput={() => setUsernameServerError("")}
          hint={t("register.usernameHintNeutral")}
        />

        <div className="form-group">
          <label htmlFor="password">Password</label>
          <PasswordField
            wrapperClassName="auth-input-wrap password-wrapper"
            toggleClassName="password-toggle"
            leadingIcon={<FaLock className="auth-input-icon" aria-hidden="true" />}
            id="password"
            name="password"
            placeholder="Create a password"
            value={formData.password}
            onChange={handleChange}
            onBlur={handleBlur}
            onFocus={handleFocus}
            required
            disabled={loading}
            autoComplete="new-password"
            className={touched.password && !formData.password ? "is-error" : ""}
          />

          {showPasswordRequirements && (
            <div className="password-requirements">
              <span className="password-requirements-title">Password must contain:</span>
              {passwordErrors.map((err, index) => (
                <span key={index} className="password-error">• {err}</span>
              ))}
            </div>
          )}

          {showPasswordSuccess && (
            <span className="password-valid">✓ Password meets all requirements</span>
          )}
        </div>

        <label className="auth-checkbox-row" htmlFor="employer-confirm-adult">
          <input
            id="employer-confirm-adult"
            type="checkbox"
            checked={confirmedAdult}
            onChange={(e) => setConfirmedAdult(e.target.checked)}
            disabled={loading}
          />
          <span>{t("ageGate.employerAttest")}</span>
        </label>

        <button type="submit" className="auth-button" disabled={loading || !confirmedAdult || usernameFormatBad}>
          <FaUserPlus aria-hidden="true" />
          {loading ? "Creating Account..." : "Create Employer Account"}
        </button>
      </form>

      <TermsConsentModal
        open={termsOpen}
        onAgree={createAccount}
        onCancel={() => setTermsOpen(false)}
      />

      <GoogleTermsButton
        onCredential={handleGoogleCredential}
        text="signup_with"
        disabled={loading}
        extraPoints={["employerAdult"]}
      />

      <p className="auth-link">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </RegistrationLayout>
  );
}

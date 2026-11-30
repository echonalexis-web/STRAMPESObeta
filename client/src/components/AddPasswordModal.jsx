import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import AppModal from "./AppModal";
import GoogleSignInButton from "./GoogleSignInButton";
import PasswordField from "./PasswordField";
import { authAPI } from "../services/api";
import { passwordProblems } from "../utils/usernameSignup";
import "../styles/add-password-modal.css";

// Leave a margin before the server's 5-minute verification expires, so the
// user is sent back to step 1 before a save would be refused.
const EXPIRY_MARGIN_MS = 15 * 1000;

/**
 * "Add a password" for a Google-only account, as a two-step dialog:
 *   1. Verify with Google: a fresh Google sign-in for the linked account is
 *      exchanged for a 5-minute verificationToken (POST /auth/set-password/verify).
 *   2. Set password: the token plus the new password (POST /auth/set-password).
 *
 * The server enforces both steps; the order here is only the UI. Render it
 * only while open (`{open && <AddPasswordModal …/>}`) so closing it discards
 * everything typed. `onAdded(data)` gets the server response on success.
 */
export default function AddPasswordModal({ user, onClose, onAdded }) {
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const [notice, setNotice] = useState("");
  const [verification, setVerification] = useState(null); // { token, expiresAt }
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [googleKey, setGoogleKey] = useState(0);

  const step1HeadingRef = useRef(null);
  const newPasswordRef = useRef(null);
  const firstRender = useRef(true);

  const backToStep1 = (message) => {
    setVerification(null);
    setNewPassword("");
    setConfirmPassword("");
    setSubmitError("");
    setNotice(message);
    setStep(1);
  };

  // Step changes move focus to the start of the new step (the live region
  // below announces them).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (step === 2) newPasswordRef.current?.focus();
    else step1HeadingRef.current?.focus();
  }, [step]);

  // Back to step 1 shortly before the verification runs out.
  useEffect(() => {
    if (!verification) return undefined;
    const timer = setTimeout(
      () => backToStep1(t("settings.account.security.addModal.expired")),
      Math.max(0, verification.expiresAt - Date.now() - EXPIRY_MARGIN_MS)
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verification]);

  const handleCredential = async (credential) => {
    setVerifyError("");
    setNotice("");
    setVerifying(true);
    try {
      const { data } = await authAPI.verifyAddPassword(credential);
      setVerification({
        token: data.verificationToken,
        expiresAt: Date.now() + (Number(data.expiresIn) || 300) * 1000,
      });
      setStep(2);
    } catch (err) {
      const d = err?.response?.data;
      setVerifyError(
        d?.code === "GOOGLE_ACCOUNT_MISMATCH"
          ? t("settings.account.security.addModal.mismatch")
          : d?.message || t("settings.account.security.addModal.verifyFailed")
      );
    } finally {
      setVerifying(false);
    }
  };

  const retry = () => {
    setVerifyError("");
    // Re-render Google's button so a fresh sign-in can start.
    setGoogleKey((k) => k + 1);
    step1HeadingRef.current?.focus();
  };

  const problems = useMemo(
    () =>
      passwordProblems({
        password: newPassword,
        username: user?.username || "",
        dateOfBirth: typeof user?.dateOfBirth === "string" ? user.dateOfBirth : "",
        usernameOnly: !user?.email,
      }),
    [newPassword, user]
  );
  const matches = confirmPassword.length > 0 && confirmPassword === newPassword;
  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;
  const canSubmit = Boolean(verification) && newPassword.length > 0 && problems.length === 0 && matches && !submitting;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const { data } = await authAPI.addPassword(verification.token, newPassword);
      onAdded?.(data);
    } catch (err) {
      const d = err?.response?.data;
      if (err?.response?.status === 401) {
        backToStep1(t("settings.account.security.addModal.expired"));
      } else if (d?.code === "PASSWORD_TOO_COMMON") {
        setSubmitError(t("password.tooCommon"));
      } else {
        setSubmitError(d?.message || t("settings.account.security.addError"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const stepLabel = t("settings.account.security.addModal.stepOf", { step, total: 2 });
  const stepName =
    step === 1 ? t("settings.account.security.addModal.verifyTitle") : t("settings.account.security.addModal.passwordTitle");

  return (
    <AppModal
      isOpen
      onClose={onClose}
      title={t("settings.account.security.addPasswordTitle")}
      titleId="add-pw-title"
      closeLabel={t("settings.account.security.addModal.close")}
      panelClassName="apm"
    >
      <p className="apm-steps" aria-hidden="true">{stepLabel}</p>
      {/* Announces each step change to screen readers. */}
      <p className="apm-sr" role="status" aria-live="polite">
        {`${stepLabel}: ${stepName}`}
      </p>

      {step === 1 ? (
        <section className="apm-step" aria-labelledby="add-pw-step1">
          <h4 id="add-pw-step1" className="apm-step__title" tabIndex={-1} ref={step1HeadingRef}>
            {t("settings.account.security.addModal.verifyTitle")}
          </h4>
          {notice ? <p className="apm-notice" role="alert">{notice}</p> : null}
          <p className="apm-text">{t("settings.account.security.addModal.verifyBody")}</p>

          {verifying ? (
            <p className="apm-status" role="status">{t("settings.account.security.addModal.verifying")}</p>
          ) : verifyError ? (
            <div className="apm-error" role="alert">
              <p>{verifyError}</p>
              <button type="button" className="set-btn set-btn--ghost" onClick={retry}>
                {t("settings.account.security.addModal.retry")}
              </button>
            </div>
          ) : (
            <GoogleSignInButton
              key={googleKey}
              showDivider={false}
              text="continue_with"
              onCredential={handleCredential}
              onError={() => setVerifyError(t("settings.account.security.googleLoadError"))}
            />
          )}

          <div className="apm-actions">
            <button type="button" className="set-btn set-btn--ghost" onClick={onClose}>
              {t("common.cancel")}
            </button>
          </div>
        </section>
      ) : (
        <form className="apm-step" aria-labelledby="add-pw-step2" onSubmit={handleSubmit} noValidate>
          <h4 id="add-pw-step2" className="apm-step__title">
            {t("settings.account.security.addModal.passwordTitle")}
          </h4>

          <label className="set-field" htmlFor="add-pw-new">
            <span className="set-field__label">{t("settings.account.security.newPassword")}</span>
            <PasswordField
              ref={newPasswordRef}
              id="add-pw-new"
              autoComplete="new-password"
              value={newPassword}
              disabled={submitting}
              placeholder={t("settings.account.security.newPasswordPlaceholder")}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setSubmitError("");
              }}
              aria-describedby="add-pw-rules"
              aria-invalid={newPassword.length > 0 && problems.length > 0 ? "true" : undefined}
            />
          </label>

          <ul className="apm-rules" id="add-pw-rules" aria-live="polite">
            {problems.length === 0 && newPassword.length > 0 ? (
              <li className="is-met">✓ {t("password.ok")}</li>
            ) : (
              (newPassword.length > 0 ? problems : passwordProblems({ password: "" })).map((rule) => (
                <li key={rule} className={newPassword.length > 0 ? "is-open" : ""}>
                  • {t(`password.${rule}`)}
                </li>
              ))
            )}
          </ul>

          <label className="set-field" htmlFor="add-pw-confirm">
            <span className="set-field__label">{t("settings.account.security.confirmPassword")}</span>
            <PasswordField
              id="add-pw-confirm"
              autoComplete="new-password"
              value={confirmPassword}
              disabled={submitting}
              placeholder={t("settings.account.security.confirmPasswordPlaceholder")}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setSubmitError("");
              }}
              aria-describedby="add-pw-match"
              aria-invalid={mismatch ? "true" : undefined}
            />
          </label>
          <p id="add-pw-match" className={`apm-match${mismatch ? " is-open" : matches ? " is-met" : ""}`} aria-live="polite">
            {mismatch ? t("settings.account.security.mismatch") : matches ? `✓ ${t("password.match")}` : ""}
          </p>

          {submitError ? <p className="apm-error" role="alert">{submitError}</p> : null}

          <div className="apm-actions">
            <button type="button" className="set-btn set-btn--ghost" onClick={onClose} disabled={submitting}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="set-btn set-btn--primary" disabled={!canSubmit}>
              {submitting ? t("settings.account.security.saving") : t("settings.account.security.save")}
            </button>
          </div>
        </form>
      )}
    </AppModal>
  );
}

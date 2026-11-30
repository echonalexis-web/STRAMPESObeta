import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FcGoogle } from "react-icons/fc";
import GoogleSignInButton from "./GoogleSignInButton";
import TermsConsentModal from "./TermsConsentModal";

/**
 * Google sign-up that asks for Terms and Conditions consent FIRST.
 *
 * Google's own button is a cross-origin iframe, so a click on it cannot be
 * intercepted to show something before its popup. Instead this renders our
 * own "Sign up with Google" button. It opens the terms dialog; only after
 * "I agree" does the dialog show Google's real button, so the Google popup
 * can only open once the user has agreed.
 *
 * `onCredential(credential)` gets the Google ID token, exactly like
 * GoogleSignInButton. Callers send `acceptTerms: true` with it so the server
 * records the acceptance (see authController.googleAuth).
 */
export default function GoogleTermsButton({ onCredential, onError, text = "signup_with", disabled = false, extraPoints = [] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);

  // Same switch GoogleSignInButton uses: no client id, no Google at all.
  if (!import.meta.env.VITE_GOOGLE_CLIENT_ID) return null;

  const close = () => {
    setOpen(false);
    setAgreed(false);
  };

  const handleCredential = (credential) => {
    close();
    onCredential?.(credential);
  };

  const label = text === "signup_with" ? t("termsConsent.signUpWithGoogle") : t("termsConsent.continueWithGoogle");

  return (
    <div className="google-signin">
      <div className="google-signin__divider"><span>or</span></div>
      <button
        type="button"
        className="google-terms-trigger"
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-haspopup="dialog"
      >
        <FcGoogle aria-hidden="true" focusable="false" className="google-terms-trigger__logo" />
        <span>{label}</span>
      </button>

      <TermsConsentModal
        open={open}
        agreed={agreed}
        extraPoints={extraPoints}
        onAgree={() => setAgreed(true)}
        onCancel={close}
      >
        <p className="terms-google-next">{t("termsConsent.googleNext")}</p>
        <GoogleSignInButton
          onCredential={handleCredential}
          onError={onError}
          text={text}
          fullWidth
          showDivider={false}
        />
      </TermsConsentModal>
    </div>
  );
}

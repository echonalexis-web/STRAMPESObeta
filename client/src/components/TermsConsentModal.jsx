import { useRef } from "react";
import { useTranslation, Trans } from "react-i18next";
import { FaShieldAlt } from "react-icons/fa";
import { useModalA11y } from "../hooks/useModalA11y";
import "../styles/terms.css";

const POINTS = ["accurate", "respect", "data", "oneAccount"];

/**
 * "I have read and agree to the Terms and Conditions" dialog shown before an
 * account is created (employer form submit, and every Google sign-up button).
 *
 * Esc, the Cancel button and a backdrop click all count as Cancel. Focus is
 * trapped inside and returns to the trigger on close (useModalA11y).
 *
 * @param {boolean} open
 * @param {() => void} onAgree
 * @param {() => void} onCancel
 * @param {string[]} [extraPoints] more termsConsent.points.* keys, e.g. "employerAdult"
 *                             (agreeing then also confirms that statement)
 * @param {boolean} [agreed]   once true, `children` replace the Agree button
 *                             (used to reveal the Google button after agreeing)
 * @param {import("react").ReactNode} [children]
 */
export default function TermsConsentModal({ open, onAgree, onCancel, agreed = false, extraPoints = [], children = null }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  useModalA11y(open, onCancel, dialogRef);

  if (!open) return null;

  return (
    <div
      className="terms-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className="terms-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-consent-title"
        aria-describedby="terms-consent-intro"
      >
        <div className="terms-head">
          <span className="terms-icon" aria-hidden="true"><FaShieldAlt /></span>
          <div>
            <h2 id="terms-consent-title">{t("termsConsent.title")}</h2>
            <p id="terms-consent-intro">{t("termsConsent.intro")}</p>
          </div>
        </div>

        <ul className="terms-list">
          {[...POINTS, ...extraPoints].map((key) => (
            <li key={key}>
              <span>{t(`termsConsent.points.${key}`)}</span>
            </li>
          ))}
        </ul>

        <p className="terms-readfull">
          {/* Open in a new tab so reading them does not lose the form. */}
          <Trans
            i18nKey="termsConsent.readFull"
            components={{
              terms: <a href="/terms" target="_blank" rel="noopener noreferrer" />,
              privacy: <a href="/privacy" target="_blank" rel="noopener noreferrer" />,
            }}
          />
        </p>

        {agreed ? (
          <div className="terms-next">
            <p className="terms-accepted" role="status">{t("termsConsent.accepted")}</p>
            {children}
            <button type="button" className="terms-cancel" onClick={onCancel}>
              {t("termsConsent.cancel")}
            </button>
          </div>
        ) : (
          <div className="terms-actions">
            <button type="button" className="terms-cancel" onClick={onCancel}>
              {t("termsConsent.cancel")}
            </button>
            <button type="button" className="terms-accept" onClick={onAgree}>
              {t("termsConsent.agree")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

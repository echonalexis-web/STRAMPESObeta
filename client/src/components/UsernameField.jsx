import { useId } from "react";
import { useTranslation } from "react-i18next";
import { FaAt } from "react-icons/fa";
import InfoPopover from "./InfoPopover";
import { usernameRuleResults, USERNAME_MAX, USERNAME_RULE_IDS } from "../utils/usernameRules";
import "../styles/username-field.css";

// Registration username input with an info popover (the rules reference), one
// live status line, an availability check and a "Suggest another" button.
//
// @param {object} props.field - result of useUsernameField().
// @param {string} [props.serverError] - field-level error from the register call.
// @param {() => void} [props.onInput] - called on each manual edit (clears serverError).
export default function UsernameField({
  field,
  label,
  placeholder,
  required = false,
  disabled = false,
  serverError = "",
  onInput,
  hint,
}) {
  const { t } = useTranslation();
  const uid = useId();
  const inputId = `username-${uid}`;
  const statusId = `${inputId}-status`;
  const hintId = `${inputId}-hint`;

  const rules = usernameRuleResults(field.value);
  const firstFailing = rules.find((r) => r.ok === false);
  const { status } = field.availability;

  // One line, only what is wrong right now (or that all is well).
  let kind = "none";
  let text = "";
  if (serverError) {
    kind = "bad";
    text = serverError;
  } else if (firstFailing) {
    kind = "bad";
    text = t(`register.usernameRule.${firstFailing.id}`);
  } else if (field.value.trim()) {
    if (status === "unavailable") {
      kind = "bad";
      text = t("register.usernameTaken");
    } else if (status === "checking") {
      kind = "neutral";
      text = t("register.usernameChecking");
    } else if (status === "available") {
      kind = "good";
      text = t("register.usernameGoodAvailable");
    } else {
      kind = "good";
      text = t("register.usernameLooksGood");
    }
  }
  const invalid = kind === "bad";
  // "Suggested from your name" only while a suggestion is what fills the field.
  const helper = !field.touched && field.value ? t("register.usernameSuggestHint") : hint;

  return (
    <div className="form-group uf">
      <div className="uf-labelrow">
        <label htmlFor={inputId}>{label}</label>
        <InfoPopover label={t("register.usernameRulesButton")} title={t("register.usernameRulesTitle")}>
          <ul className="ip-list">
            {USERNAME_RULE_IDS.map((id) => (
              <li key={id}>{t(`register.usernameRule.${id}`)}</li>
            ))}
          </ul>
        </InfoPopover>
      </div>
      <div className="uf-row">
        <div className="auth-input-wrap uf-input">
          <FaAt className="auth-input-icon" aria-hidden="true" />
          <input
            id={inputId}
            type="text"
            name="username"
            placeholder={placeholder}
            required={required}
            value={field.value}
            onChange={(e) => {
              field.setValue(e.target.value);
              if (onInput) onInput();
            }}
            disabled={disabled}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={USERNAME_MAX}
            aria-invalid={invalid ? "true" : "false"}
            aria-describedby={helper ? `${statusId} ${hintId}` : statusId}
          />
        </div>
        {field.canSuggest && (
          <button type="button" className="uf-suggest" onClick={field.suggestNext} disabled={disabled}>
            {t("register.usernameSuggest")}
          </button>
        )}
      </div>

      <span id={statusId} className={`uf-status uf-${kind}`} role="status" aria-live="polite">
        {text && (
          <>
            <span aria-hidden="true">{kind === "bad" ? "✗" : kind === "good" ? "✓" : "…"}</span> {text}
          </>
        )}
      </span>
      {helper && (
        <span id={hintId} className="su-hint">
          {helper}
        </span>
      )}
    </div>
  );
}

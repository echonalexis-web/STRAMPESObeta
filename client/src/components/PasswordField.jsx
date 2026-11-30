import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import "../styles/password-field.css";

/**
 * A password input with its own show/hide (eye) toggle. Every password field
 * in the app uses this so the toggle behaves and reads the same everywhere.
 *
 * All input props (id, name, value, onChange, autoComplete, aria-*, required…)
 * pass straight through to the <input>. `ref` reaches the <input> too.
 *
 * Styling: by default it uses its own `.pwf` classes. Pages that already had
 * a styled toggle pass their existing class names so they look unchanged:
 *   wrapperClassName  class(es) for the wrapping <div>   (default "pwf")
 *   toggleClassName   class(es) for the toggle <button>  (default "pwf__toggle")
 *   leadingIcon       optional decorative element placed before the input
 */
export default function PasswordField({
  ref,
  wrapperClassName = "pwf",
  toggleClassName = "pwf__toggle",
  leadingIcon = null,
  disabled = false,
  className = "",
  showLabel,
  hideLabel,
  ...inputProps
}) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const label = visible ? hideLabel || t("passwordField.hide") : showLabel || t("passwordField.show");

  return (
    <div className={`${wrapperClassName} pwf-root`.trim()}>
      {leadingIcon}
      <input
        ref={ref}
        {...inputProps}
        className={`${className} pwf__input`.trim()}
        type={visible ? "text" : "password"}
        disabled={disabled}
        // Browsers must not autocapitalize or autocorrect a visible password.
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <button
        type="button"
        className={toggleClassName}
        // Keep focus (and the caret) in the input when the toggle is clicked.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
        aria-label={label}
        aria-pressed={visible}
        aria-controls={inputProps.id}
        disabled={disabled}
      >
        {visible ? <FaEyeSlash aria-hidden="true" focusable="false" /> : <FaEye aria-hidden="true" focusable="false" />}
      </button>
    </div>
  );
}

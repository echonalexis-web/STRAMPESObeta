import { FieldError } from "../FormField";
import { listOf, useNsrpT } from "./helpers";
import "../../styles/nsrp-fields.css";

// Building blocks shared by the NSRP Form 1 Rev 3 sections. Each section is
// controlled: the page owns the value and the error map, so onboarding and Edit
// profile render the same markup.

// Group of controls inside a fieldset + legend. The fieldset id is the error
// field name, so focusFirstInvalid lands on it (tabIndex -1 while it is invalid).
export function NsrpFieldset({ id, legend, hint, error, className = "", onFocus, children }) {
  const hintId = hint ? `${id}-hint` : null;
  const describedBy = [error ? `${id}-error` : null, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset
      id={id}
      className={`nsrp-fieldset ${error ? "nsrp-fieldset--invalid" : ""} ${className}`.replace(/\s+/g, " ").trim()}
      aria-invalid={error ? "true" : undefined}
      aria-describedby={describedBy}
      tabIndex={error ? -1 : undefined}
      onFocus={onFocus}
    >
      <legend className="nsrp-legend">{legend}</legend>
      {hint ? <p className="nsrp-hint" id={hintId}>{hint}</p> : null}
      {children}
      <FieldError id={id} error={error} />
    </fieldset>
  );
}

// One checkbox per option, in the order given (Rev 3 order, never sorted).
export function NsrpCheckboxList({ name, options, selected, onToggle, isDisabled }) {
  const chosen = listOf(selected);
  return (
    <div className="nsrp-options">
      {options.map((option) => {
        const checked = chosen.includes(option);
        const disabled = typeof isDisabled === "function" ? isDisabled(option, checked) : false;
        return (
          <label key={option} className={`nsrp-check${disabled ? " nsrp-check--disabled" : ""}`}>
            <input
              type="checkbox"
              name={name}
              value={option}
              checked={checked}
              disabled={disabled}
              onChange={() => onToggle(option)}
            />
            <span>{option}</span>
          </label>
        );
      })}
    </div>
  );
}

// Label + input + inline error. `name` is both the error field name and the input id.
export function NsrpTextField({ name, label, value, onChange, onBlur, error, maxLength = 100, disabled = false, required = false, type = "text" }) {
  return (
    <div className="nsrp-text">
      <label className="nsrp-text__label" htmlFor={name}>
        {label}
        {required ? <span className="ds-field__required" aria-hidden="true">*</span> : null}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        className="nsrp-input"
        value={value || ""}
        maxLength={maxLength}
        disabled={disabled}
        aria-required={required ? "true" : undefined}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
      <FieldError id={name} error={error} />
    </div>
  );
}

// Yes / No pill pair for an optional-until-answered question (value null = not answered).
// Used on the Edit profile page, whose other yes/no questions are pill buttons too.
export function YesNoPills({ value, onChange, disabled = false, t: tProp }) {
  const t = useNsrpT(tProp);
  return (
    <div className="pill-row">
      {[[true, t("nsrp.yes")], [false, t("nsrp.no")]].map(([answer, label]) => (
        <button
          key={label}
          type="button"
          aria-pressed={value === answer}
          className={`pill-btn ${value === answer ? "active" : ""}`}
          disabled={disabled}
          onClick={() => onChange(answer)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

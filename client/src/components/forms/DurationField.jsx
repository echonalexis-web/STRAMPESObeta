import { useState } from "react";
import PropTypes from "prop-types";
import { useTranslation } from "react-i18next";
import { FieldError } from "../FormField";
import { messageFor } from "../../utils/formErrors";
import { DURATION_UNITS, durationError } from "../../utils/duration";
import "../../styles/forms-shared.css";

// "How long?": a whole number (1 to 99) joined to a unit select, in one row.
// The value is { value, unit }; save it with serializeDuration() from utils/duration.js.
// Errors come from the parent (`error`) or, after the number field loses focus, from durationError().
export default function DurationField({ id, label, value, onChange, error, required = false, disabled = false, helperText, legacyText }) {
  const { t } = useTranslation();
  const [touched, setTouched] = useState(false);

  const unit = DURATION_UNITS.includes(value?.unit) ? value.unit : "months";
  const number = value?.value == null ? "" : String(value.value);

  let localMessage = "";
  if (touched && !disabled) {
    const code = durationError({ value: number, unit });
    if (code === "invalid") localMessage = t("forms.duration.invalid");
    else if (code === "required" && required) localMessage = t("forms.duration.required");
  }
  const message = messageFor(error, t) || localMessage;

  const labelId = `${id}-label`;
  const unitId = `${id}-unit`;
  const helperId = `${id}-helper`;
  const legacyId = `${id}-legacy`;
  const describedBy = [message ? `${id}-error` : null, legacyText ? legacyId : null, helperText ? helperId : null]
    .filter(Boolean)
    .join(" ") || undefined;

  const emit = (nextNumber, nextUnit) => onChange({ value: nextNumber, unit: nextUnit });

  return (
    <div className={`duration-field${message ? " duration-field--invalid" : ""}`}>
      <label className="duration-field__label" id={labelId} htmlFor={id}>
        {label}
        {required ? <span className="ds-field__required" aria-hidden="true">*</span> : null}
      </label>
      <div className="duration-field__group" role="group" aria-labelledby={labelId}>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className="duration-field__number"
          value={number}
          disabled={disabled}
          aria-required={required ? "true" : undefined}
          aria-invalid={message ? "true" : undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            setTouched(false);
            emit(event.target.value.replace(/\D/g, "").slice(0, 2), unit);
          }}
          onBlur={() => setTouched(true)}
        />
        <select
          id={unitId}
          className="duration-field__unit"
          aria-label={t("forms.duration.unitLabel")}
          value={unit}
          disabled={disabled}
          onChange={(event) => emit(number, event.target.value)}
        >
          {DURATION_UNITS.map((option) => (
            <option key={option} value={option}>{t(`forms.duration.${option}`)}</option>
          ))}
        </select>
      </div>
      {legacyText ? <span className="forms-hint" id={legacyId}>{t("forms.duration.legacyHint", { text: legacyText })}</span> : null}
      {helperText ? <span className="forms-hint" id={helperId}>{helperText}</span> : null}
      <FieldError id={id} error={message} />
    </div>
  );
}

DurationField.propTypes = {
  id: PropTypes.string.isRequired,
  label: PropTypes.node.isRequired,
  value: PropTypes.shape({ value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), unit: PropTypes.string }),
  onChange: PropTypes.func.isRequired,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  required: PropTypes.bool,
  disabled: PropTypes.bool,
  helperText: PropTypes.node,
  legacyText: PropTypes.string,
};

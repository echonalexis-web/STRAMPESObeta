import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import MultiSelectDropdown from "./MultiSelectDropdown";
import "../styles/government-id-numbers.css";

// Saved keys stay exactly as before (User/JobseekerProfile: tin, sssGsisNo, pagibigNo, philhealthNo).
const GOVERNMENT_ID_NUMBER_FIELDS = [
  { key: "tin", label: "TIN" },
  { key: "sssGsisNo", label: "GSIS/SSS ID No." },
  { key: "pagibigNo", label: "Pag-IBIG No.", fieldLabel: "PAG-IBIG No." },
  { key: "philhealthNo", label: "PhilHealth No." },
];

const FADE_MS = 180;
const hasValue = (value) => String(value ?? "").trim() !== "";

/**
 * Body of the "Government ID Numbers" card: pick which IDs you have, then only those
 * number fields appear. The selection is not saved. It is the IDs that already have a
 * value plus the ones picked here and still empty.
 *
 * values: { tin, sssGsisNo, pagibigNo, philhealthNo }
 * onChange(key, value): sets one number ("" clears it)
 * variant: "profile" (Edit Profile markup) or "onboarding" (wizard markup)
 */
export default function GovernmentIdNumbersField({ values, onChange, disabled = false, variant = "profile" }) {
  const [picked, setPicked] = useState([]); // chosen here, may still be empty
  const [leaving, setLeaving] = useState([]); // fading out
  const [confirmKey, setConfirmKey] = useState(null); // asking "Remove … number?"
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const selected = useMemo(
    () => GOVERNMENT_ID_NUMBER_FIELDS.filter((f) => hasValue(values?.[f.key]) || picked.includes(f.key)).map((f) => f.key),
    [values, picked]
  );
  const shown = GOVERNMENT_ID_NUMBER_FIELDS.filter((f) => selected.includes(f.key) || leaving.includes(f.key));

  const fadeOut = (key) => {
    setLeaving((prev) => [...prev, key]);
    timers.current.push(setTimeout(() => setLeaving((prev) => prev.filter((k) => k !== key)), FADE_MS));
  };
  const deselect = (key) => {
    setPicked((prev) => prev.filter((k) => k !== key));
    setConfirmKey(null);
    fadeOut(key);
  };

  const toggle = (key) => {
    if (!selected.includes(key)) {
      setLeaving((prev) => prev.filter((k) => k !== key));
      setPicked((prev) => [...prev, key]);
      return;
    }
    if (hasValue(values?.[key])) {
      setConfirmKey(key); // a typed number: ask before clearing it
      return;
    }
    deselect(key);
  };

  const confirmRemove = () => {
    onChange(confirmKey, "");
    deselect(confirmKey);
  };

  const type = (key, value) => {
    // Emptying a field by typing must not make it vanish: keep it picked.
    setPicked((prev) => (prev.includes(key) ? prev : [...prev, key]));
    onChange(key, value);
  };

  const confirming = GOVERNMENT_ID_NUMBER_FIELDS.find((f) => f.key === confirmKey);
  const labelId = `gidn-label-${variant}`;
  const options = GOVERNMENT_ID_NUMBER_FIELDS.map((f) => ({ value: f.key, label: f.label }));

  const renderField = (field) => {
    const cls = `gidn-field ${leaving.includes(field.key) && !selected.includes(field.key) ? "is-leaving" : ""}`;
    const input = (props) => (
      <input
        type="text"
        value={values?.[field.key] || ""}
        onChange={(event) => type(field.key, event.target.value)}
        disabled={disabled}
        {...props}
      />
    );
    if (variant === "onboarding") {
      return (
        <label key={field.key} className={cls}>
          {field.fieldLabel || field.label} <span className="onboarding-optional">(optional)</span> {input()}
        </label>
      );
    }
    return (
      <div key={field.key} className={`profile-field ${cls}`}>
        <label htmlFor={field.key}>{field.fieldLabel || field.label} (optional)</label>
        {input({ id: field.key, name: field.key })}
      </div>
    );
  };

  return (
    <div className="gidn">
      <div className={variant === "profile" ? "profile-field" : "gidn-picker"}>
        <label id={labelId} htmlFor={`gidn-trigger-${variant}`}>
          Which IDs do you have? {variant === "onboarding" ? <span className="onboarding-optional">(optional)</span> : "(optional)"}
        </label>
        <MultiSelectDropdown
          id={`gidn-trigger-${variant}`}
          labelledBy={labelId}
          options={options}
          selected={selected}
          onToggle={toggle}
          placeholder="Select your IDs"
          disabled={disabled}
          variant={variant}
        />
      </div>

      {confirming && (
        <div className="gidn-confirm" role="alertdialog" aria-label={`Remove ${confirming.label} number?`}>
          <span>Remove {confirming.label} number?</span>
          <button type="button" className="gidn-confirm__yes" onClick={confirmRemove}>Remove</button>
          <button type="button" className="gidn-confirm__no" onClick={() => setConfirmKey(null)}>Keep</button>
        </div>
      )}

      {shown.length > 0 && (
        <div className={variant === "onboarding" ? "onboarding-field-grid gidn-grid" : "profile-field-grid gidn-grid"}>
          {shown.map(renderField)}
        </div>
      )}
    </div>
  );
}

GovernmentIdNumbersField.propTypes = {
  values: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  variant: PropTypes.oneOf(["profile", "onboarding"]),
};

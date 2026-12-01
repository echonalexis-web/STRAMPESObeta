import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { FieldError } from "./FormField";
import "../styles/textarea-field.css";

// Multi-line text field used for "About you" and "Company description": label,
// auto-growing textarea (about 120px up to 280px, then it scrolls), a character
// counter, and an error slot. One component so every place looks and behaves the same.
//
// @param {string} props.id        also the field name used by focus-first-invalid
// @param {number} [props.maxLength] default 500, matching the server limit
// @param {string|object} [props.error] message or error entry (as FieldError takes)
// @param {(event) => void} props.onChange  receives the change event (name + value)
const MAX_HEIGHT = 280;
const NEAR_RATIO = 0.9;

export default function TextAreaField({
  id,
  name = id,
  label,
  value,
  onChange,
  maxLength = 500,
  placeholder,
  required = false,
  disabled = false,
  error,
  labelClassName = "",
}) {
  const { t } = useTranslation();
  const ref = useRef(null);
  const length = value.length;
  const state = length >= maxLength ? "limit" : length >= maxLength * NEAR_RATIO ? "near" : "ok";

  // Grow with the content, then scroll. Runs before paint, so there is no jump.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const next = Math.min(el.scrollHeight, MAX_HEIGHT);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? "auto" : "hidden";
  }, [value]);

  const counterId = `${id}-count`;
  const describedBy = [error ? `${id}-error` : null, counterId].filter(Boolean).join(" ");

  return (
    <div className="ta-field">
      <label htmlFor={id} className={labelClassName}>
        {label}
        {required ? " *" : ""}
      </label>
      <textarea
        ref={ref}
        id={id}
        name={name}
        className="ta"
        rows={4}
        value={value}
        onChange={onChange}
        maxLength={maxLength}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={describedBy}
      />
      <div className="ta-foot">
        <div className="ta-error">
          <FieldError id={id} error={error} />
        </div>
        <span id={counterId} className={`ta-count ta-count--${state}`}>
          {t("textArea.counter", { count: length, max: maxLength })}
        </span>
      </div>
      {/* Announced only when the state changes (near / at the limit), not on every keystroke. */}
      <span className="ta-sr" role="status" aria-live="polite">
        {state === "near" ? t("textArea.nearLimit") : state === "limit" ? t("textArea.limitReached") : ""}
      </span>
    </div>
  );
}

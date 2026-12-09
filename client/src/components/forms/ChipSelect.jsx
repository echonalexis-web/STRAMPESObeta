import { useRef, useState } from "react";
import PropTypes from "prop-types";
import { useTranslation } from "react-i18next";
import { FaChevronDown } from "react-icons/fa";
import { FieldError } from "../FormField";
import "../../styles/forms-shared.css";

// A foldable group of toggle pills (21st Century Skills, Technical skills).
//   header   one button: title, helper text, count badge, chevron. The whole row toggles.
//   folded   removable chips for what is chosen, or "None chosen yet".
//   open     every option as a pill; at `max` the unchosen pills are disabled.
//   children rendered under the pills and kept visible while folded (the "Others" text input).
// Saved values that are not in `options` (an option renamed since) still show, as chips and as chosen pills,
// and can be removed: saved data is never hidden.
// `autoCollapseWhenMet` folds the section once, the first time the count reaches `min` (or `max` without a
// `min`), unless the person already used the header. Expanded state can be controlled (`expanded`).
export default function ChipSelect({
  id,
  title,
  helperText,
  options,
  selected,
  onChange,
  max,
  min,
  required = false,
  disabled = false,
  badgeFormat = "selected",
  expanded: expandedProp,
  defaultExpanded,
  onExpandedChange,
  autoCollapseWhenMet = false,
  error,
  maxReachedHint,
  children,
  labelFor,
}) {
  const { t } = useTranslation();
  const chosen = Array.isArray(selected) ? selected : [];
  const threshold = min ?? max;

  const [innerExpanded, setInnerExpanded] = useState(() => {
    if (defaultExpanded !== undefined) return defaultExpanded;
    if (autoCollapseWhenMet && threshold != null) return chosen.length < threshold;
    return chosen.length > 0;
  });
  const expanded = expandedProp !== undefined ? expandedProp : innerExpanded;

  const touchedByUser = useRef(false);
  const autoCollapsed = useRef(false);
  const toggleRef = useRef(null);

  const setExpanded = (next) => {
    setInnerExpanded(next);
    onExpandedChange?.(next);
  };

  const label = (option) => (labelFor ? labelFor(option) : option);
  const legacy = chosen.filter((value) => !options.includes(value));
  const pills = [...options, ...legacy];
  const atMax = max != null && chosen.length >= max;

  const toggleHeader = () => {
    touchedByUser.current = true;
    setExpanded(!expanded);
  };

  const toggleOption = (option) => {
    if (chosen.includes(option)) {
      onChange(chosen.filter((value) => value !== option));
      return;
    }
    if (atMax) return;
    const next = [...chosen, option];
    onChange(next);
    if (
      autoCollapseWhenMet &&
      threshold != null &&
      expanded &&
      !touchedByUser.current &&
      !autoCollapsed.current &&
      chosen.length < threshold &&
      next.length >= threshold
    ) {
      autoCollapsed.current = true;
      setExpanded(false);
      // The pill that was just pressed leaves the page; keep keyboard focus somewhere sensible.
      toggleRef.current?.focus();
    }
  };

  const removeChip = (value) => onChange(chosen.filter((item) => item !== value));

  const badge =
    badgeFormat === "of" && max != null
      ? t("forms.chips.badgeOf", { count: chosen.length, max })
      : t("forms.chips.badgeSelected", { count: chosen.length });

  const titleId = `${id}-title`;
  const panelId = `${id}-panel`;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  return (
    <div
      id={id}
      role="group"
      aria-labelledby={titleId}
      aria-invalid={error ? "true" : undefined}
      aria-describedby={error ? errorId : undefined}
      tabIndex={error ? -1 : undefined}
      className={`chip-select${expanded ? " is-open" : ""}${error ? " chip-select--invalid" : ""}`}
    >
      <button
        type="button"
        id={`${id}-toggle`}
        ref={toggleRef}
        className="chip-select__head"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={toggleHeader}
      >
        <span className="chip-select__text">
          <span className="chip-select__title" id={titleId}>
            {title}
            {required ? <span className="ds-field__required" aria-hidden="true">*</span> : null}
          </span>
          {helperText ? <span className="chip-select__helper">{helperText}</span> : null}
        </span>
        <span className="chip-select__badge">{badge}</span>
        <FaChevronDown className="chip-select__chevron" aria-hidden="true" />
      </button>

      {!expanded ? (
        chosen.length === 0 ? (
          <p className="chip-select__none">{t("forms.chips.none")}</p>
        ) : (
          <ul className="chip-select__chips">
            {chosen.map((value) => (
              <li key={value}>
                <button
                  type="button"
                  className="chip-select__chip"
                  aria-label={t("forms.chips.remove", { label: label(value) })}
                  disabled={disabled}
                  onClick={() => removeChip(value)}
                >
                  <span>{label(value)}</span>
                  <svg className="chip-select__chip-x" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
                    <path d="M2 2l8 8M10 2 2 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {/* Always mounted so the height can animate; hidden from keyboard and screen readers while folded. */}
      <div id={panelId} className="chip-select__panel" aria-hidden={expanded ? undefined : "true"} inert={!expanded}>
        <div className="chip-select__panel-inner">
          <div className="chip-select__pills">
            {pills.map((option) => {
              const on = chosen.includes(option);
              return (
                <button
                  key={option}
                  type="button"
                  className={`chip-select__pill${on ? " is-on" : ""}`}
                  aria-pressed={on}
                  disabled={disabled || (atMax && !on)}
                  aria-describedby={atMax && maxReachedHint ? hintId : undefined}
                  onClick={() => toggleOption(option)}
                >
                  {label(option)}
                </button>
              );
            })}
          </div>
          <p className="chip-select__max-hint" id={hintId} aria-live="polite">
            {atMax && maxReachedHint ? maxReachedHint : ""}
          </p>
        </div>
      </div>

      {children}
      <FieldError id={id} error={error} />
    </div>
  );
}

ChipSelect.propTypes = {
  id: PropTypes.string.isRequired,
  title: PropTypes.node.isRequired,
  helperText: PropTypes.node,
  options: PropTypes.arrayOf(PropTypes.string).isRequired,
  selected: PropTypes.arrayOf(PropTypes.string),
  onChange: PropTypes.func.isRequired,
  max: PropTypes.number,
  min: PropTypes.number,
  required: PropTypes.bool,
  disabled: PropTypes.bool,
  badgeFormat: PropTypes.oneOf(["of", "selected"]),
  expanded: PropTypes.bool,
  defaultExpanded: PropTypes.bool,
  onExpandedChange: PropTypes.func,
  autoCollapseWhenMet: PropTypes.bool,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  maxReachedHint: PropTypes.string,
  children: PropTypes.node,
  labelFor: PropTypes.func,
};

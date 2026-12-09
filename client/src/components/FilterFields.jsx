import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FaSlidersH, FaCheck } from "react-icons/fa";
import { SALARY_CHIPS, cleanSalaryInput, salaryValue, isSalaryRangeInvalid, activeSalaryChip, salarySummaryParts } from "../utils/salaryRange";

const SORT_OPTIONS = [
  { value: "", key: "best" },
  { value: "newest", key: "newest" },
  { value: "salary", key: "salary" },
];

const formatPeso = (value) => `₱${Number(value).toLocaleString("en-PH")}`;

/* ─── Typed salary range: Min / Max boxes plus common-range chips ─── */
// `radios`: the chips are one radiogroup (role="radio", aria-checked, a check on the chosen one) instead
// of toggle buttons. Used by the phone sheet; the inline panel keeps its toggle buttons.
function SalaryRangeSetter({ min, max, onChange, minRef, radios = false }) {
  const { t } = useTranslation();
  const labelId = useId();
  const chipsLabelId = useId();
  const errorId = useId();
  const lo = salaryValue(min);
  const hi = salaryValue(max);
  const invalid = isSalaryRangeInvalid(lo, hi);
  const pressed = activeSalaryChip(lo, hi);
  const parts = salarySummaryParts(lo, hi);
  const summary = parts.kind === "any"
    ? t("jobBoard.filters.summary.any")
    : parts.kind === "from"
      ? t("jobBoard.filters.summary.from", { min: formatPeso(parts.min) })
      : parts.kind === "upTo"
        ? t("jobBoard.filters.summary.upTo", { max: formatPeso(parts.max) })
        : t("jobBoard.filters.summary.between", { min: formatPeso(parts.min), max: formatPeso(parts.max) });

  const box = (value, which, ariaKey, placeholderKey, ref) => (
    <span className={`jsf-money ${invalid ? "is-invalid" : ""}`}>
      <span className="jsf-money__sign" aria-hidden="true">₱</span>
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={7}
        className="jsf-money__input"
        placeholder={t(placeholderKey)}
        aria-label={t(ariaKey)}
        aria-invalid={invalid ? "true" : undefined}
        aria-describedby={invalid ? errorId : undefined}
        value={value}
        onChange={(e) => onChange(
          which === "min" ? cleanSalaryInput(e.target.value) : lo,
          which === "max" ? cleanSalaryInput(e.target.value) : hi,
        )}
      />
    </span>
  );

  return (
    <>
      <div className="jsf-field jsf-field--salary">
        <div className="jsf-label-row">
          <span className="jsf-label" id={labelId}>{t("jobBoard.filters.salary")}</span>
          <span className="jsf-salary-summary">{summary}</span>
        </div>
        <div className="jsf-salary-boxes" role="group" aria-labelledby={labelId}>
          {box(lo, "min", "jobBoard.filters.minAria", "jobBoard.filters.min", minRef)}
          <span className="jsf-salary-to">{t("jobBoard.filters.to")}</span>
          {box(hi, "max", "jobBoard.filters.maxAria", "jobBoard.filters.max")}
        </div>
        {invalid && (
          <p className="ds-field__error jsf-salary-error" id={errorId} role="alert">
            {t("jobBoard.filters.salaryInvalid")}
          </p>
        )}
      </div>

      <div className="jsf-ranges" role={radios ? "radiogroup" : "group"} aria-labelledby={chipsLabelId}>
        <span className="jsf-ranges__label" id={chipsLabelId}>{t("jobBoard.filters.ranges.title")}</span>
        <div className="jsf-ranges__chips">
          {SALARY_CHIPS.map((chip) => {
            const on = pressed === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                className={`jsf-chip ${on ? "is-pressed" : ""}`}
                {...(radios ? { role: "radio", "aria-checked": on } : { "aria-pressed": on })}
                onClick={() => onChange(chip.min, chip.max, { immediate: true })}
              >
                {radios && on && <FaCheck aria-hidden="true" className="jsf-chip__check" />}
                {t(`jobBoard.filters.ranges.${chip.id}`)}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

/* ─── The "only jobs where I meet every must-have" checkbox ─── */
export function MustHavesField({ checked, onChange, className = "must-haves-switch" }) {
  const { t } = useTranslation();
  return (
    <label className={className}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{t("jobBoard.filters.mustHaves")}</span>
    </label>
  );
}

/* ─── The refinement fields: location, job type, sort, industries, salary ─── */
// One markup for both places they live: the inline panel (variant "inline") and the phone sheet
// (variant "sheet"). `onChange` is for typing (the page may debounce it), `onCommit` for a change that
// applies at once (selects, chips, a picked suggestion). In the sheet both just edit a draft.
export default function FilterFields({
  filters,
  onChange,
  onCommit,
  locations,
  jobTypes,
  visitor = false,
  minRef,
  onOpenIndustries,
  selectedIndustries,
  variant = "inline",
}) {
  const { t } = useTranslation();
  const sheet = variant === "sheet";
  const ids = { location: useId(), jobType: useId(), sort: useId(), industriesLabel: useId(), industriesBtn: useId() };
  const [locationQuery, setLocationQuery] = useState(filters.location || "");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const locationRef = useRef(null);

  // Keep the location box in sync when the filters are reset from outside (adjusted while rendering).
  const appliedLocation = filters.location || "";
  const [seenLocation, setSeenLocation] = useState(appliedLocation);
  if (appliedLocation !== seenLocation) {
    setSeenLocation(appliedLocation);
    setLocationQuery(appliedLocation);
  }

  const suggestions = useMemo(() => {
    if (!locationQuery.trim()) return [];
    const query = locationQuery.toLowerCase();
    return locations.filter((loc) => loc.toLowerCase().includes(query)).slice(0, 8);
  }, [locationQuery, locations]);

  // Close suggestions on outside click.
  useEffect(() => {
    const handleClick = (e) => {
      if (locationRef.current && !locationRef.current.contains(e.target)) setShowSuggestions(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleLocationChange = (e) => {
    const val = e.target.value;
    setLocationQuery(val);
    onChange({ ...filters, location: val });
    setShowSuggestions(true);
  };
  const pickLocation = (loc) => {
    setLocationQuery(loc);
    setShowSuggestions(false);
    onCommit({ ...filters, location: loc });
  };
  // Esc dismisses the suggestions first; with none showing it goes on to close the panel or sheet.
  const handleLocationKey = (e) => {
    if (e.key === "Escape" && showSuggestions && suggestions.length > 0) {
      e.stopPropagation();
      setShowSuggestions(false);
    }
  };

  return (
    <div className="jsf-grid">
      <div className="jsf-field jsf-field--location" ref={locationRef} onKeyDown={handleLocationKey}>
        <label className="jsf-label" htmlFor={ids.location}>{t("jobBoard.filters.location")}</label>
        <div className="filter-location-wrapper">
          <input
            id={ids.location}
            type="text"
            name="location"
            className="ds-input filter-input filter-location"
            placeholder={t("jobBoard.filters.locationPlaceholder")}
            value={locationQuery}
            onChange={handleLocationChange}
            onFocus={() => locationQuery.trim() && setShowSuggestions(true)}
          />
          {showSuggestions && suggestions.length > 0 && (
            <ul className="location-suggestions">
              {suggestions.map((loc) => (
                <li key={loc} onMouseDown={() => pickLocation(loc)}>
                  {loc}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="jsf-field jsf-field--jobtype">
        <label className="jsf-label" htmlFor={ids.jobType}>{t("jobBoard.filters.jobType")}</label>
        <select
          id={ids.jobType}
          name="jobType"
          className="ds-input filter-select"
          value={filters.jobType || ""}
          onChange={(e) => onCommit({ ...filters, jobType: e.target.value })}
        >
          <option value="">{t("jobBoard.filters.allJobTypes")}</option>
          {jobTypes.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </div>

      <div className="jsf-field jsf-field--sort">
        <label className="jsf-label" htmlFor={ids.sort}>{t("jobBoard.filters.sortBy")}</label>
        <select
          id={ids.sort}
          name="sortBy"
          className="ds-input filter-select"
          value={filters.sortBy || (visitor ? "newest" : "")}
          onChange={(e) => onCommit({ ...filters, sortBy: e.target.value })}
        >
          {(visitor ? SORT_OPTIONS.filter((opt) => opt.value) : SORT_OPTIONS).map((opt) => (
            <option key={opt.key} value={opt.value}>
              {t(`jobBoard.filters.sort.${opt.key}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="jsf-field jsf-field--industries">
        <span className="jsf-label" id={ids.industriesLabel}>{t("jobBoard.filters.industries")}</span>
        <button
          type="button"
          id={ids.industriesBtn}
          className="ds-btn ds-btn--secondary filter-industries-btn"
          aria-haspopup="dialog"
          aria-labelledby={`${ids.industriesLabel} ${ids.industriesBtn}`}
          onClick={onOpenIndustries}
        >
          <FaSlidersH aria-hidden="true" />
          <span>{t("jobBoard.industries.button")}</span>
          {sheet ? (
            <span className="filter-industries-btn__n">
              {selectedIndustries.length > 0
                ? t("jobBoard.filters.sheet.selectedCount", { count: selectedIndustries.length })
                : t("jobBoard.filters.sheet.anyIndustry")}
              <span aria-hidden="true"> ›</span>
            </span>
          ) : (
            selectedIndustries.length > 0 && (
              <span className="ds-badge ds-badge--gold jsf-count">
                {selectedIndustries.length}
                <span className="ds-sr-only"> {t("jobBoard.filters.selectedSr")}</span>
              </span>
            )
          )}
        </button>
      </div>

      <SalaryRangeSetter
        min={filters.salaryMin}
        max={filters.salaryMax}
        minRef={minRef}
        radios={sheet}
        onChange={(nextMin, nextMax, { immediate = false } = {}) => {
          const next = { ...filters, salaryMin: nextMin, salaryMax: nextMax };
          if (immediate) onCommit(next);
          else onChange(next);
        }}
      />
    </div>
  );
}

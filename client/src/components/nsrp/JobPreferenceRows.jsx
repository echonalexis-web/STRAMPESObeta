import { useState } from "react";
import PropTypes from "prop-types";
import { makeError } from "../../utils/formErrors";
import Autosuggest from "../Autosuggest";
import { listOf, useNsrpT } from "./helpers";
import { NsrpFieldset } from "./shared";

const MAX_OCCUPATIONS = 3;

const clean = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
const sameOccupation = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

// Rev 3 IV. Preferred occupations: one to three, first choice first. Each is typed or picked
// (Autosuggest). The industry is not chosen here (Step 2 covers industries); a row that was saved
// with an industry keeps it untouched (also while its occupation is cleared or retyped; only removing
// the row drops it), and a new row gets "". A duplicate (ignoring case and extra spaces) is emptied
// when its box loses focus, with a message. Rows keep their position; rows with neither field at the
// end are not emitted. With `validateOnBlur` (onboarding) leaving the box while every occupation is
// empty shows the "add at least one" error; Edit profile leaves it off so everything can be cleared.
//
// value: [{ occupation: string, industry: string }]  (length <= 3)
// occupationOptions: string[] supplied by the page (no fetching here)
export default function JobPreferenceRows({ value, onChange, errors, t: tProp, occupationOptions = [], disabled = false, validateOnBlur = false }) {
  const t = useNsrpT(tProp);
  const saved = listOf(value);
  const [slots, setSlots] = useState(() => Math.min(MAX_OCCUPATIONS, Math.max(1, saved.length)));
  const [duplicate, setDuplicate] = useState("");
  const [blurred, setBlurred] = useState(false);

  const count = Math.min(MAX_OCCUPATIONS, Math.max(1, slots, saved.length));
  const rows = Array.from({ length: count }, (_, i) => ({
    occupation: saved[i]?.occupation || "",
    industry: saved[i]?.industry || "",
  }));

  const emit = (next) => {
    const out = next.slice();
    while (out.length && !clean(out[out.length - 1].occupation) && !clean(out[out.length - 1].industry)) out.pop();
    onChange(out);
  };

  const update = (index, text) => {
    setDuplicate("");
    setBlurred(false);
    emit(rows.map((row, i) => (i === index ? { ...row, occupation: text } : row)));
  };

  // On blur: tidy is done by Autosuggest; a repeat of an earlier choice is dropped from this slot.
  const settle = (index) => {
    if (validateOnBlur) setBlurred(true);
    const text = rows[index].occupation;
    if (!clean(text)) return;
    const earlier = rows.findIndex((row, i) => i !== index && sameOccupation(row.occupation, text));
    if (earlier === -1 || earlier > index) return;
    setDuplicate(clean(text));
    emit(rows.map((row, i) => (i === index ? { ...row, occupation: "" } : row)));
  };

  const add = () => {
    if (count >= MAX_OCCUPATIONS) return;
    setDuplicate("");
    setSlots(count + 1);
    // The new input exists after this render; move focus there.
    requestAnimationFrame(() => document.getElementById(`jobPreferences-${count}-occupation`)?.focus());
  };

  const remove = (index) => {
    setDuplicate("");
    setSlots(Math.max(1, count - 1));
    emit(rows.filter((_, i) => i !== index));
  };

  const error = errors?.jobPreferences || (blurred && rows.every((row) => !clean(row.occupation)) ? makeError("wizardErrors.occupations") : undefined);

  // focusFirstInvalid focuses the fieldset (id jobPreferences); hand that focus on to the first input.
  const forwardFocus = (event) => {
    if (error && event.target === event.currentTarget) document.getElementById("jobPreferences-0-occupation")?.focus();
  };

  const ordinal = (n) => t(`nsrp.jobPrefs.rank${n}`);

  return (
    <NsrpFieldset
      id="jobPreferences"
      legend={<span className="ds-sr-only">{`${t("nsrp.jobPrefs.title")} (${t("nsrp.jobPrefs.requiredWord")})`}</span>}
      hint={
        <>
          <span className="ds-field__required" aria-hidden="true">* </span>
          {t("nsrp.jobPrefs.pickHint")}
        </>
      }
      error={error}
      onFocus={forwardFocus}
    >
      <div className="nsrp-pref-rows">
        {rows.map((row, index) => {
          const occupationId = `jobPreferences-${index}-occupation`;
          return (
            <div className="nsrp-pref-row" key={index}>
              <span className="nsrp-pref-row__rank" aria-hidden="true">{ordinal(index + 1)}</span>
              <div className="nsrp-pref-row__field">
                <label className="nsrp-text__label" htmlFor={occupationId}>{t("nsrp.jobPrefs.occupation", { n: index + 1 })}</label>
                <Autosuggest
                  id={occupationId}
                  value={row.occupation}
                  onChange={(text) => update(index, text)}
                  onBlur={() => settle(index)}
                  options={occupationOptions}
                  placeholder={t("nsrp.jobPrefs.occupationPlaceholder")}
                  inputClassName="nsrp-input"
                  maxLength={100}
                  enhanced
                  disabled={disabled}
                  invalid={Boolean(error) && index === 0}
                  describedBy={error && index === 0 ? "jobPreferences-error" : undefined}
                />
              </div>
              {index > 0 ? (
                <button
                  type="button"
                  className="nsrp-pref-row__remove"
                  aria-label={t("nsrp.jobPrefs.remove", { n: index + 1 })}
                  disabled={disabled}
                  onClick={() => remove(index)}
                >
                  <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
                    <path d="M2 2l8 8M10 2 2 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                  </svg>
                </button>
              ) : (
                <span className="nsrp-pref-row__spacer" aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>
      <p className="nsrp-pref-note" id="jobPreferences-note" aria-live="polite">
        {duplicate ? t("nsrp.jobPrefs.duplicate", { text: duplicate }) : ""}
      </p>
      {count < MAX_OCCUPATIONS ? (
        <button type="button" className="nsrp-pref-add" disabled={disabled} onClick={add}>
          {`+ ${t("nsrp.jobPrefs.add")}`}
        </button>
      ) : null}
    </NsrpFieldset>
  );
}

JobPreferenceRows.propTypes = {
  value: PropTypes.arrayOf(PropTypes.shape({ occupation: PropTypes.string, industry: PropTypes.string })),
  onChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
  t: PropTypes.func,
  occupationOptions: PropTypes.arrayOf(PropTypes.string),
  disabled: PropTypes.bool,
  validateOnBlur: PropTypes.bool,
};

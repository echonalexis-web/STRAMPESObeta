import { useEffect, useId, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useTranslation } from "react-i18next";
import { FaTimes } from "react-icons/fa";
import {
  FIXED_LANGUAGES,
  LANGUAGE_SKILL_KEYS,
  MAX_LANGUAGE_NAME,
  addOtherLanguage,
  availableLanguageOptions,
  languageKey,
  nextAllChecked,
  removeOtherLanguage,
  rowState,
  setOtherAll,
  setRow,
  toggleOtherSkill,
  toggleSkill,
} from "../utils/languageProficiency";

const OTHER_OPTION = "__other__";

// "All" checkbox: partly ticked rows show the native indeterminate state.
function AllCheckbox({ row, label, disabled, onToggle }) {
  const ref = useRef(null);
  const state = rowState(row);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);
  return (
    <label className="lang-prof__hit">
      <input
        ref={ref}
        type="checkbox"
        className="lang-prof__all"
        aria-label={label}
        checked={state === "all"}
        onChange={onToggle}
        disabled={disabled}
      />
    </label>
  );
}
AllCheckbox.propTypes = {
  row: PropTypes.object,
  label: PropTypes.string.isRequired,
  disabled: PropTypes.bool,
  onToggle: PropTypes.func.isRequired,
};

// "Add language or dialect": a select of the common options not yet in the table plus
// "Other (specify)", which opens a text box. A common option is added on choosing it.
function AddLanguage({ rows, onAdd, disabled }) {
  const { t } = useTranslation();
  const uid = useId();
  const [choice, setChoice] = useState("");
  const [typed, setTyped] = useState("");
  const [duplicate, setDuplicate] = useState("");
  const options = availableLanguageOptions(rows);
  const isOther = choice === OTHER_OPTION;

  const add = (name) => {
    const tidy = String(name || "").replace(/\s+/g, " ").trim();
    if (!tidy) return;
    const taken =
      rows.some((row) => languageKey(row.name) === languageKey(tidy)) ||
      FIXED_LANGUAGES.some((fixed) => languageKey(fixed) === languageKey(tidy));
    if (taken) {
      setDuplicate(tidy);
      return;
    }
    setDuplicate("");
    onAdd(tidy);
    setChoice("");
    setTyped("");
  };

  return (
    <div className="lang-prof__add">
      <label htmlFor={`${uid}-select`} className="lang-prof__add-label">{t("langTable.addLabel")}</label>
      <div className="lang-prof__add-row">
        <select
          id={`${uid}-select`}
          value={choice}
          disabled={disabled}
          onChange={(event) => {
            const next = event.target.value;
            setDuplicate("");
            if (next && next !== OTHER_OPTION) add(next);
            else setChoice(next);
          }}
        >
          <option value="">{t("langTable.choose")}</option>
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
          <option value={OTHER_OPTION}>{t("langTable.otherOption")}</option>
        </select>
        {isOther ? (
          <>
            <input
              type="text"
              value={typed}
              maxLength={MAX_LANGUAGE_NAME}
              placeholder={t("langTable.otherPlaceholder")}
              aria-label={t("langTable.otherPlaceholder")}
              disabled={disabled}
              onChange={(event) => { setTyped(event.target.value); setDuplicate(""); }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  add(typed);
                }
              }}
            />
            <button type="button" className="lang-prof__add-btn" onClick={() => add(typed)} disabled={disabled || !typed.trim()}>
              {t("langTable.add")}
            </button>
          </>
        ) : null}
      </div>
      {duplicate ? <p className="lang-prof__note" role="status">{t("langTable.duplicate", { language: duplicate })}</p> : null}
    </div>
  );
}
AddLanguage.propTypes = {
  rows: PropTypes.array.isRequired,
  onAdd: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
};

// One table for onboarding and Edit profile. English and Filipino are fixed rows; every other
// language or dialect is an added row (with a remove button) kept in `rows` (otherLanguages).
// Below 640px every language is a card: its name, then the five labeled boxes in two columns.
export default function LanguageProficiencyTable({ value, rows = [], onChange, onRowsChange, disabled = false }) {
  const { t } = useTranslation();
  const skillLabel = (key) => t(`langTable.${key}`);

  return (
    <div className="lang-prof">
      <table className="lang-prof__table">
        <caption className="lang-prof__caption">{t("langTable.caption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("langTable.language")}</th>
            <th scope="col">{t("langTable.all")}</th>
            {LANGUAGE_SKILL_KEYS.map((key) => <th key={key} scope="col">{skillLabel(key)}</th>)}
            <th scope="col"><span className="ds-sr-only">{t("langTable.actions")}</span></th>
          </tr>
        </thead>
        <tbody>
          {FIXED_LANGUAGES.map((language) => {
            const row = value?.[language] || {};
            return (
              <tr key={language}>
                <th scope="row" className="lang-prof__name">{language}</th>
                <td data-label={t("langTable.all")} className="lang-prof__cell">
                  <AllCheckbox
                    row={row}
                    label={t("langTable.allFor", { language })}
                    disabled={disabled}
                    onToggle={() => onChange(setRow(value, language, nextAllChecked(row)))}
                  />
                </td>
                {LANGUAGE_SKILL_KEYS.map((key) => (
                  <td key={key} data-label={skillLabel(key)} className="lang-prof__cell">
                    <label className="lang-prof__hit">
                      <input
                        type="checkbox"
                        aria-label={`${language} — ${skillLabel(key)}`}
                        checked={Boolean(row[key])}
                        onChange={() => onChange(toggleSkill(value, language, key))}
                        disabled={disabled}
                      />
                    </label>
                  </td>
                ))}
                <td className="lang-prof__cell lang-prof__cell--end" />
              </tr>
            );
          })}
          {rows.map((row, index) => {
            const name = row.name;
            const state = rowState(row);
            return (
              <tr key={`${languageKey(name)}-${index}`}>
                <th scope="row" className="lang-prof__name">
                  <span>{name}</span>
                  {state === "none" ? <span className="lang-prof__hint">{t("langTable.noAbility")}</span> : null}
                </th>
                <td data-label={t("langTable.all")} className="lang-prof__cell">
                  <AllCheckbox
                    row={row}
                    label={t("langTable.allFor", { language: name })}
                    disabled={disabled}
                    onToggle={() => onRowsChange(setOtherAll(rows, index, nextAllChecked(row)))}
                  />
                </td>
                {LANGUAGE_SKILL_KEYS.map((key) => (
                  <td key={key} data-label={skillLabel(key)} className="lang-prof__cell">
                    <label className="lang-prof__hit">
                      <input
                        type="checkbox"
                        aria-label={`${name} — ${skillLabel(key)}`}
                        checked={Boolean(row[key])}
                        onChange={() => onRowsChange(toggleOtherSkill(rows, index, key))}
                        disabled={disabled}
                      />
                    </label>
                  </td>
                ))}
                <td className="lang-prof__cell lang-prof__cell--end">
                  <button
                    type="button"
                    className="lang-prof__remove"
                    aria-label={t("langTable.remove", { language: name })}
                    onClick={() => onRowsChange(removeOtherLanguage(rows, index))}
                    disabled={disabled}
                  >
                    <FaTimes aria-hidden="true" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <AddLanguage rows={rows} disabled={disabled} onAdd={(name) => onRowsChange(addOtherLanguage(rows, name))} />
    </div>
  );
}

LanguageProficiencyTable.propTypes = {
  value: PropTypes.object.isRequired,
  rows: PropTypes.array,
  onChange: PropTypes.func.isRequired,
  onRowsChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
};

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { loadPlaceIndex } from "../utils/placeIndex";
import { searchPlaces, searchCountries, findLocalPlace, findCountry } from "../utils/placeRules";
import "../styles/place-combobox.css";

// Place picker for capped chip lists, following the ARIA combobox pattern. A
// value can only be added by choosing a suggestion (or Enter / Add on an exact
// place name): the place data is bundled and lazy-loaded, so free text that
// matches no place can never be added.
//
//   kind "local"    PH cities/municipalities ("Boac, Marinduque"), Marinduque first
//   kind "overseas" countries (English names; Filipino names work as aliases)
export default function PlaceCombobox({
  kind = "local",
  values = [],
  onPick,
  atCap = false,
  disabled = false,
  placeholder,
  id,
  rowClassName = "",
  inputClassName = "",
  addClassName = "",
  addLabel,
}) {
  const { t } = useTranslation();
  const uid = useId();
  const inputId = id || `pc-${uid}`;
  const listId = `${inputId}-list`;
  const [index, setIndex] = useState(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [message, setMessage] = useState("");
  const wrapRef = useRef(null);

  const ensureIndex = useCallback(() => {
    loadPlaceIndex().then(setIndex);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const taken = new Set(values.map((v) => String(v).toLowerCase()));
  let suggestions = [];
  if (index) {
    if (kind === "overseas") suggestions = text.trim() ? searchCountries(index, text, 8) : [];
    else suggestions = searchPlaces(index, text, 8);
  }
  suggestions = suggestions.filter((s) => !taken.has(s.toLowerCase()));

  const choose = (label) => {
    if (!label) return;
    if (atCap) return setMessage(t("places.limit"));
    if (taken.has(label.toLowerCase())) return setMessage(t("places.duplicate"));
    onPick?.(label);
    setText("");
    setMessage("");
    setOpen(false);
    setActive(-1);
  };

  // Enter or the Add button: the highlighted suggestion, or an exact place name.
  const commit = () => {
    if (!index) {
      ensureIndex();
      return;
    }
    if (active >= 0 && suggestions[active]) return choose(suggestions[active]);
    const exact = text.trim() ? (kind === "overseas" ? findCountry(index, text) : findLocalPlace(index, text)) : null;
    if (exact) return choose(exact);
    if (text.trim()) setMessage(t("places.noMatch"));
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      commit();
    }
  };

  const showList = open && suggestions.length > 0;
  const showNoMatch = open && index && text.trim() && suggestions.length === 0;
  const live = message || (showList ? t("places.found", { count: suggestions.length }) : showNoMatch ? t("places.noMatch") : "");

  return (
    <div className="pc-block">
      <div className={rowClassName}>
        <div className="pc" ref={wrapRef}>
          <input
            id={inputId}
            type="text"
            className={inputClassName}
            value={text}
            placeholder={placeholder}
            maxLength={60}
            disabled={disabled}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
            onChange={(e) => {
              setText(e.target.value);
              setOpen(true);
              setActive(-1);
              setMessage("");
              ensureIndex();
            }}
            onFocus={() => {
              ensureIndex();
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
          />
          {showList && (
            <ul id={listId} className="pc-list" role="listbox">
              {suggestions.map((s, i) => (
                <li
                  key={s}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`pc-option${i === active ? " is-active" : ""}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    choose(s);
                  }}
                >
                  {s}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" className={addClassName} aria-label={addLabel} onClick={commit} disabled={disabled || atCap}>
          {t("places.add")}
        </button>
      </div>
      {(message || showNoMatch) && (
        <p className="pc-msg" role="alert">
          {message || t("places.noMatch")}
        </p>
      )}
      <span className="pc-sr" role="status" aria-live="polite">
        {live}
      </span>
    </div>
  );
}

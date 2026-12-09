import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useTranslation } from "react-i18next";
import {
  buildMonthGrid,
  clampIso,
  isoParts,
  rangeViolation,
  shiftIsoDay,
  shiftIsoMonth,
  todayIso,
  toIsoMonth,
} from "../../utils/dateField";

// The calendar inside DateField's popover (desktop) and bottom sheet (phone).
// precision "day":   month + year selects, a 6 x 7 day grid with roving tabindex.
// precision "month": a year select and 12 month buttons.
// Days or months outside min/max are aria-disabled (still focusable, never selectable).

const safeLocale = (language) => {
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([language]).length ? language : "en";
  } catch {
    return "en";
  }
};

const monthName = (locale, month0) => new Date(2000, month0, 1).toLocaleString(locale, { month: "long" });
// 1 Jan 2023 is a Sunday.
const weekdayName = (locale, index, style) => new Date(2023, 0, 1 + index).toLocaleString(locale, { weekday: style });

export default function DateCalendar({ precision, value, min, max, autoFocus, onPick, onClear }) {
  const { t, i18n } = useTranslation();
  const locale = safeLocale(i18n.language);
  const today = todayIso();
  const thisYear = Number(today.slice(0, 4));

  const selectedParts = isoParts(precision === "month" ? `${value}-01` : value);
  const selectedIso = selectedParts ? value : "";

  const [cursor, setCursor] = useState(() => clampIso(selectedParts && precision === "day" ? value : today, min, max));
  const [monthYear, setMonthYear] = useState(() => (selectedParts ? selectedParts.y : Number(clampIso(today, min, max).slice(0, 4))));

  const rootRef = useRef(null);
  const focusCursor = useRef(Boolean(autoFocus));
  useEffect(() => {
    if (!focusCursor.current) return;
    focusCursor.current = false;
    rootRef.current?.querySelector(`[data-iso="${cursor}"]`)?.focus();
  }, [cursor]);

  const view = isoParts(cursor);
  const activeYear = precision === "month" ? monthYear : view.y;
  const minYear = isoParts(`${String(min || "").slice(0, 7)}-01`)?.y ?? 1950;
  const maxYear = isoParts(`${String(max || "").slice(0, 7)}-01`)?.y ?? thisYear + 10;
  const firstYear = Math.min(minYear, activeYear);
  const lastYear = Math.max(maxYear, activeYear);
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);

  const todayKey = precision === "month" ? today.slice(0, 7) : today;
  const todayDisabled = rangeViolation(todayKey, min, max, precision) !== null;

  const move = (nextIso) => {
    focusCursor.current = true;
    setCursor(nextIso);
  };

  const onDayKeyDown = (event) => {
    const dow = new Date(Date.UTC(view.y, view.m - 1, view.d)).getUTCDay();
    const step = {
      ArrowLeft: () => shiftIsoDay(cursor, -1),
      ArrowRight: () => shiftIsoDay(cursor, 1),
      ArrowUp: () => shiftIsoDay(cursor, -7),
      ArrowDown: () => shiftIsoDay(cursor, 7),
      Home: () => shiftIsoDay(cursor, -dow),
      End: () => shiftIsoDay(cursor, 6 - dow),
      PageUp: () => shiftIsoMonth(cursor, event.shiftKey ? -12 : -1),
      PageDown: () => shiftIsoMonth(cursor, event.shiftKey ? 12 : 1),
    }[event.key];
    if (!step) return;
    event.preventDefault();
    move(step());
  };

  const longDate = (iso) => {
    const p = isoParts(iso);
    return new Date(p.y, p.m - 1, p.d).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
  };

  const chooseYear = (year) => {
    if (precision === "month") setMonthYear(year);
    else setCursor(shiftIsoMonth(cursor, (year - view.y) * 12));
  };

  const yearSelect = (
    <select
      className="date-cal__select"
      aria-label={t("forms.date.yearLabel")}
      value={String(activeYear)}
      onChange={(event) => chooseYear(Number(event.target.value))}
    >
      {years.map((year) => <option key={year} value={String(year)}>{year}</option>)}
    </select>
  );

  const footer = (
    <div className="date-cal__footer">
      <button
        type="button"
        className="date-cal__action"
        aria-disabled={todayDisabled ? "true" : undefined}
        onClick={() => { if (!todayDisabled) onPick(todayKey); }}
      >
        {t("forms.date.today")}
      </button>
      <button type="button" className="date-cal__action" onClick={onClear}>{t("forms.date.clear")}</button>
    </div>
  );

  if (precision === "month") {
    return (
      <div className="date-cal date-cal--month" ref={rootRef}>
        <div className="date-cal__head">{yearSelect}</div>
        <div className="date-cal__months" role="group" aria-label={t("forms.date.monthsGroup")}>
          {Array.from({ length: 12 }, (_, month0) => {
            const key = toIsoMonth(monthYear, month0 + 1);
            const disabled = rangeViolation(key, min, max, "month") !== null;
            const on = key === selectedIso.slice(0, 7);
            return (
              <button
                key={key}
                type="button"
                className={`date-cal__month${on ? " is-selected" : ""}${key === todayKey ? " is-today" : ""}`}
                aria-label={`${monthName(locale, month0)} ${monthYear}`}
                aria-pressed={on}
                aria-disabled={disabled ? "true" : undefined}
                onClick={() => { if (!disabled) onPick(key); }}
              >
                {new Date(2000, month0, 1).toLocaleString(locale, { month: "short" })}
              </button>
            );
          })}
        </div>
        {footer}
      </div>
    );
  }

  const grid = buildMonthGrid(view.y, view.m - 1);
  return (
    <div className="date-cal" ref={rootRef}>
      <div className="date-cal__head">
        <select
          className="date-cal__select"
          aria-label={t("forms.date.monthLabel")}
          value={String(view.m - 1)}
          onChange={(event) => setCursor(shiftIsoMonth(cursor, Number(event.target.value) - (view.m - 1)))}
        >
          {Array.from({ length: 12 }, (_, month0) => <option key={month0} value={String(month0)}>{monthName(locale, month0)}</option>)}
        </select>
        {yearSelect}
      </div>
      <table className="date-cal__grid" role="grid" aria-label={`${monthName(locale, view.m - 1)} ${view.y}`}>
        <thead>
          <tr>
            {Array.from({ length: 7 }, (_, i) => (
              <th key={i} scope="col" abbr={weekdayName(locale, i, "long")}>{weekdayName(locale, i, "short")}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, r) => (
            <tr key={r}>
              {row.map((cell, c) => {
                if (!cell) return <td key={c} role="gridcell" aria-hidden="true" />;
                const disabled = rangeViolation(cell.iso, min, max, "day") !== null;
                const on = cell.iso === selectedIso;
                return (
                  <td key={c} role="gridcell" aria-selected={on ? "true" : "false"}>
                    <button
                      type="button"
                      data-iso={cell.iso}
                      className={`date-cal__day${on ? " is-selected" : ""}${cell.iso === today ? " is-today" : ""}`}
                      tabIndex={cell.iso === cursor ? 0 : -1}
                      aria-label={longDate(cell.iso)}
                      aria-current={cell.iso === today ? "date" : undefined}
                      aria-disabled={disabled ? "true" : undefined}
                      onClick={() => { if (!disabled) onPick(cell.iso); }}
                      onKeyDown={onDayKeyDown}
                    >
                      {cell.day}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {footer}
    </div>
  );
}

DateCalendar.propTypes = {
  precision: PropTypes.oneOf(["day", "month"]).isRequired,
  value: PropTypes.string,
  min: PropTypes.string,
  max: PropTypes.string,
  autoFocus: PropTypes.bool,
  onPick: PropTypes.func.isRequired,
  onClear: PropTypes.func.isRequired,
};

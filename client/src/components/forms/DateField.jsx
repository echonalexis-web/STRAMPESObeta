import { useEffect, useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useTranslation } from "react-i18next";
import { FaRegCalendarAlt } from "react-icons/fa";
import BottomSheet from "../BottomSheet";
import { FieldError } from "../FormField";
import { messageFor } from "../../utils/formErrors";
import { describeValue, formatIso, maskDigits, normalizeInput, parseDisplay, rangeViolation, typeSlash } from "../../utils/dateField";
import DateCalendar from "./DateCalendar";
import { CALENDAR_OPEN_ATTR } from "../../hooks/useSortOnSectionLeave";
import "../../styles/forms-shared.css";

// The one date input of the app: a masked text box plus a calendar.
//   precision "day"   mm/dd/yyyy, value "yyyy-mm-dd"
//   precision "month" mm/yyyy,    value "yyyy-mm"
// The text on screen (`display`) is kept apart from the committed value: onChange gets an ISO string as soon as
// the text is a complete, real date, and "" when the text is cleared or stops being a date (so the parent never
// keeps a date the box no longer shows). Errors show on blur, not while typing, and clear when the text becomes valid.
//
// Legacy stored values (not in this field's shape): a month field shows a full "yyyy-mm-dd" as mm/yyyy.
// Anything else (a "yyyy-mm" in a day field, a plain year such as "2019", free text) leaves the box empty and is
// printed as a hint ("Saved as 2019. Type the full date to replace it."). It is never converted, guessed or
// emitted: onChange is not called on mount or when `value` changes from outside, only after the person edits.

const PHONE_QUERY = "(max-width: 640px)";
const isPhone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;

const digitsBefore = (text, index) => text.slice(0, index).replace(/\D/g, "").length;

// Index in `display` just after its n-th digit (0 when n is 0).
function indexAfterDigits(display, n) {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < display.length; i += 1) {
    if (/\d/.test(display[i])) {
      seen += 1;
      if (seen === n) return i + 1;
    }
  }
  return display.length;
}

export default function DateField({
  id,
  name,
  label,
  value,
  onChange,
  min,
  max,
  required = false,
  error,
  disabled = false,
  readOnly = false,
  helperText,
  precision = "day",
  minMessage,
  maxMessage,
}) {
  const { t } = useTranslation();
  const incoming = value ?? "";
  const start = describeValue(incoming, precision);

  const [display, setDisplay] = useState(start.display);
  const [legacyText, setLegacyText] = useState(start.legacyText);
  const [committed, setCommitted] = useState(incoming);
  const [seenValue, setSeenValue] = useState(incoming);
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState(false);
  const [asSheet, setAsSheet] = useState(false);
  const [caretNonce, setCaretNonce] = useState(0);

  const wrapperRef = useRef(null);
  const inputRef = useRef(null);
  const buttonRef = useRef(null);
  const pendingCaret = useRef(null);

  // The value changed from outside (draft restore, a reset): show it. A change this field made itself comes back
  // equal to `committed` and keeps the text as typed.
  if (incoming !== seenValue) {
    setSeenValue(incoming);
    if (incoming !== committed) {
      const next = describeValue(incoming, precision);
      setDisplay(next.display);
      setLegacyText(next.legacyText);
      setCommitted(incoming);
      setTouched(false);
    }
  }

  useLayoutEffect(() => {
    if (pendingCaret.current == null || !inputRef.current) return;
    const at = pendingCaret.current;
    pendingCaret.current = null;
    if (document.activeElement === inputRef.current) inputRef.current.setSelectionRange(at, at);
  }, [display, caretNonce]);

  const need = precision === "month" ? 6 : 8;
  const format = t(precision === "month" ? "forms.date.formatMonth" : "forms.date.formatDay");
  const parsed = parseDisplay(display, precision);

  const emit = (next) => {
    if (next === committed) return;
    setCommitted(next);
    onChange(next);
  };

  // digits: the new digit string; caretDigits: how many digits sit before the caret afterwards.
  // keepSlash: the person just typed a slash, so a finished segment keeps its trailing "/".
  // restoreCaret: where the caret goes when the input turned out to be entirely rejected.
  const applyDigits = (digits, caretDigits, inserting, { keepSlash = false, restoreCaret = 0 } = {}) => {
    const clipped = digits.slice(0, need);
    const nextDisplay = maskDigits(clipped, precision, { trailingSlash: keepSlash });
    if (nextDisplay === display && clipped === display.replace(/\D/g, "")) {
      // Nothing visible changed (letters, a stray slash, a ninth digit): not an edit. Keep the legacy hint, the
      // error state and the stored value as they are; only put the caret back where it was.
      pendingCaret.current = restoreCaret;
      setCaretNonce((n) => n + 1);
      return;
    }
    let caret = indexAfterDigits(nextDisplay, Math.min(caretDigits, clipped.length));
    if (inserting && nextDisplay[caret] === "/" && caret > 0) caret += 1;
    pendingCaret.current = caret;
    setCaretNonce((n) => n + 1);
    setDisplay(nextDisplay);
    setLegacyText("");
    setTouched(false);
    const result = parseDisplay(nextDisplay, precision);
    emit(result.valid ? result.iso : "");
  };

  const handleChange = (event) => {
    if (readOnly || disabled) return; // a locked field never changes, whatever path the text arrives by
    const raw = event.target.value;
    const caret = event.target.selectionStart ?? raw.length;
    const inserted = raw.length - display.length;
    const restoreCaret = Math.max(0, caret - Math.max(inserted, 0));
    if (inserted > 1) {
      // A whole value arrived at once (autofill, a drop): read it like a paste.
      const digits = normalizeInput(raw, precision);
      applyDigits(digits, digits.length, true, { restoreCaret });
      return;
    }
    const rawDigits = raw.replace(/\D/g, "");
    const before = digitsBefore(raw, caret);
    if (inserted === 1 && raw[caret - 1] === "/") {
      // A hand-typed slash finishes a one-digit segment ("3/" -> "03/"); with nothing to finish it is ignored.
      const padded = typeSlash(rawDigits, before, precision);
      if (padded) applyDigits(padded.digits, padded.caretDigits, true, { keepSlash: true, restoreCaret });
      else {
        pendingCaret.current = restoreCaret; // ignored: the text stays exactly as it was
        setCaretNonce((n) => n + 1);
      }
      return;
    }
    const slashOnlyRemoved = inserted < 0 && rawDigits === display.replace(/\D/g, "");
    if (slashOnlyRemoved) {
      // Backspace over a slash removes the digit before it (Delete removes the one after it). A slash at the very
      // end has no digit after it to protect, so deleting it only removes the slash.
      const forward = event.nativeEvent?.inputType === "deleteContentForward";
      const at = forward ? before : before - 1;
      if (before < rawDigits.length && at >= 0 && at < rawDigits.length) {
        applyDigits(rawDigits.slice(0, at) + rawDigits.slice(at + 1), at, false);
        return;
      }
    }
    applyDigits(rawDigits, before, inserted > 0, { restoreCaret });
  };

  const handlePaste = (event) => {
    if (readOnly || disabled) return; // the paste event still fires on a readonly input: nothing may change
    const text = event.clipboardData?.getData("text/plain") || event.clipboardData?.getData("text") || "";
    if (!text) return;
    event.preventDefault();
    const pasted = normalizeInput(text, precision);
    if (!pasted) return; // no digits at all: nothing to paste, nothing changes
    const el = event.target;
    const from = el.selectionStart ?? display.length;
    const to = el.selectionEnd ?? from;
    const current = display.replace(/\D/g, "");
    const whole = pasted.length >= need || (from === 0 && to === display.length);
    if (whole) {
      applyDigits(pasted, pasted.length, true, { restoreCaret: from });
      return;
    }
    const a = digitsBefore(display, from);
    const b = digitsBefore(display, to);
    applyDigits(current.slice(0, a) + pasted + current.slice(b), a + pasted.length, true, { restoreCaret: from });
  };

  // What the box currently stands for, in the shape the calendar wants.
  const calendarValue = parsed.valid ? parsed.iso : (precision === "month" ? (/^\d{4}-\d{2}/.test(incoming) ? incoming.slice(0, 7) : "") : "");

  const closeCalendar = (returnFocus) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  const pick = (iso) => {
    setDisplay(formatIso(iso, precision));
    setLegacyText("");
    setTouched(false);
    emit(iso);
    closeCalendar(true);
  };

  const clear = () => {
    setDisplay("");
    setLegacyText("");
    setTouched(false);
    emit("");
    closeCalendar(true);
  };

  const toggleCalendar = () => {
    if (open) {
      closeCalendar(false);
      return;
    }
    setAsSheet(isPhone());
    setOpen(true);
  };

  // While a calendar is open, say so on <html>: a list that re-sorts on blur must not move rows under an open calendar.
  useEffect(() => {
    if (!open) return undefined;
    document.documentElement.setAttribute(CALENDAR_OPEN_ATTR, "true");
    return () => document.documentElement.removeAttribute(CALENDAR_OPEN_ATTR);
  }, [open]);

  // Desktop popover: a click outside closes it.
  const popoverOpen = open && !asSheet;
  useEffect(() => {
    if (!popoverOpen) return undefined;
    const onDown = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [popoverOpen]);

  const handleKeyDown = (event) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      closeCalendar(true);
    }
  };

  const handleBlur = (event) => {
    // Focus left the whole field (not just the input for the calendar): close the popover.
    if (open && !asSheet && event.relatedTarget && !wrapperRef.current?.contains(event.relatedTarget)) setOpen(false);
  };

  let localMessage = "";
  if (touched && !disabled) {
    if (display === "") {
      if (required && !legacyText) localMessage = t("formErrors.required");
    } else if (!parsed.complete) {
      localMessage = t("forms.date.incomplete", { format });
    } else if (!parsed.valid) {
      localMessage = t("forms.date.invalid");
    } else {
      const broken = rangeViolation(parsed.iso, min, max, precision);
      if (broken === "min") localMessage = minMessage || t("forms.date.tooEarly");
      else if (broken === "max") localMessage = maxMessage || t("forms.date.tooLate");
    }
  }
  const message = messageFor(error, t) || localMessage;

  const formatId = `${id}-format`;
  const helperId = `${id}-helper`;
  const legacyId = `${id}-legacy`;
  const popoverId = `${id}-calendar`;
  const describedBy = [formatId, legacyText ? legacyId : null, helperText ? helperId : null, message ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");

  const calendar = (
    <DateCalendar
      precision={precision}
      value={calendarValue}
      min={min}
      max={max}
      autoFocus={!asSheet}
      onPick={pick}
      onClear={clear}
    />
  );
  const calendarTitle = t(precision === "month" ? "forms.date.monthsTitle" : "forms.date.calendarTitle");

  return (
    <div
      className={`date-field${message ? " date-field--invalid" : ""}`}
      ref={wrapperRef}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
    >
      <label className="date-field__label" htmlFor={id}>
        {label}
        {required ? <span className="ds-field__required" aria-hidden="true">*</span> : null}
      </label>
      <div className="date-field__control">
        <input
          id={id}
          name={name}
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className="date-field__input"
          placeholder={format}
          maxLength={precision === "month" ? 7 : 10}
          value={display}
          disabled={disabled}
          readOnly={readOnly}
          aria-readonly={readOnly ? "true" : undefined}
          aria-required={required ? "true" : undefined}
          aria-invalid={message ? "true" : undefined}
          aria-describedby={describedBy}
          onChange={handleChange}
          onPaste={handlePaste}
          onBlur={() => setTouched(true)}
        />
        <button
          type="button"
          ref={buttonRef}
          className="date-field__button"
          aria-label={t("forms.date.openCalendar")}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open && !asSheet ? popoverId : undefined}
          disabled={disabled || readOnly}
          onClick={toggleCalendar}
        >
          <FaRegCalendarAlt aria-hidden="true" />
        </button>
        {open && !asSheet ? (
          <div className="date-field__popover" id={popoverId} role="dialog" aria-label={calendarTitle}>
            {calendar}
          </div>
        ) : null}
      </div>
      <span className="forms-hint" id={formatId}>{format}</span>
      {legacyText ? <span className="forms-hint" id={legacyId}>{t(precision === "month" ? "forms.date.legacyHintMonth" : "forms.date.legacyHint", { text: legacyText })}</span> : null}
      {helperText ? <span className="forms-hint" id={helperId}>{helperText}</span> : null}
      <FieldError id={id} error={message} />
      {open && asSheet ? (
        <BottomSheet title={calendarTitle} onClose={() => closeCalendar(false)} bodyClassName="date-field__sheet-body">
          {calendar}
        </BottomSheet>
      ) : null}
    </div>
  );
}

DateField.propTypes = {
  id: PropTypes.string.isRequired,
  name: PropTypes.string,
  label: PropTypes.node.isRequired,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  min: PropTypes.string,
  max: PropTypes.string,
  required: PropTypes.bool,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  disabled: PropTypes.bool,
  readOnly: PropTypes.bool,
  helperText: PropTypes.node,
  precision: PropTypes.oneOf(["day", "month"]),
  minMessage: PropTypes.string,
  maxMessage: PropTypes.string,
};

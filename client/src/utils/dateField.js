// Pure date helpers behind components/forms/DateField.jsx. No React, no DOM.
//
// Two precisions:
//   "day"   display mm/dd/yyyy, stored "yyyy-mm-dd"
//   "month" display mm/yyyy,    stored "yyyy-mm"
// "Complete" means every digit of the mask is typed; "valid" means a real calendar date.

const pad = (n, size = 2) => String(n).padStart(size, "0");
const digitsNeeded = (precision) => (precision === "month" ? 6 : 8);

export const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

const isRealDay = (y, m, d) => y >= 1000 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
const isRealMonth = (y, m) => y >= 1000 && m >= 1 && m <= 12;

// "yyyy-mm-dd" -> { y, m, d } (numbers) or null. Accepts a trailing time part ("T...").
export function isoParts(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(String(iso || ""));
  return match ? { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) } : null;
}

export const toIsoDay = (y, m, d) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
export const toIsoMonth = (y, m) => `${pad(y, 4)}-${pad(m)}`;

export function todayIso(now = new Date()) {
  return toIsoDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

// Digits only, then slashes between the groups. A slash appears only once another digit follows it,
// so "03" stays "03" and Backspace never meets a trailing slash it would have to delete twice.
// { trailingSlash: true } keeps the slash right after a finished segment ("03/", "03/05/"): used only while
// the person has just typed that slash themselves.
export function maskDigits(raw, precision = "day", { trailingSlash = false } = {}) {
  const digits = String(raw ?? "").replace(/\D/g, "").slice(0, digitsNeeded(precision));
  const masked = precision === "month"
    ? (digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits)
    : digits.length > 4
      ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
      : digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  const finished = digits.length === 2 || (precision === "day" && digits.length === 4);
  return trailingSlash && finished ? `${masked}/` : masked;
}

// A "/" typed after a single-digit segment zero-pads it ("3/" -> "03/", "03/5/" -> "03/05/").
// digits: the digit string before the slash; caretDigits: digits before the caret. Returns the new
// { digits, caretDigits }, or null when the slash has nothing to finish (nothing typed yet, a finished
// segment, the year, a repeated slash) and should be ignored.
export function typeSlash(digits, caretDigits, precision = "day") {
  const segmentStarts = precision === "month" ? [0] : [0, 2];
  for (const start of segmentStarts) {
    if (caretDigits - start === 1) {
      return { digits: `${digits.slice(0, start)}0${digits.slice(start)}`, caretDigits: caretDigits + 1 };
    }
  }
  return null;
}

// Text that was pasted (or dropped in whole) -> the digit string of the mask.
// Understands "3/5/2020", "03052020" and "2020-03-05"; anything else falls back to its digits.
export function normalizeInput(raw, precision = "day") {
  const text = String(raw ?? "").trim();
  const digitsOnly = text.replace(/\D/g, "");
  const iso = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(text);
  if (iso) {
    const [, y, m, d] = iso;
    if (precision === "month") return `${m.padStart(2, "0")}${y}`;
    if (d) return `${m.padStart(2, "0")}${d.padStart(2, "0")}${y}`;
    return digitsOnly;
  }
  const parts = text.split(/[/.\-\s]+/);
  if (parts.length >= 2 && parts.every((part) => /^\d+$/.test(part)) && parts[parts.length - 1].length === 4) {
    if (precision === "month" && (parts.length === 2 || parts.length === 3)) {
      return `${parts[0].padStart(2, "0")}${parts[parts.length - 1]}`;
    }
    if (precision === "day" && parts.length === 3) {
      return `${parts[0].padStart(2, "0")}${parts[1].padStart(2, "0")}${parts[2]}`;
    }
  }
  return digitsOnly;
}

// Display text -> { iso, complete, valid }. iso is set only for a complete, real date.
// An empty or partial display is { iso: null, complete: false, valid: false }.
export function parseDisplay(display, precision = "day") {
  const digits = String(display ?? "").replace(/\D/g, "");
  const need = digitsNeeded(precision);
  if (digits.length < need) return { iso: null, complete: false, valid: false };
  const m = Number(digits.slice(0, 2));
  if (precision === "month") {
    const y = Number(digits.slice(2, 6));
    return isRealMonth(y, m) ? { iso: toIsoMonth(y, m), complete: true, valid: true } : { iso: null, complete: true, valid: false };
  }
  const d = Number(digits.slice(2, 4));
  const y = Number(digits.slice(4, 8));
  return isRealDay(y, m, d) ? { iso: toIsoDay(y, m, d), complete: true, valid: true } : { iso: null, complete: true, valid: false };
}

// Stored value -> display text, or "" when the value cannot be shown in this precision.
// A "month" field also shows a full date as mm/yyyy (the day is not shown; the stored value is untouched).
export function formatIso(iso, precision = "day") {
  const text = String(iso ?? "");
  if (!text) return "";
  if (precision === "month") {
    const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:$|T)/.exec(text);
    if (!match) return "";
    const y = Number(match[1]);
    const m = Number(match[2]);
    if (!isRealMonth(y, m)) return "";
    if (match[3] && !isRealDay(y, m, Number(match[3]))) return "";
    return `${pad(m)}/${pad(y, 4)}`;
  }
  const parts = isoParts(text);
  if (!parts || !isRealDay(parts.y, parts.m, parts.d)) return "";
  return `${pad(parts.m)}/${pad(parts.d)}/${pad(parts.y, 4)}`;
}

// What the field shows for a stored value. A non-empty value that cannot be shown (a year-month in a
// full-date field, a plain year such as "2019", text) is "legacy": display stays empty, the text is kept
// so the field can print it as a hint. The stored value itself is never touched here.
export function describeValue(value, precision = "day") {
  const text = String(value ?? "").trim();
  if (!text) return { display: "", legacy: false, legacyText: "" };
  const display = formatIso(text, precision);
  if (display) return { display, legacy: false, legacyText: "" };
  return { display: "", legacy: true, legacyText: text };
}

// A bound given in either shape, reduced to a comparable key for the precision. "" means no bound.
// A month-shaped bound ("2020-03") means the first day for min and the last day for max.
function boundKey(bound, precision, side) {
  const text = String(bound ?? "");
  if (precision === "month") return /^\d{4}-\d{2}/.test(text) ? text.slice(0, 7) : "";
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const month = /^(\d{4})-(\d{2})$/.exec(text);
  if (!month) return "";
  return side === "min" ? `${text}-01` : `${text}-${pad(daysInMonth(Number(month[1]), Number(month[2])))}`;
}

// Pull a day into [min, max] (either bound may be empty).
export function clampIso(iso, min, max) {
  const lo = boundKey(min, "day", "min");
  const hi = boundKey(max, "day", "max");
  if (lo && iso < lo) return lo;
  if (hi && iso > hi) return hi;
  return iso;
}

// "min" | "max" when iso breaks a bound, otherwise null. An empty iso never breaks a bound.
export function rangeViolation(iso, min, max, precision = "day") {
  const text = String(iso ?? "");
  if (!text) return null;
  const key = precision === "month" ? text.slice(0, 7) : text.slice(0, 10);
  const lo = boundKey(min, precision, "min");
  const hi = boundKey(max, precision, "max");
  if (lo && key < lo) return "min";
  if (hi && key > hi) return "max";
  return null;
}

export const isoInRange = (iso, min, max, precision = "day") => rangeViolation(iso, min, max, precision) === null;

// 6 rows x 7 columns (Sunday first) for a month; cells outside the month are null.
export function buildMonthGrid(year, month0) {
  const first = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const total = daysInMonth(year, month0 + 1);
  const rows = [];
  let day = 1 - first;
  for (let r = 0; r < 6; r += 1) {
    const row = [];
    for (let c = 0; c < 7; c += 1) {
      row.push(day >= 1 && day <= total ? { day, iso: toIsoDay(year, month0 + 1, day) } : null);
      day += 1;
    }
    rows.push(row);
  }
  return rows;
}

export function shiftIsoDay(iso, days) {
  const parts = isoParts(iso);
  if (!parts) return iso;
  const next = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + days));
  return toIsoDay(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

// Move a month-grid cursor by whole months, keeping the day when the target month is long enough.
export function shiftIsoMonth(iso, months) {
  const parts = isoParts(iso);
  if (!parts) return iso;
  const index = parts.y * 12 + (parts.m - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return toIsoDay(y, m, Math.min(parts.d, daysInMonth(y, m)));
}

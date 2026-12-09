// Pure helpers behind components/forms/DurationField.jsx. No React, no DOM.
// A duration is { value: string|number, unit: "days" | "months" | "years" }, saved as text like "3 months".

export const DURATION_UNITS = ["days", "months", "years"];

const SINGULAR = { days: "day", months: "month", years: "year" };
const UNIT_WORDS = {
  day: "days", days: "days",
  month: "months", months: "months", mo: "months", mos: "months",
  year: "years", years: "years", yr: "years", yrs: "years",
};

const cleanValue = (value) => String(value ?? "").trim();

// null when valid, "required" when the number is empty, "invalid" when it is not a whole number 1..99
// (or the unit is unknown).
export function durationError(duration) {
  const text = cleanValue(duration?.value);
  if (!text) return "required";
  if (!/^\d+$/.test(text)) return "invalid";
  const n = Number(text);
  if (n < 1 || n > 99) return "invalid";
  if (!DURATION_UNITS.includes(duration?.unit)) return "invalid";
  return null;
}

// "3 months", "1 month"; "" when the number is empty or invalid.
export function serializeDuration(duration) {
  if (durationError(duration) !== null) return "";
  const n = Number(cleanValue(duration.value));
  return `${n} ${n === 1 ? SINGULAR[duration.unit] : duration.unit}`;
}

// Free text -> { value: "3", unit: "months" }, or null when it cannot be read.
// Weeks are not converted: they return null so the caller keeps the old text as a hint.
export function parseDuration(text) {
  const match = /^\s*(?:about\s+|~\s*)?(\d{1,3})\s*([a-z]+)\s*$/i.exec(String(text ?? ""));
  if (!match) return null;
  const unit = UNIT_WORDS[match[2].toLowerCase()];
  if (!unit) return null;
  const n = Number(match[1]);
  if (n < 1 || n > 99) return null;
  return { value: String(n), unit };
}

// client/src/utils/workExperience.js
// Total work experience worked out from the Work History entries (revision item 12:
// "years of work experience" is calculated, not typed). Overlapping jobs count once.
// An entry with a start date and no end date is treated as still ongoing (up to `now`).

const toTime = (value) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
};

/** Whole months of experience across all entries; 0 when nothing usable. */
export function totalExperienceMonths(workHistory, now = new Date()) {
  const nowTime = now.getTime();
  const ranges = [];
  for (const entry of Array.isArray(workHistory) ? workHistory : []) {
    const start = toTime(entry?.dateFrom);
    if (start === null || start > nowTime) continue;
    const end = toTime(entry?.dateTo) ?? nowTime;
    if (end < start) continue;
    ranges.push([start, Math.min(end, nowTime)]);
  }
  ranges.sort((a, b) => a[0] - b[0]);

  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }

  // +1 day per range so the first and last day both count (1 Jan to 31 Dec is 12 months).
  const days = merged.reduce((sum, [start, end]) => sum + (end - start) / 86400000 + 1, 0);
  return Math.round(days / 30.4375);
}

/** "2 years 3 months", "5 months", or "" when there is nothing to show. */
export function formatExperience(months) {
  if (!months || months < 1) return "";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [];
  if (years) parts.push(`${years} ${years === 1 ? "year" : "years"}`);
  if (rest) parts.push(`${rest} ${rest === 1 ? "month" : "months"}`);
  return parts.join(" ");
}

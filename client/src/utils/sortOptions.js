// client/src/utils/sortOptions.js
// Dropdown lists are shown alphabetically with repeats removed (revision items 14/15).
// "Other" style choices stay at the end, where people expect the catch-all.
const PINNED_LAST = ["other", "others", "other / not listed", "prefer not to say", "not applicable"];

export function alphabetical(values, { pinnedLast = PINNED_LAST } = {}) {
  const seen = new Set();
  const unique = (Array.isArray(values) ? values : []).filter((value) => {
    const key = String(value ?? "").trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const rank = (value) => pinnedLast.indexOf(String(value).trim().toLowerCase());
  return unique.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== -1 || rb !== -1) {
      if (ra === -1) return -1;
      if (rb === -1) return 1;
      return ra - rb;
    }
    return String(a).localeCompare(String(b));
  });
}

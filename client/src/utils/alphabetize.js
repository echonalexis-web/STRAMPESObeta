// One rule for every categorical dropdown: alphabetical by the label the user
// sees, no repeats (ignoring case, accents and extra spaces), and the catch-all
// entries ("Other", "Not applicable", "Prefer not to say", "None") last.
// Lists with a real order (education levels, workflow statuses, sort choices,
// years, sizes) do not go through this.

const PIN_LAST = /^(others?|not applicable|not specified|prefer not to say|none)\b/i;

const fold = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export const compareLabels = (a, b) =>
  String(a ?? "").localeCompare(String(b ?? ""), undefined, { sensitivity: "base", numeric: true });

export function alphabetize(items, getLabel = (item) => item) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const rest = [];
  const pinned = [];
  for (const item of items) {
    const label = String(getLabel(item) ?? "").trim();
    const key = fold(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    (PIN_LAST.test(label) ? pinned : rest).push(item);
  }
  rest.sort((a, b) => compareLabels(getLabel(a), getLabel(b)));
  return [...rest, ...pinned];
}

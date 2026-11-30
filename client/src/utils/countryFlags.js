// Country name -> ISO 3166-1 alpha-2 code, for the flag shown next to an
// overseas work location. Locations are stored as the country NAME (a
// free-text value that data/countries.json suggests), so the code is looked up
// from the name, not stored.
//
// Names come from Intl.DisplayNames (English), which already matches most of
// the list; ALIASES covers the names it spells differently. Lookups ignore
// case, accents, "&"/"and" and punctuation. An unknown name returns "" and
// the caller shows a globe instead.

const ALIASES = {
  "bosnia and herzegovina": "BA",
  "czech republic": "CZ",
  "hong kong": "HK",
  "ivory coast": "CI",
  "macau": "MO",
  "macao": "MO",
  "myanmar": "MM",
  "burma": "MM",
  "palestine": "PS",
  "trinidad and tobago": "TT",
  "turkey": "TR",
  "uae": "AE",
  "usa": "US",
  "uk": "GB",
  "england": "GB",
  "great britain": "GB",
  "south korea": "KR",
  "north korea": "KP",
  "vatican city": "VA",
  "holy see": "VA",
  "eswatini": "SZ",
  "swaziland": "SZ",
  "cape verde": "CV",
  "east timor": "TL",
  "timor-leste": "TL",
};

export const normalizeCountryName = (name) =>
  String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[’'.,()-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Retired or reserved codes that Intl still names (DD = Germany, CS = Serbia, UK = United
// Kingdom ...). They have no flag, so the current code must win.
const RETIRED_CODES = new Set([
  "AC", "BU", "CP", "CS", "DD", "DG", "EA", "EU", "FX", "IC", "NH", "NT", "QO", "RH",
  "SU", "TA", "TP", "UK", "UN", "VD", "YD", "YU", "ZR", "ZZ",
]);

let reverse = null;

const buildReverse = () => {
  const map = new Map();
  let display = null;
  try {
    display = new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    display = null;
  }
  if (display) {
    for (let a = 65; a <= 90; a += 1) {
      for (let b = 65; b <= 90; b += 1) {
        const code = String.fromCharCode(a, b);
        if (RETIRED_CODES.has(code)) continue;
        let label;
        try {
          label = display.of(code);
        } catch {
          continue;
        }
        // An unassigned code comes back unchanged.
        if (!label || label === code) continue;
        // First code wins: the official one (GB) comes before the reserved
        // alias Intl also lists for the same name (UK).
        const add = (key) => {
          if (key && !map.has(key)) map.set(key, code);
        };
        add(normalizeCountryName(label));
        // "Hong Kong SAR China" -> also "hong kong".
        add(normalizeCountryName(label.replace(/\bSAR\b.*$/i, "")));
        // "Myanmar (Burma)" -> also "myanmar".
        add(normalizeCountryName(label.replace(/\s*\(.*\)\s*$/, "")));
      }
    }
  }
  for (const [name, code] of Object.entries(ALIASES)) map.set(normalizeCountryName(name), code);
  return map;
};

/** @returns {string} the two-letter code ("HK"), or "" when the name is not a known country */
export const flagCodeFor = (name) => {
  const key = normalizeCountryName(name);
  if (!key) return "";
  if (!reverse) reverse = buildReverse();
  return reverse.get(key) || "";
};

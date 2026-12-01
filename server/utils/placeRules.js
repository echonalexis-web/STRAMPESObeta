// Place validation shared by the server and the client (the client copy is
// client/src/utils/placeRules.js: same logic, same tests; change both together).
//
//   - place lookup against the bundled place index (phPlaces.json: Philippine
//     cities/municipalities with their province, plus countries)
//   - free-text address parts (street, purok, building, landmark)
//   - a profanity check for any remaining free text
//
// Pure functions, no I/O. A blocked word is never echoed back to the user.

const SMALL_WORDS = new Set(["of", "de", "del", "la", "las", "los", "ng", "and", "y", "sa", "the"]);

const stripAccents = (s) => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "");

// "SANTA CRUZ" -> "Santa Cruz", "CITY OF MANILA" -> "City of Manila".
const titleCase = (s) =>
  String(s ?? "")
    .toLowerCase()
    .split(" ")
    .map((w, i) => {
      if (i > 0 && SMALL_WORDS.has(w)) return w;
      return w.replace(/(^|[-'`.])(\p{L})/gu, (_, p, c) => p + c.toUpperCase());
    })
    .join(" ");

// Lowercase, accents off, punctuation to single spaces ("Peña, Boac" -> "pena boac").
const plainNormalize = (s) =>
  stripAccents(s)
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/['`’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// ---------------------------------------------------------------------------
// Profanity. English and Filipino/Tagalog. Matching is on normalized text
// (lowercase, accents off, leetspeak undone, separators and repeated letters
// collapsed). Short words match only as whole words; longer roots also match
// inside a word. Real place names that contain a blocked sequence are
// allowlisted (data/phPlaces.json "s", built from the PSGC names).
// ---------------------------------------------------------------------------
const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i" };
const collapse = (s) => s.replace(/(.)\1+/g, "$1");
const undoLeet = (s) => s.replace(/[0134577@$!]/g, (c) => LEET[c] || c);
const lettersOnly = (s) => collapse(undoLeet(stripAccents(s).toLowerCase()).replace(/[^a-z]/g, ""));

// Whole-word matches.
const EXACT_WORDS = [
  "puta", "pota", "tae", "tite", "titi", "puki", "pekpek", "tamod", "jakol", "iyot", "bayag", "burat", "gago", "bobo",
  "ulol", "kupal", "shet", "bwisit", "buwisit", "lintik", "cock", "tits", "wtf", "stfu", "kantot", "hindot",
].map(lettersOnly);

// Also matched inside longer text (5+ letters, or very distinctive 4-letter roots).
const ROOTS = [
  "fuck", "shit", "bitch", "pussy", "asshole", "bastard", "cunt", "whore", "slut", "nigger", "nigga", "faggot",
  "putangina", "putang ina", "tangina", "tarantado", "pakshet", "punyeta", "pokpok", "gunggong", "kantot", "hindot",
  "pekpek", "dickhead", "motherfucker", "blowjob", "porn",
]
  .map(lettersOnly)
  .filter((r) => r.length >= 4);

const EXACT = new Set(EXACT_WORDS);

// Greedy longest-first removal of allowlisted place-name phrases (up to 5 words).
const stripAllowlisted = (words, allow) => {
  if (!allow || !allow.size) return words;
  const out = [];
  let i = 0;
  while (i < words.length) {
    let hit = 0;
    for (let n = Math.min(5, words.length - i); n >= 1; n--) {
      if (allow.has(words.slice(i, i + n).join(" "))) {
        hit = n;
        break;
      }
    }
    if (hit) i += hit;
    else out.push(words[i++]);
  }
  return out;
};

const checkProfane = (text, allow) => {
  const plain = plainNormalize(String(text).replace(/[@$!]/g, (c) => LEET[c]));
  if (!plain) return false;
  const rest = stripAllowlisted(plain.split(" "), allow);
  if (rest.some((w) => EXACT.has(lettersOnly(w)))) return true;
  const squeezed = lettersOnly(rest.join(""));
  return ROOTS.some((r) => squeezed.includes(r));
};

// With an allowlist: is this free text vulgar?
const isProfane = (text, allow) => checkProfane(String(text ?? ""), allow);
// Without one: does a name contain any blocked sequence? (builds the allowlist)
const hasBlockedSubstring = (text) => checkProfane(String(text ?? ""), null);
// A single word that is itself a blocked word (never allowlisted, even if it is also a barangay name).
const isBlockedWord = (text) => EXACT.has(lettersOnly(String(text ?? "")));

// ---------------------------------------------------------------------------
// Place index
// ---------------------------------------------------------------------------
const MARINDUQUE_FIRST = ["boac", "mogpog", "gasan", "buenavista", "santa cruz", "torrijos"];

const buildPlaceIndex = (raw) => {
  const munis = raw.m.map(([muni, prov]) => ({
    label: `${muni}, ${prov}`,
    key: plainNormalize(`${muni}, ${prov}`),
    muni: plainNormalize(muni),
    marinduque: prov.toLowerCase() === "marinduque",
  }));
  const countries = raw.c.map((label) => ({ label, key: plainNormalize(label) }));
  const aliases = new Map(Object.entries(raw.a || {}).map(([k, v]) => [plainNormalize(k), v]));
  const allow = new Set((raw.s || []).map((n) => plainNormalize(n)));
  const byKey = new Map(munis.map((p) => [p.key, p.label]));
  const provinces = new Set(raw.m.map(([, prov]) => plainNormalize(prov)));
  const countryByKey = new Map(countries.map((c) => [c.key, c.label]));
  return { munis, countries, aliases, allow, byKey, countryByKey, provinces };
};

// Prefix matches before substring matches; Marinduque municipalities first.
const searchPlaces = (index, query, limit = 8) => {
  const q = plainNormalize(query);
  const pool = index.munis;
  if (!q) {
    return MARINDUQUE_FIRST.map((m) => pool.find((p) => p.marinduque && p.muni === m))
      .filter(Boolean)
      .slice(0, limit)
      .map((p) => p.label);
  }
  const scored = [];
  for (const p of pool) {
    const at = p.key.indexOf(q);
    if (at < 0) continue;
    const prefix = p.muni.startsWith(q) || p.key.startsWith(q);
    scored.push({ p, rank: (prefix ? 0 : 2) + (p.marinduque ? 0 : 1) });
  }
  scored.sort((a, b) => a.rank - b.rank || a.p.label.localeCompare(b.p.label));
  return scored.slice(0, limit).map((s) => s.p.label);
};

const searchCountries = (index, query, limit = 8) => {
  const q = plainNormalize(query);
  const hits = new Map();
  for (const c of index.countries) {
    const at = c.key.indexOf(q);
    if (q && at < 0) continue;
    hits.set(c.label, c.key.startsWith(q) ? 0 : 1);
  }
  if (q) {
    for (const [alias, label] of index.aliases) {
      if (alias.startsWith(q) && !hits.has(label)) hits.set(label, 0);
    }
  }
  return [...hits.entries()]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([label]) => label);
};

// Exact (accent/case-insensitive) match -> the canonical label, else null.
const findLocalPlace = (index, value) => index.byKey.get(plainNormalize(value)) || null;
const findCountry = (index, value) => {
  const key = plainNormalize(value);
  return index.countryByKey.get(key) || index.aliases.get(key) || null;
};

// ---------------------------------------------------------------------------
// Free-text address parts (street, purok, building, landmark)
// ---------------------------------------------------------------------------
const ADDRESS_CHARS = /^[\p{L}\p{N} .,\-'#/()]+$/u;
const URL_LIKE = /(https?:|www\.|:\/\/|\b[a-z0-9-]+\.(com|net|org|ph|io|co|me|ly|gov|edu|info|biz|xyz)\b)/i;
const PHONE_RUN = /[\d][\d\s().-]*\d/g;

const PLACE_ERROR = "Please enter a valid place name";

/**
 * @param {string} raw
 * @param {{ max?: number, min?: number, allow?: Set<string>, required?: boolean }} [opts]
 * @returns {{ ok: true, value: string } | { ok: false, code: string, message: string }}
 */
const validateAddressText = (raw, { max = 100, min = 2, allow, required = false } = {}) => {
  const value = String(raw ?? "").replace(/’/g, "'").replace(/\s+/g, " ").trim();
  if (!value) return required ? fail("REQUIRED", "This field is required.") : { ok: true, value: "" };
  if (value.length < min) return fail("TOO_SHORT", PLACE_ERROR);
  if (value.length > max) return fail("TOO_LONG", `Use ${max} characters or fewer.`);
  if (URL_LIKE.test(value)) return fail("URL", PLACE_ERROR);
  if (!ADDRESS_CHARS.test(value)) return fail("CHARS", PLACE_ERROR);
  if (!/[\p{L}\p{N}]/u.test(value)) return fail("NO_ALNUM", PLACE_ERROR);
  for (const run of value.match(PHONE_RUN) || []) {
    if (run.replace(/\D/g, "").length >= 7) return fail("PHONE", PLACE_ERROR);
  }
  if (/(.)\1{3,}/iu.test(value)) return fail("SPAM", PLACE_ERROR);
  if (/[.,\-'#/()]{3,}/.test(value)) return fail("PUNCT", PLACE_ERROR);
  if (isProfane(value, allow)) return fail("PROFANE", PLACE_ERROR);
  return { ok: true, value };
};

function fail(code, message) {
  return { ok: false, code, message };
}

// A job location: "Boac, Marinduque", an overseas country, Remote, or the
// cascading picker's "Barangay, City, Province, Region". Anything before or
// after the place part must pass the address-text rules.
const validateJobLocation = (index, raw, { max = 100 } = {}) => {
  const value = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!value) return fail("REQUIRED", "Location is required.");
  if (value.length > max) return fail("TOO_LONG", `Use ${max} characters or fewer.`);
  if (/^(remote|work from home|wfh|online)$/i.test(value)) return { ok: true, value: titleCase(value) };
  const exact = findLocalPlace(index, value) || findCountry(index, value);
  if (exact) return { ok: true, value: exact };
  const parts = value.split(",").map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const pair = i + 1 < parts.length ? findLocalPlace(index, `${parts[i]}, ${parts[i + 1]}`) : null;
    const province = index.provinces.has(plainNormalize(parts[i]));
    if (!pair && !province) continue;
    const others = [...parts.slice(0, i), ...parts.slice(i + (pair ? 2 : 1))];
    for (const part of others) {
      const text = validateAddressText(part, { max, allow: index.allow });
      if (!text.ok) return text;
    }
    return { ok: true, value: parts.join(", ") };
  }
  return fail("PLACE_UNKNOWN", PLACE_ERROR);
};

module.exports = {
  PLACE_ERROR,
  stripAccents,
  titleCase,
  plainNormalize,
  isProfane,
  hasBlockedSubstring,
  isBlockedWord,
  buildPlaceIndex,
  searchPlaces,
  searchCountries,
  findLocalPlace,
  findCountry,
  validateAddressText,
  validateJobLocation,
};

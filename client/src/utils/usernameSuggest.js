import { USERNAME_MAX, USERNAME_MIN, isUsernameFormatValid } from "./usernameRules.js";

// Lowercase ASCII letters/digits only: accents folded (ñ -> n), spaces,
// hyphens and any other punctuation removed.
const squash = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const words = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

// Trim to the max length and drop a trailing "." or "_" the cut may leave.
const fit = (s, room = USERNAME_MAX) => s.slice(0, room).replace(/[._]+$/, "");

// Suggestions never contain a date of birth or a contact number: the only
// digits ever added are a single 2-9 tie-breaker.
const SUFFIXES = [2, 3, 4, 5];

function finish(bases) {
  const out = [];
  const add = (c) => {
    if (c && c.length >= USERNAME_MIN && !out.includes(c) && isUsernameFormatValid(c)) out.push(c);
  };
  bases.forEach((b) => add(fit(b)));
  const primary = bases.find((b) => fit(b).length >= USERNAME_MIN);
  if (primary) SUFFIXES.forEach((n) => add(fit(primary, USERNAME_MAX - String(n).length) + n));
  return out;
}

/**
 * Candidate usernames for a person, best first:
 * first.surname, f.surname, firstsurname, first.m.surname, then numbered.
 * Only the first word of the first name is used ("Juan Carlos" -> juan);
 * the surname is squashed ("Dela Cruz" -> delacruz).
 */
export function personUsernameCandidates({ firstName = "", surname = "", middleName = "" } = {}) {
  const first = squash(words(firstName)[0] || "");
  const last = squash(surname);
  const mid = squash(middleName).slice(0, 1);
  if (!first && !last) return [];
  if (!first || !last) return finish([first || last]);
  return finish([
    `${first}.${last}`,
    `${first[0]}.${last}`,
    `${first}${last}`,
    mid ? `${first}.${mid}.${last}` : "",
  ]);
}

const COMPANY_NOISE = new Set([
  "the",
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "co",
  "company",
  "ltd",
  "limited",
  "llc",
  "opc",
]);

/**
 * Candidate usernames from a business name: the first two meaningful words
 * ("Marinduque Foods Inc" -> marinduque.foods).
 */
export function businessUsernameCandidates(name = "") {
  const meaningful = words(name).filter((w) => !COMPANY_NOISE.has(w));
  if (!meaningful.length) return [];
  const [a, b] = meaningful;
  if (!b) return finish([a]);
  return finish([`${a}.${b}`, `${a}${b}`, `${a}_${b}`, a]);
}

// Client mirror of the username format rules in server/utils/username.js.
// The server is the source of truth and re-validates every register request;
// this copy only drives the live checklist. Change both together.
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

// Same list as RESERVED_USERNAMES on the server.
export const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "superadmin",
  "peso",
  "lmdpeso",
  "strampeso",
  "support",
  "help",
  "security",
  "system",
  "root",
  "null",
  "undefined",
  "me",
  "api",
  "staff",
  "moderator",
  "official",
  "webmaster",
]);

// Same normalization as the server: NFKC, trim, lowercase.
export const normalizeUsername = (raw) => String(raw ?? "").normalize("NFKC").trim().toLowerCase();

// Rule ids double as i18n keys (register.usernameRule.<id>).
export const USERNAME_RULE_IDS = ["length", "chars", "edges", "repeats", "digits", "reserved"];

/**
 * Evaluate every rule independently so each checklist item can be green or red.
 * An empty value leaves every rule pending (ok: null).
 * @returns {{id: string, ok: boolean|null}[]}
 */
export function usernameRuleResults(raw) {
  const v = normalizeUsername(raw);
  if (!v) return USERNAME_RULE_IDS.map((id) => ({ id, ok: null }));
  const checks = {
    length: v.length >= USERNAME_MIN && v.length <= USERNAME_MAX,
    chars: /^[a-z0-9._]+$/.test(v),
    edges: /^[a-z0-9]/.test(v) && /[a-z0-9]$/.test(v),
    repeats: !/[._]{2,}/.test(v),
    digits: !/^[0-9]+$/.test(v),
    reserved: !RESERVED_USERNAMES.has(v),
  };
  return USERNAME_RULE_IDS.map((id) => ({ id, ok: checks[id] }));
}

// True when a non-empty value passes every format rule.
export const isUsernameFormatValid = (raw) =>
  Boolean(normalizeUsername(raw)) && usernameRuleResults(raw).every((r) => r.ok === true);

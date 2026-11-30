// Where the session token and cached user live.
//
// "Keep me signed in" on the Login page picks the storage:
//   ticked   -> localStorage   (survives closing the browser; the JWT itself lasts 30 days)
//   unticked -> sessionStorage (ends when the browser or tab is closed)
// Every other sign-in path (register, Google sign-up, activation) keeps the
// long-lived default, which is what the app did before this choice existed.
//
// Reads check both stores, so code that only needs "the current token" does
// not care which one was chosen. Writes without an explicit choice go to the
// store that already holds the token, so a refreshed token (password change,
// add password) keeps the mode the user picked at sign-in.

const TOKEN_KEY = "token";
const USER_KEY = "user";
const EXPIRY_KEY = "tokenExpiry";

const safe = (fn, fallback = null) => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

const defaultStores = () => ({
  local: safe(() => globalThis.localStorage),
  session: safe(() => globalThis.sessionStorage),
});

const read = (store, key) => (store ? safe(() => store.getItem(key)) : null);
const write = (store, key, value) => store && safe(() => store.setItem(key, value));
const remove = (store, key) => store && safe(() => store.removeItem(key));

// The store currently holding the session: session storage only when it has a token.
const activeStore = (stores) => (read(stores.session, TOKEN_KEY) ? stores.session : stores.local);

export const getToken = (stores = defaultStores()) =>
  read(stores.local, TOKEN_KEY) || read(stores.session, TOKEN_KEY) || null;

export const isSessionOnly = (stores = defaultStores()) => Boolean(read(stores.session, TOKEN_KEY));

/**
 * @param {string} token
 * @param {{ persist?: boolean }} [options] persist=true: localStorage, false: sessionStorage,
 *   omitted: keep whichever store already holds the session (localStorage when none does).
 */
export const setToken = (token, options = {}, stores = defaultStores()) => {
  const keepMode = typeof options.persist !== "boolean";
  const target = keepMode ? activeStore(stores) : options.persist ? stores.local : stores.session;
  const other = target === stores.local ? stores.session : stores.local;

  // Move the cached user along with the token so both always live together.
  const user = read(target, USER_KEY) || read(other, USER_KEY);
  remove(other, TOKEN_KEY);
  remove(other, USER_KEY);
  remove(other, EXPIRY_KEY);

  write(target, TOKEN_KEY, token);
  if (user) write(target, USER_KEY, user);
  if (target === stores.local) {
    write(target, EXPIRY_KEY, String(Date.now() + 30 * 24 * 60 * 60 * 1000));
  }
};

export const getStoredUser = (stores = defaultStores()) => {
  const raw = read(stores.session, USER_KEY) || read(stores.local, USER_KEY);
  if (!raw) return null;
  return safe(() => JSON.parse(raw));
};

export const setStoredUser = (userJson, stores = defaultStores()) => {
  write(activeStore(stores), USER_KEY, userJson);
};

export const clearSession = (stores = defaultStores()) => {
  for (const store of [stores.local, stores.session]) {
    remove(store, TOKEN_KEY);
    remove(store, USER_KEY);
    remove(store, EXPIRY_KEY);
  }
};

export const AUTH_STORAGE_KEYS = { TOKEN_KEY, USER_KEY, EXPIRY_KEY };

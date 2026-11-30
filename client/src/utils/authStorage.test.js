import test from "node:test";
import assert from "node:assert/strict";
import { getToken, setToken, getStoredUser, setStoredUser, clearSession, isSessionOnly } from "./authStorage.js";

const makeStore = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
};
const makeStores = () => ({ local: makeStore(), session: makeStore() });

test("persist=true keeps the token in localStorage", () => {
  const s = makeStores();
  setToken("abc", { persist: true }, s);
  assert.equal(s.local.getItem("token"), "abc");
  assert.equal(s.session.getItem("token"), null);
  assert.ok(s.local.getItem("tokenExpiry"));
  assert.equal(isSessionOnly(s), false);
});

test("persist=false keeps the token in sessionStorage only", () => {
  const s = makeStores();
  setToken("abc", { persist: false }, s);
  assert.equal(s.session.getItem("token"), "abc");
  assert.equal(s.local.getItem("token"), null);
  assert.equal(getToken(s), "abc");
  assert.equal(isSessionOnly(s), true);
});

test("switching modes moves the token and user and clears the old store", () => {
  const s = makeStores();
  setToken("one", { persist: true }, s);
  setStoredUser(JSON.stringify({ name: "A" }), s);
  setToken("two", { persist: false }, s);
  assert.equal(s.local.getItem("token"), null);
  assert.equal(s.local.getItem("user"), null);
  assert.equal(s.session.getItem("token"), "two");
  assert.deepEqual(getStoredUser(s), { name: "A" });
});

test("a refreshed token without a choice keeps the current mode", () => {
  const s = makeStores();
  setToken("one", { persist: false }, s);
  setToken("refreshed", {}, s);
  assert.equal(s.session.getItem("token"), "refreshed");
  assert.equal(s.local.getItem("token"), null);
});

test("clearSession empties both stores", () => {
  const s = makeStores();
  setToken("one", { persist: false }, s);
  s.local.setItem("token", "stale");
  clearSession(s);
  assert.equal(getToken(s), null);
  assert.equal(getStoredUser(s), null);
});

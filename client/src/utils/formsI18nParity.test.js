import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const load = (lang) => {
  const text = fs.readFileSync(new URL(`../i18n/locales/${lang}.json`, import.meta.url), "utf8");
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
};
const flatten = (node, prefix = "") =>
  Object.entries(node).flatMap(([key, value]) =>
    value && typeof value === "object" ? flatten(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]]
  );
const scoped = (lang) => Object.fromEntries(flatten(load(lang)).filter(([key]) => key.startsWith("forms.")));

test("forms.* keys exist in en and fil, are non-empty, and keep the same placeholders", () => {
  const en = scoped("en");
  const fil = scoped("fil");
  assert.ok(Object.keys(en).length >= 25);
  assert.deepEqual(Object.keys(fil).sort(), Object.keys(en).sort());
  const placeholders = (text) => (String(text).match(/\{\{\w+\}\}/g) || []).sort().join(",");
  for (const key of Object.keys(en)) {
    assert.notEqual(String(en[key]).trim(), "", `en ${key} is empty`);
    assert.notEqual(String(fil[key]).trim(), "", `fil ${key} is empty`);
    assert.equal(placeholders(fil[key]), placeholders(en[key]), key);
  }
});

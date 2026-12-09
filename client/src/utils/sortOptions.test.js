import test from "node:test";
import assert from "node:assert/strict";
import { alphabetical } from "./sortOptions.js";

test("sorts A to Z and keeps catch-all choices last", () => {
  assert.deepEqual(
    alphabetical(["Others", "Zebra", "Apple", "Prefer not to say", "Mango"]),
    ["Apple", "Mango", "Zebra", "Others", "Prefer not to say"]
  );
});

test("drops repeats ignoring case and blanks", () => {
  assert.deepEqual(alphabetical(["Islam", "islam", " ", "Baptist", "Islam"]), ["Baptist", "Islam"]);
});

test("handles non-arrays", () => {
  assert.deepEqual(alphabetical(undefined), []);
});

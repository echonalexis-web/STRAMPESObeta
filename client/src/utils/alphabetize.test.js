import test from "node:test";
import assert from "node:assert/strict";
import { alphabetize } from "./alphabetize.js";

test("sorts alphabetically and drops repeats that differ only by case or spacing", () => {
  assert.deepEqual(alphabetize(["Mogpog", "boac", "Gasan", "BOAC ", " gasan"]), ["boac", "Gasan", "Mogpog"]);
});

test("catch-all entries go last, in their original order", () => {
  assert.deepEqual(
    alphabetize(["Others / Not Listed", "Zoology", "Not applicable", "Accounting", "Other"]),
    ["Accounting", "Zoology", "Others / Not Listed", "Not applicable", "Other"]
  );
});

test("works on objects through a label getter, keeping the objects", () => {
  const items = [{ id: 2, name: "Cook" }, { id: 1, name: "Baker" }];
  assert.deepEqual(alphabetize(items, (i) => i.name).map((i) => i.id), [1, 2]);
});

test("non-arrays give an empty list", () => {
  assert.deepEqual(alphabetize(undefined), []);
});

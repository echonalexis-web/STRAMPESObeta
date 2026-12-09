import test from "node:test";
import assert from "node:assert/strict";
import { apiPageFor, sliceForPage, clampListPage, paramsForTab, parseTab, scoreTier } from "./idReviewList.js";

const rows = (n) => Array.from({ length: n }, (_, i) => ({ userId: `u${i + 1}` }));

test("10 rows per page sit on the API's pages of 20", () => {
  assert.deepEqual([1, 2, 3, 4].map(apiPageFor), [1, 1, 2, 2]);
  const apiPage = rows(20);
  assert.deepEqual(sliceForPage(apiPage, 1).map((r) => r.userId), rows(10).map((r) => r.userId));
  assert.deepEqual(sliceForPage(apiPage, 2).map((r) => r.userId), rows(20).slice(10).map((r) => r.userId));
  assert.equal(sliceForPage(rows(4), 1).length, 4); // a short last page
  assert.deepEqual(sliceForPage(undefined, 1), []);
});

test("an out-of-range or invalid page is clamped to 1..last", () => {
  assert.equal(clampListPage(9, 25), 3);
  assert.equal(clampListPage(0, 25), 1);
  assert.equal(clampListPage("abc", 25), 1);
  assert.equal(clampListPage(2, 0), 1);
  assert.equal(clampListPage(3, 20), 2); // the last row of page 3 was removed
});

test("choosing a tab sets it in the URL and resets to page 1", () => {
  const params = new URLSearchParams("tab=verified&page=3");
  assert.equal(paramsForTab(params, "rejected").toString(), "tab=rejected");
  assert.equal(paramsForTab(params, "pending").toString(), "");
  assert.equal(paramsForTab(new URLSearchParams("tab=all&page=2&x=1"), "verified").toString(), "tab=verified&x=1");
  assert.equal(parseTab("nonsense"), "pending");
});

test("score chip tiers: green from 80, amber 50-79, red below 50", () => {
  assert.deepEqual([100, 80, 79, 50, 49, 0, undefined].map(scoreTier), ["good", "good", "fair", "fair", "poor", "poor", "none"]);
});

// Pure helpers for the admin ID Review list: tabs in the URL, 10 rows per page on top of the API's fixed pages
// of 20 (GET /admin/government-id takes only status and page), and the score chip tiers. No React.
import { clampPage, parsePage, totalPagesFor } from "./pagination.js";

export const PAGE_SIZE = 10;
export const API_PAGE_SIZE = 20; // server/controllers/governmentIdController.js adminList

export const TABS = [
  { key: "pending", status: "pending_review", label: "Pending", empty: "No pending IDs to review." },
  { key: "verified", status: "verified", label: "Verified", empty: "No verified IDs yet." },
  { key: "rejected", status: "rejected", label: "Rejected", empty: "No rejected IDs." },
  { key: "all", status: "all", label: "All", empty: "No submitted IDs yet." },
];

export const parseTab = (value) => (TABS.some((tab) => tab.key === value) ? value : "pending");
export const tabByKey = (key) => TABS.find((tab) => tab.key === parseTab(key));

// Which API page holds a list page of 10, and which rows of it to show.
export const apiPageFor = (page) => Math.ceil(parsePage(page) / (API_PAGE_SIZE / PAGE_SIZE));
export const sliceForPage = (apiItems, page) => {
  const start = ((parsePage(page) - 1) % (API_PAGE_SIZE / PAGE_SIZE)) * PAGE_SIZE;
  return (Array.isArray(apiItems) ? apiItems : []).slice(start, start + PAGE_SIZE);
};

// The page to show once the total is known: clamped into 1..last (also after a row is removed).
export const clampListPage = (page, total) => clampPage(page, totalPagesFor(total, PAGE_SIZE));

// URL after choosing a tab: the tab is set and the page is dropped (back to page 1).
export const paramsForTab = (params, tab) => {
  const next = new URLSearchParams(params);
  if (parseTab(tab) === "pending") next.delete("tab");
  else next.set("tab", parseTab(tab));
  next.delete("page");
  return next;
};

// Score chip tier: green 80 and up, amber 50-79, red below 50, none when there is no score.
export const scoreTier = (score) => {
  if (!Number.isFinite(score)) return "none";
  if (score >= 80) return "good";
  return score >= 50 ? "fair" : "poor";
};

import { describe, it, expect, beforeEach, vi } from "vitest";
import { useEffect } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import JobBoard from "./JobBoard";
import { AuthContext } from "../context/AuthContext";
import { setViewport } from "../test/viewport";
import { jobAPI } from "../services/api";

vi.mock("../services/api", () => ({
  jobAPI: { searchJobsWithSemantic: vi.fn(), getMyApplications: vi.fn() },
}));
vi.mock("../hooks/useReopenApply", () => ({ default: () => null }));
vi.mock("../components/ApplyModal", () => ({ default: () => null }));
vi.mock("../components/VacancyCard", () => ({ default: ({ job }) => <article>{job.title}</article> }));
// The filter panel is not under test: one button stands in for "the user changed a filter".
vi.mock("../components/JobSearchFilters", () => ({
  default: ({ onSearch }) => <button type="button" onClick={() => onSearch({ q: "welder" })}>Search filters</button>,
}));

const section = (titles, page = 1, totalPages = 1) => ({
  items: titles.map((title) => ({ _id: title, title })),
  total: titles.length,
  page,
  totalPages,
});

const respond = ({ preferred = [], close = [], other = [], preferredPage = 1, preferredPages = 1 } = {}) => ({
  data: {
    total: preferred.length + close.length + other.length,
    hasSkills: true,
    sections: { preferred: section(preferred, preferredPage, preferredPages), close: section(close), other: section(other) },
  },
});

// The current URL query, read back after each render.
const url = { search: "" };
const Probe = () => {
  const { search } = useLocation();
  useEffect(() => {
    url.search = search;
  });
  return null;
};

const renderBoard = (url = "/jobs") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AuthContext.Provider value={{ user: { role: "jobseeker", dateOfBirth: "1990-01-01" }, login: vi.fn() }}>
        <JobBoard />
        <Probe />
      </AuthContext.Provider>
    </MemoryRouter>
  );

const tab = (name) => screen.findByRole("tab", { name: new RegExp(name) });

beforeEach(() => {
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  jobAPI.getMyApplications.mockResolvedValue({ data: [] });
  jobAPI.searchJobsWithSemantic.mockResolvedValue(respond({ preferred: ["Welder"], close: ["Cook"], other: ["Driver", "Clerk"] }));
});

describe("Browse Jobs tabs", () => {
  it("renders only the active tab's jobs, with all three tabs and the total above", async () => {
    renderBoard();
    expect(await screen.findByText("Welder")).toBeTruthy();
    expect(screen.queryByText("Cook")).toBeNull();
    expect(screen.queryByText("Driver")).toBeNull();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    expect(screen.getByText("4 jobs available")).toBeTruthy();
  });

  it("falls back to Close matches when Preferred is empty, then to All jobs", async () => {
    jobAPI.searchJobsWithSemantic.mockResolvedValue(respond({ close: ["Cook"], other: ["Driver"] }));
    const first = renderBoard();
    expect(await screen.findByText("Cook")).toBeTruthy();
    expect((await tab("Close matches")).getAttribute("aria-selected")).toBe("true");
    first.unmount();

    jobAPI.searchJobsWithSemantic.mockResolvedValue(respond({ other: ["Driver"] }));
    renderBoard();
    expect(await screen.findByText("Driver")).toBeTruthy();
    expect((await tab("All jobs")).getAttribute("aria-selected")).toBe("true");
  });

  it("an empty tab is still selectable and shows a friendly message", async () => {
    jobAPI.searchJobsWithSemantic.mockResolvedValue(respond({ close: ["Cook"] }));
    renderBoard();
    await screen.findByText("Cook");
    fireEvent.click(await tab("Preferred"));
    expect(await screen.findByText("No preferred jobs right now")).toBeTruthy();
  });

  it("clicking a tab swaps the panel and the ?tab= param, keeps the other params, and costs no request", async () => {
    jobAPI.searchJobsWithSemantic.mockResolvedValue(respond({ preferred: ["Welder"], close: ["Cook"], other: ["Driver"], preferredPage: 2 }));
    renderBoard("/jobs?q=welder&prefPage=2");
    await screen.findByText("Welder");
    expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(1);

    fireEvent.click(await tab("All jobs"));
    expect(await screen.findByText("Driver")).toBeTruthy();
    expect(screen.queryByText("Welder")).toBeNull();
    await waitFor(() => expect(url.search).toContain("tab=all"));
    expect(url.search).toContain("q=welder");
    expect(url.search).toContain("prefPage=2");
    expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(1);
    expect(document.activeElement.id).toBe("jb-section-other");
  });

  it("opens the tab named in the URL", async () => {
    renderBoard("/jobs?tab=close");
    expect(await screen.findByText("Cook")).toBeTruthy();
    expect((await tab("Close matches")).getAttribute("aria-selected")).toBe("true");
  });

  it("arrow keys move between tabs and show that tab's panel", async () => {
    renderBoard();
    await screen.findByText("Welder");
    fireEvent.keyDown(await tab("Preferred"), { key: "ArrowRight" });
    expect(await screen.findByText("Cook")).toBeTruthy();
    expect((await tab("Close matches")).getAttribute("aria-selected")).toBe("true");
  });

  it("a filter change resets every tab's page to 1 and asks the server again", async () => {
    renderBoard("/jobs?prefPage=3&closePage=2&page=4&tab=close");
    await screen.findByText("Cook");
    expect(jobAPI.searchJobsWithSemantic.mock.calls[0][0]).toMatchObject({ prefPage: 3, closePage: 2, page: 4 });

    fireEvent.click(screen.getByText("Search filters"));
    await waitFor(() => expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(2));
    expect(jobAPI.searchJobsWithSemantic.mock.calls[1][0]).toMatchObject({ q: "welder", prefPage: 1, closePage: 1, page: 1 });
    await waitFor(() => expect(url.search).toContain("q=welder"));
    expect(url.search).not.toContain("prefPage");
    expect(url.search).not.toContain("closePage");
    expect(url.search).toContain("tab=close");
  });

  it("the page controls live in the pill (no separate pager) and move only the active tab",  async () => {
    jobAPI.searchJobsWithSemantic.mockResolvedValue(respond({ preferred: ["Welder"], close: ["Cook"], other: ["Driver"], preferredPages: 3 }));
    renderBoard();
    await screen.findByText("Welder");
    expect(document.querySelector(".jb-pager")).toBeNull();
    expect(screen.getByRole("group", { name: /Preferred for you pages/ })).toBeTruthy();
    expect(screen.getByText("1 / 3")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(2));
    expect(jobAPI.searchJobsWithSemantic.mock.calls[1][0]).toMatchObject({ prefPage: 2, closePage: 1, page: 1 });

    // The other tabs have a single page, so no page controls there.
    fireEvent.click(await tab("All jobs"));
    expect(screen.queryByRole("group", { name: /pages/ })).toBeNull();
  });
});

describe("Browse Jobs on a phone", () => {
  const manyPages = () =>
    jobAPI.searchJobsWithSemantic.mockResolvedValue(respond({ preferred: ["Welder"], close: ["Cook"], other: ["Driver"], preferredPages: 3 }));

  it("uses the docked tab bar instead of the floating pill, and a tab click still sets ?tab=", async () => {
    setViewport(390);
    renderBoard();
    await screen.findByText("Welder");
    expect(document.querySelector(".btb")).toBeTruthy();
    expect(document.querySelector(".sjn")).toBeNull();
    expect(document.querySelector(".jb").className).toContain("jb--has-docked-bar");

    fireEvent.click(await tab("All jobs"));
    expect(await screen.findByText("Driver")).toBeTruthy();
    await waitFor(() => expect(url.search).toContain("tab=all"));
  });

  it("ends the list with the pager card; Next loads the next page, scrolls to the list top and focuses the heading", async () => {
    setViewport(390);
    manyPages();
    renderBoard();
    await screen.findByText("Welder");
    const pager = document.querySelector(".mpg");
    expect(pager).toBeTruthy();
    expect(document.querySelector(".jb-section").lastElementChild).toBe(pager);
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();

    Element.prototype.scrollIntoView.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(2));
    expect(jobAPI.searchJobsWithSemantic.mock.calls[1][0]).toMatchObject({ prefPage: 2, closePage: 1, page: 1 });
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect(document.activeElement.id).toBe("jb-section-preferred");
  });

  it("has no pager card on a tab with one page, and switching tabs returns to the top of the list", async () => {
    setViewport(390);
    manyPages();
    renderBoard();
    await screen.findByText("Welder");
    Element.prototype.scrollIntoView.mockClear();
    fireEvent.click(await tab("Close matches"));
    expect(await screen.findByText("Cook")).toBeTruthy();
    expect(document.querySelector(".mpg")).toBeNull();
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  });

  it("desktop keeps the pill with the page controls inside it", async () => {
    manyPages();
    renderBoard();
    await screen.findByText("Welder");
    expect(document.querySelector(".sjn")).toBeTruthy();
    expect(document.querySelector(".btb")).toBeNull();
    expect(document.querySelector(".mpg")).toBeNull();
    expect(screen.getByText("1 / 3")).toBeTruthy();
  });
});

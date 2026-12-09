import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import JobBoard from "../pages/JobBoard";
import { AuthContext } from "../context/AuthContext";
import { jobAPI } from "../services/api";
import { setViewport } from "../test/viewport";

vi.mock("../services/api", () => ({
  jobAPI: { searchJobsWithSemantic: vi.fn(), getMyApplications: vi.fn() },
}));
vi.mock("../hooks/useReopenApply", () => ({ default: () => null }));
vi.mock("../components/ApplyModal", () => ({ default: () => null }));
vi.mock("../components/VacancyCard", () => ({ default: ({ job }) => <article>{job.title}</article> }));
vi.mock("../hooks/useSystemOptions", () => ({
  useSystemOptions: (category) => ({ options: category === "industry" ? ["Retail", "Tourism"] : ["Full-time", "Part-time"] }),
}));

const section = (titles) => ({ items: titles.map((title) => ({ _id: title, title })), total: titles.length, page: 1, totalPages: 1 });
const response = () => ({
  data: { total: 3, hasSkills: true, sections: { preferred: section(["Welder"]), close: section(["Cook"]), other: section(["Driver"]) } },
});

const renderBoard = (url = "/jobs") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AuthContext.Provider value={{ user: { role: "jobseeker", dateOfBirth: "1990-01-01" }, login: vi.fn() }}>
        <JobBoard />
      </AuthContext.Provider>
    </MemoryRouter>
  );

const filtersButton = () => screen.getByRole("button", { name: /^Filters/ });
const openSheet = async () => {
  await screen.findByText("Welder");
  const button = filtersButton();
  button.focus();
  fireEvent.click(button);
  return screen.findByRole("dialog", { name: "Filters" });
};

beforeEach(() => {
  setViewport(390);
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  jobAPI.getMyApplications.mockResolvedValue({ data: [] });
  jobAPI.searchJobsWithSemantic.mockResolvedValue(response());
});

describe("Job filters as a phone bottom sheet", () => {
  it("the Filters button opens a modal dialog, and the inline panel is not rendered", async () => {
    renderBoard();
    await screen.findByText("Welder");
    expect(document.querySelector(".jsf-panel")).toBeNull();
    const dialog = await openSheet();
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(within(dialog).getByLabelText("Location")).toBeTruthy();
    expect(within(dialog).getByRole("radiogroup")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Show results" })).toBeTruthy();
    // Everything behind it is inert while it is open.
    expect(document.querySelector(".jb").closest("[inert]")).toBeTruthy();
  });

  it("editing a field and then closing discards the draft", async () => {
    renderBoard();
    const dialog = await openSheet();
    fireEvent.change(within(dialog).getByLabelText("Location"), { target: { value: "Boac" } });
    fireEvent.change(within(dialog).getByLabelText("Job type"), { target: { value: "Part-time" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close filters" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(1);

    const again = await openSheet();
    expect(within(again).getByLabelText("Location").value).toBe("");
    expect(within(again).getByLabelText("Job type").value).toBe("");
  });

  it("Show results applies the draft, starts every tab on page 1, and closes the sheet", async () => {
    renderBoard("/jobs?prefPage=3&closePage=2&page=4");
    const dialog = await openSheet();
    fireEvent.change(within(dialog).getByLabelText("Job type"), { target: { value: "Full-time" } });
    fireEvent.click(within(dialog).getByLabelText("Only show jobs where I meet every must-have"));
    expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(1); // nothing applied yet

    fireEvent.click(within(dialog).getByRole("button", { name: "Show results" }));
    await waitFor(() => expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(2));
    expect(jobAPI.searchJobsWithSemantic.mock.calls[1][0]).toMatchObject({
      jobType: "Full-time",
      onlyMeetsRequired: true,
      prefPage: 1,
      closePage: 1,
      page: 1,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("Reset restores the defaults in the draft only", async () => {
    renderBoard("/jobs?jobType=Full-time&location=Boac");
    const dialog = await openSheet();
    expect(within(dialog).getByLabelText("Job type").value).toBe("Full-time");
    fireEvent.click(within(dialog).getByRole("button", { name: "Reset" }));
    expect(within(dialog).getByLabelText("Job type").value).toBe("");
    expect(within(dialog).getByLabelText("Location").value).toBe("");
    expect(jobAPI.searchJobsWithSemantic).toHaveBeenCalledTimes(1); // nothing applied

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const again = await openSheet();
    expect(within(again).getByLabelText("Job type").value).toBe("Full-time"); // still the applied filter
  });

  it("the badge on the Filters button counts the applied filter groups", async () => {
    renderBoard("/jobs?jobType=Full-time&location=Boac&salaryMin=10000");
    await screen.findByText("Welder");
    expect(document.querySelector(".jsf-toggle .jsf-count").textContent).toContain("3");
  });

  it("Esc closes the sheet and focus goes back to the Filters button", async () => {
    renderBoard();
    await openSheet();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(filtersButton());
    expect(document.querySelector("[inert]")).toBeNull();
  });
});

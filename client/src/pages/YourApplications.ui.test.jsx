import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import YourApplications from "./YourApplications";
import { jobAPI } from "../services/api";
import { setViewport } from "../test/viewport";

vi.mock("../services/api", () => ({
  jobAPI: { getMyApplications: vi.fn() },
  displayFileName: (name) => name,
}));
vi.mock("../components/EmployerAvatar", () => ({ default: () => null }));

const reply = (items, counts) => ({ data: { items, totalPages: 1, counts } });
const application = { _id: "a1", status: "pending", createdAt: "2026-01-01", vacancy: { _id: "v1", title: "Welder", location: "Boac", employer: { companyName: "Acme" } } };

const renderPage = () =>
  render(
    <MemoryRouter>
      <YourApplications />
    </MemoryRouter>
  );

beforeEach(() => {
  setViewport(390);
});

describe("Your Applications pager", () => {
  it("is there with no applications: Page 1 of 1, No results, both buttons disabled, and no rows-per-page control", async () => {
    jobAPI.getMyApplications.mockResolvedValue(reply([], { all: 0 }));
    renderPage();
    expect(await screen.findByText("You haven't applied to any jobs yet")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Pagination" })).toBeTruthy();
    expect(screen.getByText("Page 1 of 1")).toBeTruthy();
    expect(screen.getByText("No results")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Previous" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);
    expect(screen.queryByLabelText("Rows per page")).toBeNull();
  });

  it("is there with applications too, and asks the API for 8 per page on a phone", async () => {
    jobAPI.getMyApplications.mockResolvedValue(reply([application], { all: 1, pending: 1 }));
    renderPage();
    expect(await screen.findByText("Welder")).toBeTruthy();
    expect(screen.getByText("Showing 1 to 1 of 1 applications")).toBeTruthy();
    await waitFor(() => expect(jobAPI.getMyApplications).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 8, status: "all" })));
  });
});

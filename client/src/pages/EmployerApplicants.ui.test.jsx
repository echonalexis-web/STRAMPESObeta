import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import EmployerDashboard from "./EmployerDashboard";
import { AuthContext } from "../context/AuthContext";
import { ConfirmContext } from "../components/feedback/context";
import { employerAPI } from "../services/api";

vi.mock("../services/api", () => ({
  API_URL: "http://api.test",
  messageAPI: {},
  employerAPI: {
    getStats: vi.fn(),
    getJobs: vi.fn(),
    getApplicantsForJob: vi.fn(),
    getRankedApplicants: vi.fn(),
    getQualificationTemplates: vi.fn(),
  },
}));
vi.mock("../hooks/useSystemOptions", () => ({ useSystemOptions: () => ({ options: ["Full-time"] }) }));
// The applicants table is unchanged by this feature; a stub keeps the test about navigation.
vi.mock("../components/RankedApplicantsTable", () => ({ default: () => <div data-testid="table" /> }));

const JOBS = [
  { _id: "j1", title: "Welder", location: "Boac", status: "active", slots: 2, createdAt: "2026-01-01" },
  { _id: "j2", title: "Cook", location: "Mogpog", status: "active", slots: 1, createdAt: "2026-02-01" },
];
// Cook has no applicants; Welder has one unreviewed -> Welder sorts first.
const APPLICANTS = { j1: [{ _id: "a1", status: "pending" }], j2: [] };

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext.Provider value={{ user: { role: "employer", verificationStatus: "verified", name: "Acme" } }}>
        <ConfirmContext.Provider value={vi.fn()}>
          <Routes>
            <Route path="/employer" element={<EmployerDashboard />} />
            <Route path="/employer/applicants/*" element={<EmployerDashboard />} />
          </Routes>
        </ConfirmContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>
  );

beforeEach(() => {
  window.scrollTo = vi.fn();
  employerAPI.getStats.mockResolvedValue({ data: { totalApplicants: 1 } });
  employerAPI.getJobs.mockResolvedValue({ data: JOBS });
  employerAPI.getApplicantsForJob.mockImplementation(async (id) => ({ data: APPLICANTS[id] || [] }));
  employerAPI.getRankedApplicants.mockResolvedValue({ data: { applicants: [], total: 0, filteredTotal: 0, disqualifiedCount: 0 } });
  employerAPI.getQualificationTemplates.mockResolvedValue({ data: { templates: [] } });
});

const jobHeading = (name) => screen.findByRole("heading", { level: 2, name });

describe("Applicants tab: job cards -> applicants", () => {
  it("lists jobs as cards (unreviewed first) and fetches no applicants until one is opened", async () => {
    renderAt("/employer/applicants");
    const cards = await screen.findAllByRole("button", { name: /^View applicants for / });
    expect(cards.map((c) => c.getAttribute("aria-label"))).toEqual([
      "View applicants for Welder",
      "View applicants for Cook",
    ]);
    expect(screen.getByText("No applicants yet")).toBeTruthy();
    expect(employerAPI.getRankedApplicants).not.toHaveBeenCalled();
  });

  it("clicking a card opens that job's applicants, and the back button returns to the list", async () => {
    renderAt("/employer/applicants");
    fireEvent.click(await screen.findByRole("button", { name: "View applicants for Cook" }));

    const heading = await jobHeading("Cook");
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText("0 total · 0 shortlisted · 0 hired")).toBeTruthy();
    await waitFor(() => expect(employerAPI.getRankedApplicants).toHaveBeenCalledWith("j2", expect.anything()));
    expect(employerAPI.getRankedApplicants).not.toHaveBeenCalledWith("j1", expect.anything());

    fireEvent.click(screen.getByRole("button", { name: "Back to all jobs" }));
    expect(await screen.findByRole("button", { name: "View applicants for Welder" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2, name: "Cook" })).toBeNull();
    // Same page instance throughout: moving between the list and a job never reloads the dashboard.
    expect(employerAPI.getJobs).toHaveBeenCalledTimes(1);
  });

  it("/employer/applicants/job/:jobId opens the detail directly", async () => {
    renderAt("/employer/applicants/job/j1");
    expect(await jobHeading("Welder")).toBeTruthy();
    expect(screen.getByText("1 total · 0 shortlisted · 0 hired")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to all jobs" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^View applicants for / })).toBeNull();
  });

  it("an unknown job id shows 'Job not found' with a way back", async () => {
    renderAt("/employer/applicants/job/nope");
    expect(await screen.findByRole("heading", { name: "Job not found" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to all jobs" }));
    expect(await screen.findByRole("button", { name: "View applicants for Welder" })).toBeTruthy();
  });

  it("switching to another job resets the status filter, sort and must-haves", async () => {
    renderAt("/employer/applicants/job/j1");
    await jobHeading("Welder");

    fireEvent.change(screen.getByLabelText("Filter applicants by status"), { target: { value: "pending" } });
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "name" } });
    fireEvent.click(screen.getByLabelText(/Meets all must-haves/));
    expect(screen.getByLabelText("Filter applicants by status").value).toBe("pending");
    expect(screen.getByLabelText("Sort").value).toBe("name");
    expect(screen.getByLabelText(/Meets all must-haves/).checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Next job" }));
    await jobHeading("Cook");

    expect(screen.getByLabelText("Filter applicants by status").value).toBe("all");
    expect(screen.getByLabelText("Sort").value).toBe("match");
    expect(screen.getByLabelText(/Meets all must-haves/).checked).toBe(false);
  });
});

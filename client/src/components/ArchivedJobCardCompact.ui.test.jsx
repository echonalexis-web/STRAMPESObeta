import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ArchivedJobRow from "./ArchivedJobRow";
import { shortDateRange, shortLocation } from "../utils/archivedJobs";
import { setViewport } from "../test/viewport";

const item = {
  _id: "j1",
  title: "Store Cashier",
  location: "SAN ISIDRO, BOAC, MARINDUQUE, REGION IV-B (MIMAROPA)",
  status: "closed",
  closeReason: "manual",
  closedBy: "employer",
  postedAt: "2025-10-05T00:00:00Z",
  closedAt: "2025-11-28T00:00:00Z",
  firstApplicantAt: "2025-10-06T00:00:00Z",
  durationDays: 53,
  vacancies: 5,
  filled: 0,
  funnel: { applicants: 1, qualified: 0, shortlisted: 0, hired: 0 },
  hiredCandidates: [],
};

const show = () =>
  render(
    <MemoryRouter>
      <ul>
        <ArchivedJobRow item={item} onViewApplicants={() => {}} />
      </ul>
    </MemoryRouter>
  );

beforeEach(() => setViewport(390));

describe("archived posting card on a phone", () => {
  it("has no View report button and shows the short address, the stats line and the reason chip", () => {
    show();
    expect(screen.queryByRole("button", { name: /view report/i })).toBeNull();
    expect(screen.getByText(/San Isidro, Boac/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/MARINDUQUE|REGION IV-B/);
    expect(screen.getByText("0/5 filled · 1 applicant · 0 hired")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Store Cashier" }).getAttribute("aria-haspopup")).toBe("dialog");
  });

  it("tapping it opens the report with the four funnel tiles and the full address; Esc closes it", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Store Cashier" }));
    const dialog = screen.getByRole("dialog", { name: "Store Cashier" });
    const tiles = within(dialog).getAllByRole("listitem").filter((li) => li.closest(".arc-sheet__funnel"));
    expect(tiles).toHaveLength(4);
    expect(within(dialog).getByText("SAN ISIDRO, BOAC, MARINDUQUE, REGION IV-B (MIMAROPA)")).toBeTruthy();
    expect(within(dialog).getByText("No one was hired for this posting.")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("archived card formatters", () => {
  it("shortLocation keeps barangay and municipality in Title case", () => {
    expect(shortLocation("SAN ISIDRO, BOAC, MARINDUQUE, REGION IV-B (MIMAROPA)")).toBe("San Isidro, Boac");
    expect(shortLocation("Boac")).toBe("Boac");
    expect(shortLocation("")).toBe("");
  });

  it("shortDateRange adds the year only when it is not the current year", () => {
    const now = new Date("2026-12-07T00:00:00Z");
    expect(shortDateRange("2026-10-05T12:00:00Z", "2026-11-28T12:00:00Z", now)).toBe("Oct 5 – Nov 28");
    expect(shortDateRange("2025-10-05T12:00:00Z", "2026-11-28T12:00:00Z", now)).toBe("Oct 5, 2025 – Nov 28");
  });
});

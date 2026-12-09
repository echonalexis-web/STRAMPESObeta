import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ApplicantDetailModal from "./ApplicantDetailModal";

vi.mock("./SecureFileLink", () => ({ default: ({ children }) => <a href="#file">{children}</a> }));
vi.mock("./MatchBreakdownPanel", () => ({ default: () => null }));

const application = {
  _id: "a1",
  status: "under_review",
  createdAt: "2026-12-07T08:00:00.000Z",
  resume: "uploads/resumes/cv.pdf",
  vacancy: { title: "Bookkeeper" },
  applicant: {
    name: "Lesley Romasanta Revilla",
    email: "lesley@example.com",
    phone: "+639091422778",
    address: "SANTA CRUZ, MARINDUQUE",
    skills: [],
    educationalAttainment: "College Undergraduate",
    profile: {
      skills: ["Bookkeeping", "MS Excel"],
      course: "Bachelor of Science in Accountancy (BSA)",
      schoolAttended: "Marinduque State University",
      workHistory: [{ position: "Cashier", companyName: "Local Mart", dateFrom: "2023-01", dateTo: "2024-01" }],
    },
  },
};

const show = (props = {}) => {
  const handlers = { onStatusChange: vi.fn(), onNoteChange: vi.fn(), onSave: vi.fn(), onClose: vi.fn(), onViewResume: vi.fn() };
  render(
    <ApplicantDetailModal application={application} status="under_review" note="" {...handlers} {...props} />
  );
  return handlers;
};

describe("ApplicantDetailModal", () => {
  it("lists the skills held on the profile, not only the older account field", () => {
    show();
    expect(screen.getByText("Bookkeeping")).toBeTruthy();
    expect(screen.getByText("MS Excel")).toBeTruthy();
    expect(screen.queryByText("No skills listed.")).toBeNull();
  });

  it("falls back to the account skills and removes duplicates", () => {
    show({
      application: {
        ...application,
        applicant: { ...application.applicant, skills: ["bookkeeping", "Typing"] },
      },
    });
    expect(screen.getAllByText(/^bookkeeping$/i)).toHaveLength(1);
    expect(screen.getByText("Typing")).toBeTruthy();
  });

  it("says so when the applicant has no skills", () => {
    show({ application: { ...application, applicant: { ...application.applicant, profile: {}, skills: [] } } });
    expect(screen.getByText("No skills listed.")).toBeTruthy();
  });

  it("shows contact, education and work experience", () => {
    show();
    expect(screen.getByRole("dialog", { name: "Lesley Romasanta Revilla" })).toBeTruthy();
    expect(screen.getByText("lesley@example.com")).toBeTruthy();
    expect(screen.getByText("Bachelor of Science in Accountancy (BSA)")).toBeTruthy();
    expect(screen.getByText("Marinduque State University")).toBeTruthy();
    expect(screen.getByText("Cashier")).toBeTruthy();
  });

  it("offers only the moves the flow allows from the current status", () => {
    show();
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["Under review", "Shortlisted", "Rejected"]);
  });

  it("offers Rejected only from shortlisted: the interview is set by scheduling, not picked", () => {
    show({ application: { ...application, status: "shortlisted" }, status: "shortlisted" });
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["Shortlisted", "Rejected"]);
  });

  it("schedules the interview from the status card for a shortlisted applicant", () => {
    const onScheduleInterview = vi.fn();
    const shortlisted = { ...application, status: "shortlisted" };
    show({ application: shortlisted, status: "shortlisted", onScheduleInterview });
    fireEvent.click(screen.getByRole("button", { name: /Schedule interview/ }));
    expect(onScheduleInterview).toHaveBeenCalledWith(shortlisted);
  });

  it("offers no scheduling for an application that is not shortlisted", () => {
    show({ onScheduleInterview: vi.fn() });
    expect(screen.queryByRole("button", { name: /interview/i })).toBeNull();
  });

  it("offers Interviewed only after the interview time, then Hired after that", () => {
    const past = new Date(Date.now() - 3600000).toISOString();
    show({ application: { ...application, status: "interview_scheduled", interview: { scheduledAt: past } }, status: "interview_scheduled" });
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Interview scheduled", "Interviewed", "Rejected"]);
  });

  it("hides Hired while every slot is filled", () => {
    show({ application: { ...application, status: "interviewed" }, status: "interviewed", hireBlocked: true });
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["Interviewed", "Rejected"]);
  });

  it("passes the status, note, save and close actions through", () => {
    const handlers = show();
    fireEvent.change(screen.getByLabelText("Current status"), { target: { value: "shortlisted" } });
    expect(handlers.onStatusChange).toHaveBeenCalledWith("shortlisted");
    fireEvent.change(screen.getByLabelText("Note to applicant"), { target: { value: "Call me" } });
    expect(handlers.onNoteChange).toHaveBeenCalledWith("Call me");
    fireEvent.click(screen.getByRole("button", { name: "Save & Notify" }));
    expect(handlers.onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "View resume" }));
    expect(handlers.onViewResume).toHaveBeenCalledWith("uploads/resumes/cv.pdf");
  });

  it("closes on Escape unless it is saving", () => {
    const first = show();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(first.onClose).toHaveBeenCalledTimes(1);
  });

  it("locks the controls and ignores Escape while saving", () => {
    const handlers = show({ saving: true });
    expect(screen.getByRole("button", { name: "Saving..." })).toHaveProperty("disabled", true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(handlers.onClose).not.toHaveBeenCalled();
  });
});

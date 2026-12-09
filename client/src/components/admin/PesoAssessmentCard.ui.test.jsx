import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import PesoAssessmentCard from "./PesoAssessmentCard";

const checkboxes = () => screen.getAllByRole("checkbox").map((box) => box.parentElement.textContent.trim());

describe("PesoAssessmentCard", () => {
  it("lists the programs in the Rev 3 order with the staff-only heading", () => {
    render(<PesoAssessmentCard assessment={null} onSave={vi.fn()} />);
    expect(screen.getByRole("heading", { name: /for PESO use only/i })).toBeTruthy();
    expect(checkboxes()).toEqual(["SPES", "GIP", "TUPAD", "JobStart", "Others"]);
    expect(screen.queryByText(/Assessed on/)).toBeNull();
  });

  it("shows the saved programs, assessor and assessed date", () => {
    render(
      <PesoAssessmentCard
        assessment={{ eligibleFor: ["GIP", "Others"], othersLabel: "Youth program", assessedBy: "Maria Santos", assessedAt: "2026-03-05T04:00:00.000Z" }}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByRole("checkbox", { name: "GIP" }).checked).toBe(true);
    expect(screen.getByRole("checkbox", { name: "SPES" }).checked).toBe(false);
    expect(screen.getByLabelText(/Specify the other program/i).value).toBe("Youth program");
    expect(screen.getByLabelText(/Assessed by/i).value).toBe("Maria Santos");
    expect(screen.getByText(/Assessed on March 5, 2026/)).toBeTruthy();
  });

  it("shows the Others text box only while Others is ticked", () => {
    render(<PesoAssessmentCard assessment={null} onSave={vi.fn()} />);
    expect(screen.queryByLabelText(/Specify the other program/i)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    expect(screen.getByLabelText(/Specify the other program/i)).toBeTruthy();
  });

  it("saves the ticked programs and the assessor name, then confirms", async () => {
    const onSave = vi.fn().mockResolvedValue({});
    render(<PesoAssessmentCard assessment={null} onSave={onSave} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "SPES" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "TUPAD" }));
    fireEvent.change(screen.getByLabelText(/Assessed by/i), { target: { value: "  Maria Santos " } });
    fireEvent.click(screen.getByRole("button", { name: /Save assessment/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({ eligibleFor: ["SPES", "TUPAD"], othersLabel: "", assessedBy: "Maria Santos" });
    expect((await screen.findByRole("status")).textContent).toMatch(/saved/i);
  });

  it("does not call the server when a program is ticked without an assessor name", async () => {
    const onSave = vi.fn();
    render(<PesoAssessmentCard assessment={null} onSave={onSave} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "GIP" }));
    fireEvent.click(screen.getByRole("button", { name: /Save assessment/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/assessor/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("does not call the server when Others has no text", async () => {
    const onSave = vi.fn();
    render(<PesoAssessmentCard assessment={null} onSave={onSave} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    fireEvent.change(screen.getByLabelText(/Assessed by/i), { target: { value: "Maria" } });
    fireEvent.click(screen.getByRole("button", { name: /Save assessment/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/specify/i);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("sends an empty list (cleared) without needing an assessor", async () => {
    const onSave = vi.fn().mockResolvedValue({});
    render(<PesoAssessmentCard assessment={{ eligibleFor: ["GIP"], assessedBy: "Maria" }} onSave={onSave} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "GIP" }));
    fireEvent.click(screen.getByRole("button", { name: /Save assessment/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ eligibleFor: [], othersLabel: "", assessedBy: "Maria" }));
  });

  it("shows a translated server error and keeps the form", async () => {
    const onSave = vi.fn().mockRejectedValue({ response: { data: { code: "ENUM_INVALID" } } });
    render(<PesoAssessmentCard assessment={null} onSave={onSave} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "GIP" }));
    fireEvent.change(screen.getByLabelText(/Assessed by/i), { target: { value: "Maria" } });
    fireEvent.click(screen.getByRole("button", { name: /Save assessment/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/not allowed/i);
    expect(screen.getByRole("checkbox", { name: "GIP" }).checked).toBe(true);
  });
});

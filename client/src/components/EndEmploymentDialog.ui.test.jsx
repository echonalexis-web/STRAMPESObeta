import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import EndEmploymentDialog from "./EndEmploymentDialog";
import { canEndEmployment, isEmploymentEnded } from "../constants/employmentEnd";

const show = (onConfirm = vi.fn().mockResolvedValue()) => {
  render(<EndEmploymentDialog title="End employment" intro="Mark it as ended." onConfirm={onConfirm} onClose={vi.fn()} />);
  return onConfirm;
};

describe("EndEmploymentDialog", () => {
  it("needs a reason before it saves", () => {
    const onConfirm = show();
    fireEvent.submit(screen.getByRole("dialog").querySelector("form"));
    expect(screen.getByRole("alert").textContent).toMatch(/choose why/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("sends the reason, the last day and the note", async () => {
    const onConfirm = show();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "resigned" } });
    fireEvent.change(screen.getByLabelText("Last day"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: " found another job " } });
    fireEvent.submit(screen.getByRole("dialog").querySelector("form"));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ reason: "resigned", endedAt: "2026-12-01", note: "found another job" }));
  });

  it("shows the server's message when saving fails", async () => {
    show(vi.fn().mockRejectedValue({ response: { data: { message: "This employment is already marked as ended." } } }));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "terminated" } });
    fireEvent.submit(screen.getByRole("dialog").querySelector("form"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already marked as ended/);
  });
});

describe("employment end helpers", () => {
  it("only a hired application whose employment is still going can be ended", () => {
    expect(canEndEmployment({ status: "hired" })).toBe(true);
    expect(canEndEmployment({ status: "Accepted" })).toBe(true);
    expect(canEndEmployment({ status: "hired", employmentEndedAt: "2026-12-01" })).toBe(false);
    expect(canEndEmployment({ status: "shortlisted" })).toBe(false);
    expect(isEmploymentEnded({ employmentEndedAt: "2026-12-01" })).toBe(true);
  });
});

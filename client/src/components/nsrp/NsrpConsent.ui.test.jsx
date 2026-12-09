import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import i18n from "../../i18n";
import NsrpConsent from "./NsrpConsent";
import { makeError } from "../../utils/formErrors";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

describe("NsrpConsent", () => {
  it("shows the Rev 3 certification wording next to the checkbox", () => {
    render(<NsrpConsent value={false} onChange={() => {}} />);
    expect(screen.getByRole("checkbox").id).toBe("nsrpConsent");
    expect(screen.getByText(/all data\/information that I have provided/i)).toBeTruthy();
    expect(screen.getByText(/Skills Registry System/i)).toBeTruthy();
    expect(screen.getByText(/PhilJobNet/i)).toBeTruthy();
  });

  it("emits true when ticked and false when unticked", () => {
    const onChange = vi.fn();
    const { rerender } = render(<NsrpConsent value={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(<NsrpConsent value onChange={onChange} />);
    expect(screen.getByRole("checkbox").checked).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("shows no error when none is passed", () => {
    render(<NsrpConsent value={false} onChange={() => {}} />);
    expect(document.getElementById("nsrpConsent-error")).toBeNull();
    expect(screen.getByRole("checkbox").getAttribute("aria-invalid")).toBeNull();
  });

  it("shows the error when errors.nsrpConsent is passed", () => {
    render(<NsrpConsent value={false} onChange={() => {}} errors={{ nsrpConsent: makeError("wizardErrors.nsrpConsent") }} />);
    const box = screen.getByRole("checkbox");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(box.getAttribute("aria-describedby")).toBe("nsrpConsent-error");
    expect(document.getElementById("nsrpConsent-error").textContent).toContain("Tick the certification box");
  });
});

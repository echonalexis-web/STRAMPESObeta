import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import TextAreaField from "./TextAreaField";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key, opts) => (key === "textArea.counter" ? `${opts.count}/${opts.max}` : key),
  }),
}));

function Harness({ initial = "", maxLength = 500, error }) {
  const [value, setValue] = useState(initial);
  return (
    <TextAreaField
      id="about"
      label="About You"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      maxLength={maxLength}
      error={error}
    />
  );
}

const box = () => screen.getByLabelText("About You");

describe("TextAreaField", () => {
  it("links the label, enforces maxLength and shows the live counter", () => {
    render(<Harness maxLength={20} />);
    expect(box().getAttribute("maxlength")).toBe("20");
    expect(screen.getByText("0/20")).toBeTruthy();
    fireEvent.change(box(), { target: { value: "hello" } });
    expect(screen.getByText("5/20")).toBeTruthy();
  });

  it("defaults to the 500 character limit", () => {
    render(<Harness />);
    expect(box().getAttribute("maxlength")).toBe("500");
    expect(screen.getByText("0/500")).toBeTruthy();
  });

  it("switches the counter to a warning near the limit and at the limit", () => {
    const { rerender } = render(<Harness initial={"a".repeat(10)} maxLength={20} />);
    expect(screen.getByText("10/20").className).toContain("ta-count--ok");
    rerender(<Harness key="near" initial={"a".repeat(19)} maxLength={20} />);
    expect(screen.getByText("19/20").className).toContain("ta-count--near");
    rerender(<Harness key="full" initial={"a".repeat(20)} maxLength={20} />);
    expect(screen.getByText("20/20").className).toContain("ta-count--limit");
  });

  it("announces only on a state change, with text that does not change per keystroke", () => {
    render(<Harness initial={"a".repeat(18)} maxLength={20} />);
    const live = screen.getByRole("status");
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toBe("textArea.nearLimit");
    fireEvent.change(box(), { target: { value: "a".repeat(19) } });
    expect(live.textContent).toBe("textArea.nearLimit");
    fireEvent.change(box(), { target: { value: "a".repeat(20) } });
    expect(live.textContent).toBe("textArea.limitReached");
  });

  it("is quiet while well under the limit", () => {
    render(<Harness initial="short" />);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("describes the field with the counter, and with the error when there is one", () => {
    const { rerender } = render(<Harness />);
    expect(box().getAttribute("aria-describedby")).toBe("about-count");
    expect(box().getAttribute("aria-invalid")).toBeNull();
    rerender(<Harness error="Use 500 characters or fewer." />);
    expect(box().getAttribute("aria-invalid")).toBe("true");
    expect(box().getAttribute("aria-describedby")).toBe("about-error about-count");
    expect(document.getElementById("about-error").textContent).toContain("Use 500 characters or fewer.");
  });
});

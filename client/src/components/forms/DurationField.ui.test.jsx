import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import i18n from "../../i18n";
import DurationField from "./DurationField";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

function Harness({ initial = { value: "", unit: "months" }, onChange, ...props }) {
  const [value, setValue] = useState(initial);
  return (
    <DurationField
      id="looking"
      label="How long have you been looking?"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      {...props}
    />
  );
}

const number = () => screen.getByLabelText(/How long have you been looking\?/, { selector: "input" });
const unit = () => screen.getByLabelText("Unit");

describe("DurationField", () => {
  it("is a labelled group with a numeric input joined to a unit select", () => {
    render(<Harness />);
    const group = screen.getByRole("group", { name: /How long have you been looking\?/ });
    expect(group).toBeTruthy();
    expect(number().getAttribute("inputmode")).toBe("numeric");
    expect(unit().tagName).toBe("SELECT");
    expect(Array.from(unit().options).map((o) => o.textContent)).toEqual(["Days", "Months", "Years"]);
  });

  it("defaults the unit to Months", () => {
    render(<Harness />);
    expect(unit().value).toBe("months");
  });

  it("falls back to Months when the value has no unit", () => {
    render(<DurationField id="looking" label="Looking" value={{ value: "", unit: "" }} onChange={() => {}} />);
    expect(screen.getByLabelText("Unit").value).toBe("months");
  });

  it("keeps digits only, at most two", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.type(number(), "a1.2e5");
    expect(number().value).toBe("12");
    expect(onChange).toHaveBeenLastCalledWith({ value: "12", unit: "months" });
  });

  it("strips non-digits from pasted text", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(number());
    await user.paste("3.5 months");
    expect(number().value).toBe("35");
  });

  it("changing the unit keeps the number", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={{ value: "3", unit: "months" }} onChange={onChange} />);
    await user.selectOptions(unit(), "years");
    expect(onChange).toHaveBeenLastCalledWith({ value: "3", unit: "years" });
    expect(number().value).toBe("3");
  });

  it("shows the parent's error with aria-invalid and aria-describedby", () => {
    render(<Harness error="Enter a number from 1 to 99" required />);
    expect(number().getAttribute("aria-invalid")).toBe("true");
    const describedBy = number().getAttribute("aria-describedby");
    expect(describedBy).toContain("looking-error");
    expect(document.getElementById("looking-error").textContent).toContain("Enter a number from 1 to 99");
  });

  it("shows no error attributes when valid", () => {
    render(<Harness initial={{ value: "3", unit: "months" }} />);
    expect(number().getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByText(/from 1 to 99/)).toBeNull();
  });

  it("required and left empty: the required message appears on blur, not while typing", async () => {
    const user = userEvent.setup();
    render(<Harness required />);
    await user.click(number());
    expect(screen.queryByText("Enter a number from 1 to 99")).toBeNull();
    await user.tab();
    expect(screen.getByText("Enter a number from 1 to 99")).toBeTruthy();
    await user.type(number(), "4");
    expect(screen.queryByText("Enter a number from 1 to 99")).toBeNull();
  });

  it("0 is invalid on blur", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(number(), "0");
    await user.tab();
    expect(screen.getByText("Use a whole number from 1 to 99")).toBeTruthy();
  });

  it("not required and empty: no error", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(number());
    await user.tab();
    expect(screen.queryByRole("paragraph")).toBeNull();
    expect(number().getAttribute("aria-invalid")).toBeNull();
  });

  it("shows the legacy text as a muted hint", () => {
    render(<Harness legacyText="a few weeks" />);
    const hint = screen.getByText("Previously entered: a few weeks");
    expect(number().getAttribute("aria-describedby")).toContain(hint.id);
  });

  it("shows helper text and disables both controls when disabled", () => {
    render(<Harness helperText="Roughly is fine" disabled />);
    expect(screen.getByText("Roughly is fine")).toBeTruthy();
    expect(number().disabled).toBe(true);
    expect(unit().disabled).toBe(true);
  });
});

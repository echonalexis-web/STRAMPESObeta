import { describe, expect, test } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GovernmentIdNumbersField from "./GovernmentIdNumbersField";

const EMPTY = { tin: "", sssGsisNo: "", pagibigNo: "", philhealthNo: "" };

function Harness({ initial = EMPTY, probe }) {
  const [values, setValues] = useState(initial);
  probe.current = values;
  return <GovernmentIdNumbersField variant="profile" values={values} onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))} />;
}
const setup = (initial) => {
  const probe = { current: null };
  const user = userEvent.setup();
  render(<Harness initial={initial} probe={probe} />);
  return { user, probe };
};
const trigger = () => screen.getByRole("button", { name: /which ids do you have/i });

describe("GovernmentIdNumbersField", () => {
  test("nothing selected shows no number fields", () => {
    setup();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(trigger().textContent).toContain("Select your IDs");
  });

  test("selecting TIN shows only the TIN field", async () => {
    const { user } = setup();
    await user.click(trigger());
    await user.click(screen.getByRole("option", { name: /TIN/ }));
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByLabelText(/^TIN/)).toBeTruthy();
    expect(screen.queryByLabelText(/PhilHealth/)).toBeNull();
    // the menu stays open while picking, and the trigger names the single choice
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(trigger().textContent).toContain("TIN");
  });

  test("IDs that already have a value are pre-selected", () => {
    setup({ ...EMPTY, sssGsisNo: "33-1234567-8", philhealthNo: "12-345678901-2" });
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
    expect(screen.getByDisplayValue("33-1234567-8")).toBeTruthy();
    expect(trigger().textContent).toContain("2 selected");
    expect(screen.queryByLabelText(/^TIN/)).toBeNull();
  });

  test("deselecting an ID with a number asks first, then clears the value", async () => {
    const { user, probe } = setup({ ...EMPTY, tin: "123-456-789" });
    await user.click(trigger());
    await user.click(screen.getByRole("option", { name: /TIN/ }));
    expect(screen.getByText("Remove TIN number?")).toBeTruthy();
    expect(probe.current.tin).toBe("123-456-789"); // not cleared until confirmed
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(probe.current.tin).toBe("");
    expect(screen.queryByDisplayValue("123-456-789")).toBeNull();
  });

  test("deselecting an empty ID needs no confirmation", async () => {
    const { user } = setup();
    await user.click(trigger());
    await user.click(screen.getByRole("option", { name: /TIN/ }));
    await user.click(screen.getByRole("option", { name: /TIN/ }));
    expect(screen.queryByText("Remove TIN number?")).toBeNull();
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import i18n from "../../i18n";
import { setViewport, resetViewport } from "../../test/viewport";
import DateField from "./DateField";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

afterEach(() => {
  resetViewport();
});

function Harness({ initial = "", onChange, ...props }) {
  const [value, setValue] = useState(initial);
  return (
    <DateField
      id="dob"
      label="Date of birth"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      {...props}
    />
  );
}

const input = () => screen.getByLabelText(/Date of birth/);
const calendarButton = () => screen.getByRole("button", { name: "Open calendar" });

describe("DateField typing", () => {
  it("masks 03052020 as 03/05/2020 and emits the ISO date once", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.type(input(), "03052020");
    expect(input().value).toBe("03/05/2020");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("2020-03-05");
  });

  it("uses a numeric keyboard and ignores letters", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(input().getAttribute("inputmode")).toBe("numeric");
    await user.type(input(), "0a3x/05");
    expect(input().value).toBe("03/05");
  });

  it("shows 'Enter a real date' on blur for 02/31/2023 and emits nothing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.type(input(), "02312023");
    expect(screen.queryByText("Enter a real date")).toBeNull();
    await user.tab();
    expect(screen.getByText("Enter a real date")).toBeTruthy();
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clears the error as soon as the user edits it into a valid date", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.type(input(), "02312023");
    await user.tab();
    expect(screen.getByText("Enter a real date")).toBeTruthy();
    await user.clear(input());
    await user.type(input(), "02282023");
    expect(screen.queryByText("Enter a real date")).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith("2023-02-28");
  });

  it("asks to finish a partial date on blur", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), "0305");
    await user.tab();
    expect(screen.getByText("Finish the date (mm/dd/yyyy)")).toBeTruthy();
  });

  it("backspace over a slash removes the digit before it", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), "03052");
    expect(input().value).toBe("03/05/2");
    input().setSelectionRange(6, 6); // just after the second slash
    await user.keyboard("{Backspace}");
    expect(input().value).toBe("03/02");
  });

  it("backspace at the end walks back through the digits", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), "0305");
    await user.keyboard("{Backspace}");
    expect(input().value).toBe("03/0");
    await user.keyboard("{Backspace}");
    expect(input().value).toBe("03");
  });

  it("keeps the caret in place when a digit is typed in the middle", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), "0310");
    expect(input().value).toBe("03/10");
    input().setSelectionRange(2, 2);
    await user.keyboard("5");
    expect(input().value).toBe("03/51/0");
    expect(input().selectionStart).toBe(4);
  });

  it("normalizes pasted text: 3/5/2020, 03052020 and 2020-03-05", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    for (const pasted of ["3/5/2020", "03052020", "2020-03-05"]) {
      await user.clear(input());
      await user.click(input());
      await user.paste(pasted);
      expect(input().value).toBe("03/05/2020");
    }
    expect(onChange).toHaveBeenLastCalledWith("2020-03-05");
  });

  it("emits an empty string only when a value is cleared or becomes incomplete", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2020-03-05" onChange={onChange} />);
    expect(input().value).toBe("03/05/2020");
    await user.clear(input());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("DateField hand-typed slashes", () => {
  it("typing 3/5/2020 character by character gives 03/05/2020 and emits once", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.type(input(), "3/");
    expect(input().value).toBe("03/");
    await user.type(input(), "5/");
    expect(input().value).toBe("03/05/");
    await user.type(input(), "2020");
    expect(input().value).toBe("03/05/2020");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("2020-03-05");
  });

  it("typing 3/2020 in a month field gives 03/2020 and emits 2020-03", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness precision="month" onChange={onChange} />);
    await user.type(input(), "3/2020");
    expect(input().value).toBe("03/2020");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("2020-03");
  });

  it("a slash typed first, or twice, is ignored", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.type(input(), "/");
    expect(input().value).toBe("");
    await user.type(input(), "3//");
    expect(input().value).toBe("03/");
    await user.type(input(), "5");
    expect(input().value).toBe("03/5");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the caret after the inserted slash", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), "3/");
    expect(input().selectionStart).toBe(3);
  });

  it("Backspace on a trailing slash only removes the slash", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), "3/");
    await user.keyboard("{Backspace}");
    expect(input().value).toBe("03");
  });
});

describe("DateField rejected keystrokes are not edits", () => {
  it("typing letters into a legacy field neither emits nor hides the hint", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2020-03" onChange={onChange} />);
    await user.type(input(), "abc");
    expect(input().value).toBe("");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("Saved as 2020-03. Type the full date to replace it.")).toBeTruthy();
  });

  it("pasting letters only into a legacy field does nothing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2019" precision="month" onChange={onChange} />);
    await user.click(input());
    await user.paste("hello");
    expect(input().value).toBe("");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("Saved as 2019. Type the month and year to replace it.")).toBeTruthy();
  });

  it("a slash typed into a legacy field does nothing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2020-03" onChange={onChange} />);
    await user.type(input(), "/");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Saved as 2020-03/)).toBeTruthy();
  });

  it("a real digit afterwards still works and clears the hint", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2020-03" onChange={onChange} />);
    await user.type(input(), "ab0");
    expect(input().value).toBe("0");
    expect(screen.queryByText(/Saved as 2020-03/)).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("");
    await user.type(input(), "3052020");
    expect(onChange).toHaveBeenLastCalledWith("2020-03-05");
  });

  it("letters typed into a complete date change nothing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2020-03-05" onChange={onChange} />);
    await user.type(input(), "x");
    expect(input().value).toBe("03/05/2020");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("DateField month precision", () => {
  it("masks 032020 as 03/2020 and emits 2020-03", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness precision="month" onChange={onChange} />);
    await user.type(input(), "032020");
    expect(input().value).toBe("03/2020");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("2020-03");
    expect(screen.getByText("mm/yyyy")).toBeTruthy();
  });

  it("rejects month 13 on blur", async () => {
    const user = userEvent.setup();
    render(<Harness precision="month" />);
    await user.type(input(), "132020");
    await user.tab();
    expect(screen.getByText("Enter a real date")).toBeTruthy();
  });

  it("shows a stored full date as mm/yyyy without emitting", () => {
    const onChange = vi.fn();
    render(<Harness precision="month" initial="2020-03-05" onChange={onChange} />);
    expect(input().value).toBe("03/2020");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("calendar shows a 12-month grid and no day grid; picking a month emits yyyy-mm", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness precision="month" initial="2020-01" onChange={onChange} />);
    await user.click(calendarButton());
    expect(screen.queryByRole("grid")).toBeNull();
    const months = screen.getByRole("group", { name: "Months" });
    expect(within(months).getAllByRole("button")).toHaveLength(12);
    await user.click(within(months).getByRole("button", { name: /March/ }));
    expect(input().value).toBe("03/2020");
    expect(onChange).toHaveBeenLastCalledWith("2020-03");
    expect(screen.queryByRole("group", { name: "Months" })).toBeNull();
  });

  it("disables months outside min and max", async () => {
    const user = userEvent.setup();
    render(<Harness precision="month" initial="2020-06" min="2020-03" max="2020-09" />);
    await user.click(calendarButton());
    const months = screen.getByRole("group", { name: "Months" });
    expect(within(months).getByRole("button", { name: /February/ }).getAttribute("aria-disabled")).toBe("true");
    expect(within(months).getByRole("button", { name: /October/ }).getAttribute("aria-disabled")).toBe("true");
    expect(within(months).getByRole("button", { name: /March/ }).getAttribute("aria-disabled")).not.toBe("true");
  });
});

describe("DateField calendar", () => {
  it("opens from the button, picking a day fills the input and emits", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2024-03-05" onChange={onChange} />);
    expect(calendarButton().getAttribute("aria-haspopup")).toBeTruthy();
    await user.click(calendarButton());
    const grid = screen.getByRole("grid");
    expect(within(grid).getAllByRole("row")).toHaveLength(7); // weekday header + 6 weeks
    expect(within(grid).getAllByRole("columnheader")).toHaveLength(7);
    await user.click(within(grid).getByRole("button", { name: /March 15, 2024/ }));
    expect(input().value).toBe("03/15/2024");
    expect(onChange).toHaveBeenLastCalledWith("2024-03-15");
    expect(screen.queryByRole("grid")).toBeNull();
    expect(document.activeElement).toBe(calendarButton());
  });

  it("marks the selected day and has month and year selects", async () => {
    const user = userEvent.setup();
    render(<Harness initial="2024-03-05" />);
    await user.click(calendarButton());
    const selected = screen.getByRole("button", { name: /March 5, 2024/ });
    expect(selected.getAttribute("aria-selected") ?? selected.closest("[role=gridcell]").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByLabelText("Month").value).toBe("2");
    expect(screen.getByLabelText("Year").value).toBe("2024");
  });

  it("changing the month select changes the visible month", async () => {
    const user = userEvent.setup();
    render(<Harness initial="2024-03-05" />);
    await user.click(calendarButton());
    await user.selectOptions(screen.getByLabelText("Month"), "5");
    expect(screen.getByRole("button", { name: /June 10, 2024/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /March 10, 2024/ })).toBeNull();
  });

  it("defaults the year range to 1950 .. current year + 10", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(calendarButton());
    const years = Array.from(screen.getByLabelText("Year").options).map((o) => Number(o.value));
    expect(years[0]).toBe(1950);
    expect(years[years.length - 1]).toBe(new Date().getFullYear() + 10);
  });

  it("limits the year range to min and max", async () => {
    const user = userEvent.setup();
    render(<Harness initial="2024-03-05" min="2022-05-01" max="2025-01-01" />);
    await user.click(calendarButton());
    const years = Array.from(screen.getByLabelText("Year").options).map((o) => Number(o.value));
    expect(years).toEqual([2022, 2023, 2024, 2025]);
  });

  it("disables days outside min and max and ignores clicks on them", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2024-03-15" min="2024-03-10" max="2024-03-20" onChange={onChange} />);
    await user.click(calendarButton());
    const early = screen.getByRole("button", { name: /March 9, 2024/ });
    const late = screen.getByRole("button", { name: /March 21, 2024/ });
    const ok = screen.getByRole("button", { name: /March 10, 2024/ });
    expect(early.getAttribute("aria-disabled")).toBe("true");
    expect(late.getAttribute("aria-disabled")).toBe("true");
    expect(ok.getAttribute("aria-disabled")).not.toBe("true");
    await user.click(early);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("grid")).toBeTruthy();
  });

  it("Clear empties the field and emits an empty string", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2024-03-05" onChange={onChange} />);
    await user.click(calendarButton());
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(input().value).toBe("");
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("Today picks today's date", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(calendarButton());
    await user.click(screen.getByRole("button", { name: "Today" }));
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    expect(onChange).toHaveBeenLastCalledWith(iso);
  });

  it("Today is disabled when today is outside the range", async () => {
    const user = userEvent.setup();
    render(<Harness min="1990-01-01" max="1990-12-31" />);
    await user.click(calendarButton());
    expect(screen.getByRole("button", { name: "Today" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("Escape closes the calendar and returns focus to the button", async () => {
    const user = userEvent.setup();
    render(<Harness initial="2024-03-05" />);
    await user.click(calendarButton());
    expect(screen.getByRole("grid")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("grid")).toBeNull();
    expect(document.activeElement).toBe(calendarButton());
  });

  it("closes on a click outside", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <Harness initial="2024-03-05" />
        <button type="button">elsewhere</button>
      </div>
    );
    await user.click(calendarButton());
    await user.click(screen.getByRole("button", { name: "elsewhere" }));
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("arrow keys move focus across days and Enter selects", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2024-03-05" onChange={onChange} />);
    await user.click(calendarButton());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /March 5, 2024/ }));
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /March 6, 2024/ }));
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /March 13, 2024/ }));
    await user.keyboard("{ArrowLeft}{ArrowUp}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /March 5, 2024/ }));
    await user.keyboard("{ArrowRight}{Enter}");
    expect(onChange).toHaveBeenLastCalledWith("2024-03-06");
    expect(input().value).toBe("03/06/2024");
  });

  it("uses roving tabindex: only one day is tabbable", async () => {
    const user = userEvent.setup();
    render(<Harness initial="2024-03-05" />);
    await user.click(calendarButton());
    const days = within(screen.getByRole("grid")).getAllByRole("button");
    expect(days.filter((b) => b.getAttribute("tabindex") === "0")).toHaveLength(1);
  });

  it("opens as a bottom sheet on a phone-width viewport", async () => {
    setViewport(390);
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2024-03-05" onChange={onChange} />);
    await user.click(calendarButton());
    expect(screen.getByRole("dialog")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /March 12, 2024/ }));
    expect(onChange).toHaveBeenLastCalledWith("2024-03-12");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not open when disabled", () => {
    render(<Harness disabled />);
    expect(calendarButton().disabled).toBe(true);
    expect(input().disabled).toBe(true);
  });

  it("the calendar button is at least 44px by CSS contract (class on the button)", () => {
    render(<Harness />);
    expect(calendarButton().className).toContain("date-field__button");
  });
});

describe("DateField min / max typed values", () => {
  it("shows the default too-early and too-late messages on blur", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness min="2020-01-01" />);
    await user.type(input(), "12312019");
    await user.tab();
    expect(screen.getByText("Date is too early")).toBeTruthy();
    unmount();
    render(<Harness max="2020-01-01" />);
    await user.type(input(), "01022020");
    await user.tab();
    expect(screen.getByText("Date is too late")).toBeTruthy();
  });

  it("uses the caller's maxMessage and still emits the real date", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness max="2020-01-01" maxMessage="Date can't be in the future" onChange={onChange} />);
    await user.type(input(), "01022020");
    expect(onChange).toHaveBeenLastCalledWith("2020-01-02");
    await user.tab();
    expect(screen.getByText("Date can't be in the future")).toBeTruthy();
  });

  it("re-checks when min changes after blur", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DateField id="to" label="Date of birth" value="2020-03-05" onChange={() => {}} min="2020-01-01" />);
    await user.click(input());
    await user.tab();
    expect(screen.queryByText("Date is too early")).toBeNull();
    rerender(<DateField id="to" label="Date of birth" value="2020-03-05" onChange={() => {}} min="2021-01-01" />);
    expect(screen.getByText("Date is too early")).toBeTruthy();
  });
});

describe("DateField legacy and external values", () => {
  it("never calls onChange on mount, for any legacy shape", () => {
    const onChange = vi.fn();
    render(<Harness initial="2020-03" onChange={onChange} />);
    render(<Harness initial="2019" precision="month" onChange={onChange} id="grad" label="Graduated" />);
    render(<Harness initial="2020-03-05" precision="month" onChange={onChange} id="m" label="Month" />);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows an unreadable stored value as a hint and leaves the input empty", () => {
    render(<Harness initial="2020-03" />);
    expect(input().value).toBe("");
    const hint = screen.getByText("Saved as 2020-03. Type the full date to replace it.");
    expect(input().getAttribute("aria-describedby")).toContain(hint.id);
  });

  it("a legacy value is not an error on blur", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2019" precision="month" required onChange={onChange} />);
    await user.click(input());
    await user.tab();
    expect(screen.queryByText("This field is required.")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("re-syncs the display when the value changes from outside, without emitting", () => {
    const onChange = vi.fn();
    const { rerender } = render(<DateField id="dob" label="Date of birth" value="" onChange={onChange} />);
    expect(input().value).toBe("");
    rerender(<DateField id="dob" label="Date of birth" value="1999-12-31" onChange={onChange} />);
    expect(input().value).toBe("12/31/1999");
    rerender(<DateField id="dob" label="Date of birth" value="" onChange={onChange} />);
    expect(input().value).toBe("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps typed text when the parent does not echo the value", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DateField id="dob" label="Date of birth" value="" onChange={onChange} />);
    await user.type(input(), "03052020");
    expect(input().value).toBe("03/05/2020");
    expect(onChange).toHaveBeenCalledWith("2020-03-05");
  });
});

describe("DateField accessibility and errors", () => {
  it("wires the label, format hint, helper text and error to the input", () => {
    render(<Harness helperText="As on your birth certificate" error="Pick a date" required />);
    expect(screen.getByLabelText(/Date of birth/)).toBe(input());
    expect(input().getAttribute("aria-required")).toBe("true");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    const described = input().getAttribute("aria-describedby").split(" ");
    expect(described).toContain("dob-format");
    expect(described).toContain("dob-helper");
    expect(described).toContain("dob-error");
    expect(document.getElementById("dob-format").textContent).toBe("mm/dd/yyyy");
    expect(document.getElementById("dob-helper").textContent).toBe("As on your birth certificate");
    expect(document.getElementById("dob-error").textContent).toContain("Pick a date");
  });

  it("renders an error entry ({key, params}) through i18n", () => {
    render(<Harness error={{ key: "formErrors.required", params: {} }} />);
    expect(screen.getByText("This field is required.")).toBeTruthy();
  });

  it("has no error attributes when valid", () => {
    render(<Harness />);
    expect(input().getAttribute("aria-invalid")).toBeNull();
    expect(input().getAttribute("aria-describedby")).toBe("dob-format");
  });

  it("the parent's error wins over the local one", async () => {
    const user = userEvent.setup();
    render(<Harness error="Parent says no" />);
    await user.type(input(), "02312023");
    await user.tab();
    expect(screen.getByText("Parent says no")).toBeTruthy();
    expect(screen.queryByText("Enter a real date")).toBeNull();
  });

  it("passes the name through", () => {
    render(<Harness name="dateOfBirth" />);
    expect(input().getAttribute("name")).toBe("dateOfBirth");
  });
});

describe("DateField readOnly (locked value)", () => {
  it("shows the value, is readOnly with aria-readonly, ignores typing and disables the calendar button", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="2000-02-03" readOnly onChange={onChange} />);
    expect(input().value).toBe("02/03/2000");
    expect(input().readOnly).toBe(true);
    expect(input().getAttribute("aria-readonly")).toBe("true");
    await user.type(input(), "1");
    expect(input().value).toBe("02/03/2000");
    expect(onChange).not.toHaveBeenCalled();
    expect(calendarButton().disabled).toBe(true);
  });

  it("ignores a paste (the event still fires on a readonly input) and a change event", () => {
    const onChange = vi.fn();
    render(<Harness initial="2000-02-03" readOnly onChange={onChange} />);
    fireEvent.paste(input(), { clipboardData: { getData: () => "03052020" } });
    fireEvent.change(input(), { target: { value: "01/01/1999" } });
    expect(input().value).toBe("02/03/2000");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores a paste when disabled", () => {
    const onChange = vi.fn();
    render(<Harness initial="2000-02-03" disabled onChange={onChange} />);
    fireEvent.paste(input(), { clipboardData: { getData: () => "03052020" } });
    expect(input().value).toBe("02/03/2000");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("DateField legacy hint wording", () => {
  it("asks for the full date on a day field and for month and year on a month field", () => {
    const { unmount } = render(<Harness initial="2019" />);
    expect(screen.getByText(/Type the full date to replace it/)).toBeTruthy();
    unmount();
    render(<Harness initial="2019" precision="month" />);
    expect(screen.getByText("Saved as 2019. Type the month and year to replace it.")).toBeTruthy();
  });

  it("marks <html> while a calendar is open and clears it when it closes", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(document.documentElement.hasAttribute("data-date-calendar-open")).toBe(false);
    await user.click(calendarButton());
    expect(document.documentElement.hasAttribute("data-date-calendar-open")).toBe(true);
    await user.keyboard("{Escape}");
    expect(document.documentElement.hasAttribute("data-date-calendar-open")).toBe(false);
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import i18n from "../../i18n";
import JobPreferenceRows from "./JobPreferenceRows";
import { makeError } from "../../utils/formErrors";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

const OCCUPATIONS = ["Accountant (General)", "Actor", "Welder"];

function Harness({ initial = [], errors, onSpy, validateOnBlur }) {
  const [value, setValue] = useState(initial);
  return (
    <JobPreferenceRows
      value={value}
      onChange={(next) => { onSpy?.(next); setValue(next); }}
      errors={errors}
      occupationOptions={OCCUPATIONS}
      validateOnBlur={validateOnBlur}
    />
  );
}

const input = (n) => document.getElementById(`jobPreferences-${n}-occupation`);
const addButton = () => screen.queryByRole("button", { name: /Add another occupation/i });

describe("JobPreferenceRows (occupations only)", () => {
  it("starts with one occupation input, the pick hint, the required marker and no industry control", () => {
    const { container } = render(<Harness />);
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(input(0)).toBeTruthy();
    expect(input(1)).toBeNull();
    expect(screen.getByText("Pick 1 to 3, starting with your first choice")).toBeTruthy();
    expect(container.querySelector(".ds-field__required")).toBeTruthy();
    expect(screen.getByRole("group", { name: /Preferred Occupations/i }).id).toBe("jobPreferences");
    expect(document.querySelector("select")).toBeNull();
    expect(screen.queryByLabelText(/industry/i)).toBeNull();
    expect(screen.getByText("1st")).toBeTruthy();
  });

  it("adds up to three occupations with rank badges, hides the add button at three, and the first has no remove button", () => {
    render(<Harness />);
    fireEvent.click(addButton());
    expect(input(1)).toBeTruthy();
    fireEvent.click(addButton());
    expect(input(2)).toBeTruthy();
    expect(addButton()).toBeNull();
    expect(screen.getByText("2nd")).toBeTruthy();
    expect(screen.getByText("3rd")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove occupation 1" })).toBeNull();
    expect(screen.getByRole("button", { name: "Remove occupation 2" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove occupation 3" })).toBeTruthy();
  });

  it("emits { occupation, industry: '' } rows for new entries, in position order", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    fireEvent.change(input(0), { target: { value: "Welder" } });
    expect(seen.at(-1)).toEqual([{ occupation: "Welder", industry: "" }]);
    fireEvent.click(addButton());
    fireEvent.change(input(1), { target: { value: "Actor" } });
    expect(seen.at(-1)).toEqual([{ occupation: "Welder", industry: "" }, { occupation: "Actor", industry: "" }]);
  });

  it("removes an entry and shifts the later ones up, keeping each entry's own saved industry", () => {
    const seen = [];
    render(
      <Harness
        initial={[
          { occupation: "Welder", industry: "Construction" },
          { occupation: "Actor", industry: "Arts" },
          { occupation: "Cook", industry: "" },
        ]}
        onSpy={(v) => seen.push(v)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove occupation 2" }));
    expect(seen.at(-1)).toEqual([{ occupation: "Welder", industry: "Construction" }, { occupation: "Cook", industry: "" }]);
    expect(input(1).value).toBe("Cook");
    expect(input(2)).toBeNull();
    expect(addButton()).toBeTruthy();
  });

  it("keeps a saved industry while the occupation is edited, cleared, or cleared and retyped", () => {
    const seen = [];
    render(<Harness initial={[{ occupation: "Welder", industry: "Construction" }]} onSpy={(v) => seen.push(v)} />);
    fireEvent.change(input(0), { target: { value: "Welder (Arc)" } });
    expect(seen.at(-1)).toEqual([{ occupation: "Welder (Arc)", industry: "Construction" }]);
    fireEvent.change(input(0), { target: { value: "" } });
    expect(seen.at(-1)).toEqual([{ occupation: "", industry: "Construction" }]);
    fireEvent.change(input(0), { target: { value: "Welder" } });
    expect(seen.at(-1)).toEqual([{ occupation: "Welder", industry: "Construction" }]);
  });

  it("removing a row with the remove button drops that row's industry with it", () => {
    const seen = [];
    render(
      <Harness
        initial={[{ occupation: "Welder", industry: "" }, { occupation: "Actor", industry: "Arts" }]}
        onSpy={(v) => seen.push(v)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove occupation 2" }));
    expect(seen.at(-1)).toEqual([{ occupation: "Welder", industry: "" }]);
  });

  it("keeps a duplicate row's saved industry when its occupation is emptied", () => {
    const seen = [];
    render(
      <Harness
        initial={[{ occupation: "Welder", industry: "" }, { occupation: "welder", industry: "Construction" }]}
        onSpy={(v) => seen.push(v)}
      />,
    );
    fireEvent.blur(input(1));
    expect(seen.at(-1)).toEqual([{ occupation: "Welder", industry: "" }, { occupation: "", industry: "Construction" }]);
  });

  it("every input has the same width: row 1 gets a spacer where the others have a remove button", () => {
    const { container } = render(<Harness initial={[{ occupation: "A", industry: "" }, { occupation: "B", industry: "" }]} />);
    const rows = container.querySelectorAll(".nsrp-pref-row");
    expect(rows[0].querySelector(".nsrp-pref-row__spacer")).toBeTruthy();
    expect(rows[1].querySelector(".nsrp-pref-row__remove")).toBeTruthy();
    expect(rows[0].children).toHaveLength(rows[1].children.length);
  });

  it("with an error, the first input is aria-invalid and described by the error, and focus on the fieldset moves to it", () => {
    render(<Harness errors={{ jobPreferences: makeError("wizardErrors.occupations") }} />);
    expect(input(0).getAttribute("aria-invalid")).toBe("true");
    expect(input(0).getAttribute("aria-describedby")).toBe("jobPreferences-error");
    act(() => document.getElementById("jobPreferences").focus());
    expect(document.activeElement).toBe(input(0));
  });

  it("without an error nothing is invalid and the first input is not described", () => {
    render(<Harness />);
    expect(input(0).getAttribute("aria-invalid")).toBeNull();
    expect(input(0).getAttribute("aria-describedby")).toBeNull();
  });

  it("validateOnBlur: leaving the box with no occupation shows the required error; typing clears it", () => {
    render(<Harness validateOnBlur />);
    expect(document.getElementById("jobPreferences-error")).toBeNull();
    fireEvent.blur(input(0));
    expect(document.getElementById("jobPreferences-error").textContent).toContain("at least one preferred occupation");
    expect(input(0).getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(input(0), { target: { value: "Welder" } });
    expect(document.getElementById("jobPreferences-error")).toBeNull();
  });

  it("validateOnBlur: an industry-only row does not count as an occupation", () => {
    render(<Harness validateOnBlur initial={[{ occupation: "", industry: "Construction" }]} />);
    fireEvent.blur(input(0));
    expect(document.getElementById("jobPreferences-error")).toBeTruthy();
  });

  it("without validateOnBlur (Edit profile) an empty list is allowed on blur", () => {
    render(<Harness />);
    fireEvent.blur(input(0));
    expect(document.getElementById("jobPreferences-error")).toBeNull();
  });

  it("does not emit anything for an untouched saved list (loaded rows keep their industry)", () => {
    const seen = [];
    render(<Harness initial={[{ occupation: "Actor", industry: "Arts" }]} onSpy={(v) => seen.push(v)} />);
    expect(input(0).value).toBe("Actor");
    expect(seen).toHaveLength(0);
  });

  it("removes a duplicate (any case) from its slot when focus leaves, with a visible message", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    fireEvent.change(input(0), { target: { value: "Welder" } });
    fireEvent.click(addButton());
    fireEvent.change(input(1), { target: { value: "  welder " } });
    fireEvent.blur(input(1));
    expect(seen.at(-1)).toEqual([{ occupation: "Welder", industry: "" }]);
    expect(document.getElementById("jobPreferences-note").textContent).toContain("already in your list");
    // the slot is still there, empty
    expect(input(1).value).toBe("");
    // typing something else clears the message
    fireEvent.change(input(1), { target: { value: "Actor" } });
    expect(document.getElementById("jobPreferences-note").textContent).toBe("");
  });

  it("lets the person type past a prefix of another choice (only a finished duplicate is removed)", () => {
    const seen = [];
    render(<Harness initial={[{ occupation: "Welder", industry: "" }]} onSpy={(v) => seen.push(v)} />);
    fireEvent.click(addButton());
    fireEvent.change(input(1), { target: { value: "Welder" } });
    fireEvent.change(input(1), { target: { value: "Welder Assistant" } });
    fireEvent.blur(input(1));
    expect(seen.at(-1)).toEqual([{ occupation: "Welder", industry: "" }, { occupation: "Welder Assistant", industry: "" }]);
  });

  it("shows every saved row (up to three) on load", () => {
    render(<Harness initial={[{ occupation: "Actor", industry: "" }, { occupation: "Welder", industry: "" }]} />);
    expect(input(0).value).toBe("Actor");
    expect(input(1).value).toBe("Welder");
    expect(input(2)).toBeNull();
  });

  it("renders the jobPreferences error on the group", () => {
    render(<Harness errors={{ jobPreferences: makeError("wizardErrors.occupations") }} />);
    const group = document.getElementById("jobPreferences");
    expect(group.tagName).toBe("FIELDSET");
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(group.getAttribute("aria-describedby")).toContain("jobPreferences-error");
    expect(document.getElementById("jobPreferences-error")).toBeTruthy();
  });
});

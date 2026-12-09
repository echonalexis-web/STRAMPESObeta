import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import i18n from "../../i18n";
import TwentyFirstCenturySkills from "./TwentyFirstCenturySkills";
import { TWENTY_FIRST_CENTURY_SKILLS } from "../../constants/nsrpOptions";
import { nsrpOptionsFor } from "../../utils/skillCatalog";
import { makeError } from "../../utils/formErrors";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

function Harness({ initial = [], errors, onSpy, required }) {
  const [value, setValue] = useState(initial);
  return (
    <TwentyFirstCenturySkills
      value={value}
      onChange={(next) => { onSpy?.(next); setValue(next); }}
      errors={errors}
      required={required}
    />
  );
}

const pill = (name) => screen.getByRole("button", { name });
const pills = () => Array.from(document.querySelectorAll(".chip-select__pill"));

describe("TwentyFirstCenturySkills", () => {
  it("is a collapsible group with the Rev 3 skills as pills, in form order, id twentyFirstCenturySkills", () => {
    render(<Harness />);
    const group = screen.getByRole("group", { name: /21st Century Skills/i });
    expect(group.id).toBe("twentyFirstCenturySkills");
    // the pills show the shared catalog's labels, in the form's order
    expect(pills().map((b) => b.textContent)).toEqual(nsrpOptionsFor("twentyFirstCentury").map((option) => option.label));
    expect(nsrpOptionsFor("twentyFirstCentury").map((option) => option.value)).toEqual(TWENTY_FIRST_CENTURY_SKILLS);
    expect(screen.getByText("Choose 5 skills you are good at")).toBeTruthy();
  });

  it("is open until five are chosen, and the header toggle has the id twentyFirstCenturySkills-toggle", () => {
    render(<Harness initial={["Innovation", "Team Work"]} />);
    const toggle = document.getElementById("twentyFirstCenturySkills-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });

  it("shows an n of 5 badge", () => {
    render(<Harness initial={["Innovation", "Team Work"]} />);
    expect(screen.getByText("2 of 5")).toBeTruthy();
  });

  it("blocks a sixth pick: the unchosen pills are disabled at five, with the hint, and free again after a deselect", () => {
    const five = TWENTY_FIRST_CENTURY_SKILLS.slice(0, 5);
    const seen = [];
    render(<Harness initial={five} onSpy={(v) => seen.push(v)} />);
    // five saved on load: folded into chips
    expect(document.getElementById("twentyFirstCenturySkills-toggle").getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(document.getElementById("twentyFirstCenturySkills-toggle"));
    const on = pills().filter((b) => b.getAttribute("aria-pressed") === "true");
    const off = pills().filter((b) => b.getAttribute("aria-pressed") === "false");
    expect(on).toHaveLength(5);
    expect(on.every((b) => !b.disabled)).toBe(true);
    expect(off.every((b) => b.disabled)).toBe(true);
    expect(screen.getByText("You can pick 5 (deselect one to change)")).toBeTruthy();
    fireEvent.click(off[0]);
    expect(seen).toHaveLength(0);
    fireEvent.click(on[0]);
    expect(seen.at(-1)).toHaveLength(4);
    expect(pills().every((b) => !b.disabled)).toBe(true);
    expect(screen.getByText("4 of 5")).toBeTruthy();
  });

  it("folds into removable chips by itself the first time five are reached", () => {
    render(<Harness initial={TWENTY_FIRST_CENTURY_SKILLS.slice(0, 4)} />);
    const toggle = document.getElementById("twentyFirstCenturySkills-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(pill(TWENTY_FIRST_CENTURY_SKILLS[4]));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(5);
  });

  it("does not fold by itself when the person already used the header", () => {
    render(<Harness initial={TWENTY_FIRST_CENTURY_SKILLS.slice(0, 4)} />);
    const toggle = document.getElementById("twentyFirstCenturySkills-toggle");
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    fireEvent.click(pill(TWENTY_FIRST_CENTURY_SKILLS[4]));
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });

  it("removes a skill from a chip while folded", () => {
    const five = TWENTY_FIRST_CENTURY_SKILLS.slice(0, 5);
    const seen = [];
    render(<Harness initial={five} onSpy={(v) => seen.push(v)} />);
    fireEvent.click(screen.getByRole("button", { name: `Remove ${five[0]}` }));
    expect(seen.at(-1)).toEqual(five.slice(1));
    expect(screen.getByText("4 of 5")).toBeTruthy();
  });

  it("emits the new list in the order picked", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    fireEvent.click(pill("Planning and Organizing"));
    fireEvent.click(pill("Innovation"));
    expect(seen.at(-1)).toEqual(["Planning and Organizing", "Innovation"]);
  });

  it("loads a checkbox-era draft (plain array of the same strings) as chips and a count", () => {
    render(<Harness initial={["Innovation", "Team Work", "Multitasking", "Work Ethics", "Self Motivation"]} />);
    expect(screen.getByText("5 of 5")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Innovation" })).toBeTruthy();
  });

  it("marks the group required only when the page asks for it", () => {
    const { container, rerender } = render(<Harness />);
    expect(container.querySelector(".ds-field__required")).toBeNull();
    rerender(<Harness required />);
    expect(container.querySelector(".ds-field__required")).toBeTruthy();
  });

  it("shows the inline error, wires aria to it and opens the section", () => {
    const five = TWENTY_FIRST_CENTURY_SKILLS.slice(0, 5);
    const error = makeError("wizardErrors.twentyFirstCenturySkills", { count: 5 });
    const { rerender } = render(<Harness initial={five} />);
    const toggle = document.getElementById("twentyFirstCenturySkills-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    rerender(<Harness initial={five} errors={{ twentyFirstCenturySkills: error }} />);
    const group = screen.getByRole("group", { name: /21st Century Skills/i });
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(group.getAttribute("aria-describedby")).toContain("twentyFirstCenturySkills-error");
    expect(group.getAttribute("tabindex")).toBe("-1");
    expect(document.getElementById("twentyFirstCenturySkills-error").textContent).toContain("Pick 5 skills");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });
});

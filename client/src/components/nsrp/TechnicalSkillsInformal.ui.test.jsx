import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import i18n from "../../i18n";
import TechnicalSkillsInformal from "./TechnicalSkillsInformal";
import { TECHNICAL_SKILLS_INFORMAL } from "../../constants/nsrpOptions";
import { nsrpOptionsFor } from "../../utils/skillCatalog";

// The pills show the shared catalog's label for each of the form's options ("Auto Mechanic" -> "Auto Mechanics").
const SHOWN = Object.fromEntries(nsrpOptionsFor("technicalInformal").map((option) => [option.value, option.label]));
const shown = (name) => SHOWN[name] || name;
import { makeError } from "../../utils/formErrors";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

function Harness({ initial = { technicalSkillsInformal: [], technicalSkillsOther: "" }, errors, onSpy }) {
  const [value, setValue] = useState(initial);
  return (
    <TechnicalSkillsInformal
      value={value}
      onChange={(next) => { onSpy?.(next); setValue(next); }}
      errors={errors}
    />
  );
}

const pills = () => Array.from(document.querySelectorAll(".chip-select__pill"));
const toggle = () => document.getElementById("technicalSkillsInformal-toggle");
const open = () => fireEvent.click(toggle());
const pill = (name) => pills().find((b) => b.textContent === name);

describe("TechnicalSkillsInformal", () => {
  it("is collapsed by default with 'None chosen yet', and lists the options in Rev 3 order as pills", () => {
    render(<Harness />);
    expect(screen.getByRole("group", { name: /without formal training/i }).id).toBe("technicalSkillsInformal");
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("None chosen yet")).toBeTruthy();
    expect(pills().map((b) => b.textContent)).toEqual(TECHNICAL_SKILLS_INFORMAL.map(shown));
  });

  it("opens by default when there are saved selections, and shows each as a chip when folded", () => {
    render(<Harness initial={{ technicalSkillsInformal: ["Welding", "Cooking"], technicalSkillsOther: "" }} />);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("2 selected")).toBeTruthy();
    open();
    expect(screen.getByRole("button", { name: "Remove Welding" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Cooking" })).toBeTruthy();
  });

  it("keeps a saved value that is no longer an option (legacy) as a chip", () => {
    render(<Harness initial={{ technicalSkillsInformal: ["Old Skill Name"], technicalSkillsOther: "" }} />);
    open();
    expect(screen.getByRole("button", { name: "Remove Old Skill Name" })).toBeTruthy();
  });

  it("shows the text box only while Others is picked, requires it, and clears it when Others is removed", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    expect(document.getElementById("technicalSkillsOther")).toBeNull();
    open();
    fireEvent.click(pill("Others"));
    const input = document.getElementById("technicalSkillsOther");
    expect(input).toBeTruthy();
    expect(input.getAttribute("aria-required")).toBe("true");
    fireEvent.change(input, { target: { value: "Blacksmithing" } });
    expect(seen.at(-1)).toEqual({ technicalSkillsInformal: ["Others"], technicalSkillsOther: "Blacksmithing" });
    fireEvent.click(pill("Others"));
    expect(seen.at(-1)).toEqual({ technicalSkillsInformal: [], technicalSkillsOther: "" });
    expect(document.getElementById("technicalSkillsOther")).toBeNull();
  });

  it("keeps the Others text box visible while the section is folded", () => {
    render(<Harness initial={{ technicalSkillsInformal: ["Others"], technicalSkillsOther: "Pottery" }} />);
    open();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("technicalSkillsOther").value).toBe("Pottery");
  });

  it("flags an empty Others text when the box loses focus", () => {
    render(<Harness initial={{ technicalSkillsInformal: ["Others"], technicalSkillsOther: "" }} />);
    const input = document.getElementById("technicalSkillsOther");
    expect(input.getAttribute("aria-invalid")).toBeNull();
    fireEvent.blur(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById("technicalSkillsOther-error").textContent).toContain("Specify your other technical skill");
    fireEvent.change(input, { target: { value: "x" } });
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("emits picked skills as a list, in the order picked, with no limit", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    open();
    fireEvent.click(pill("Welding"));
    fireEvent.click(pill("Cooking"));
    expect(seen.at(-1)).toEqual({ technicalSkillsInformal: ["Welding", "Cooking"], technicalSkillsOther: "" });
    TECHNICAL_SKILLS_INFORMAL.slice(2, 9).forEach((name) => name !== "Others" && fireEvent.click(pill(shown(name))));
    expect(pills().filter((b) => b.disabled)).toHaveLength(0);
  });

  it("renders the Others error from the page on the technicalSkillsOther input", () => {
    render(
      <Harness
        initial={{ technicalSkillsInformal: ["Others"], technicalSkillsOther: "" }}
        errors={{ technicalSkillsOther: makeError("wizardErrors.technicalSkillsOther") }}
      />,
    );
    const input = document.getElementById("technicalSkillsOther");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("technicalSkillsOther-error");
    expect(document.getElementById("technicalSkillsOther-error")).toBeTruthy();
  });
});

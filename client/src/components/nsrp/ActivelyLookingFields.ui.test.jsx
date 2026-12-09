import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import i18n from "../../i18n";
import ActivelyLookingFields from "./ActivelyLookingFields";
import { makeError } from "../../utils/formErrors";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

const EMPTY = { activelyLookingForWork: null, lookingDuration: "", willingToWorkImmediately: null, availableWhen: "" };

function Harness({ initial = EMPTY, errors, onSpy }) {
  const [value, setValue] = useState(initial);
  return (
    <ActivelyLookingFields
      value={value}
      onChange={(next) => { onSpy?.(next); setValue(next); }}
      errors={errors}
    />
  );
}

const radio = (group, label) => {
  const fieldset = document.getElementById(group);
  return Array.from(fieldset.querySelectorAll("input[type=radio]")).find((r) => r.labels[0].textContent.trim() === label);
};

describe("ActivelyLookingFields", () => {
  it("renders two yes/no groups with the field names as ids", () => {
    render(<Harness />);
    expect(document.getElementById("activelyLookingForWork").tagName).toBe("FIELDSET");
    expect(document.getElementById("willingToWorkImmediately").tagName).toBe("FIELDSET");
    expect(screen.getAllByRole("radio")).toHaveLength(4);
  });

  it("puts the two yes/no questions in one row, with the follow-ups under it", () => {
    render(<Harness initial={{ ...EMPTY, activelyLookingForWork: true, willingToWorkImmediately: false }} />);
    const row = document.querySelector(".nsrp-looking__row");
    expect(row.contains(document.getElementById("activelyLookingForWork"))).toBe(true);
    expect(row.contains(document.getElementById("willingToWorkImmediately"))).toBe(true);
    expect(row.contains(document.getElementById("lookingDuration"))).toBe(false);
    expect(row.contains(document.getElementById("availableWhen"))).toBe(false);
    expect(row.nextElementSibling.contains(document.getElementById("lookingDuration"))).toBe(true);
  });

  it("shows the duration field (number + unit) only for yes, and saves it as text like '3 months'", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    expect(document.getElementById("lookingDuration")).toBeNull();
    fireEvent.click(radio("activelyLookingForWork", "Yes"));
    expect(seen.at(-1).activelyLookingForWork).toBe(true);
    const group = screen.getByRole("group", { name: /How long have you been looking/i });
    expect(group).toBeTruthy();
    expect(document.getElementById("lookingDuration").value).toBe("");
    expect(document.getElementById("lookingDuration-unit").value).toBe("months");
    fireEvent.change(document.getElementById("lookingDuration"), { target: { value: "3" } });
    expect(seen.at(-1).lookingDuration).toBe("3 months");
    fireEvent.change(document.getElementById("lookingDuration-unit"), { target: { value: "years" } });
    expect(seen.at(-1).lookingDuration).toBe("3 years");
    fireEvent.change(document.getElementById("lookingDuration"), { target: { value: "1" } });
    expect(seen.at(-1).lookingDuration).toBe("1 year");
  });

  it("clears the duration when switching to no, and shows it empty when switching back to yes", () => {
    const seen = [];
    render(<Harness initial={{ ...EMPTY, activelyLookingForWork: true, lookingDuration: "3 months" }} onSpy={(v) => seen.push(v)} />);
    expect(document.getElementById("lookingDuration").value).toBe("3");
    fireEvent.click(radio("activelyLookingForWork", "No"));
    expect(seen.at(-1).activelyLookingForWork).toBe(false);
    expect(seen.at(-1).lookingDuration).toBe("");
    expect(document.getElementById("lookingDuration")).toBeNull();
    fireEvent.click(radio("activelyLookingForWork", "Yes"));
    expect(document.getElementById("lookingDuration").value).toBe("");
    expect(document.getElementById("lookingDuration-unit").value).toBe("months");
    expect(seen.at(-1).lookingDuration).toBe("");
  });

  it("keeps a unit picked before the number, and emits nothing readable until a number is typed", () => {
    const seen = [];
    render(<Harness initial={{ ...EMPTY, activelyLookingForWork: true }} onSpy={(v) => seen.push(v)} />);
    fireEvent.change(document.getElementById("lookingDuration-unit"), { target: { value: "days" } });
    expect(document.getElementById("lookingDuration-unit").value).toBe("days");
    expect(seen.at(-1).lookingDuration).toBe("");
    fireEvent.change(document.getElementById("lookingDuration"), { target: { value: "10" } });
    expect(seen.at(-1).lookingDuration).toBe("10 days");
  });

  it("reads an old free-text duration that is a number and a unit, but keeps the stored text until it is changed", () => {
    const seen = [];
    render(<Harness initial={{ ...EMPTY, activelyLookingForWork: true, lookingDuration: "about 3 mos" }} onSpy={(v) => seen.push(v)} />);
    expect(document.getElementById("lookingDuration").value).toBe("3");
    expect(document.getElementById("lookingDuration-unit").value).toBe("months");
    expect(seen).toHaveLength(0);
  });

  it("shows an old free-text duration it cannot read as a hint and does not overwrite it until a number is typed", () => {
    const seen = [];
    render(<Harness initial={{ ...EMPTY, activelyLookingForWork: true, lookingDuration: "a few weeks" }} onSpy={(v) => seen.push(v)} />);
    expect(document.getElementById("lookingDuration").value).toBe("");
    expect(screen.getByText(/Previously entered: a few weeks/)).toBeTruthy();
    fireEvent.change(document.getElementById("lookingDuration-unit"), { target: { value: "years" } });
    expect(seen).toHaveLength(0);
    fireEvent.change(document.getElementById("lookingDuration"), { target: { value: "2" } });
    expect(seen.at(-1).lookingDuration).toBe("2 years");
    expect(screen.queryByText(/Previously entered/)).toBeNull();
  });

  it("renders the duration error from the page on the number input", () => {
    render(
      <Harness
        initial={{ ...EMPTY, activelyLookingForWork: true }}
        errors={{ lookingDuration: makeError("wizardErrors.lookingDuration") }}
      />,
    );
    const number = document.getElementById("lookingDuration");
    expect(number.getAttribute("aria-invalid")).toBe("true");
    expect(number.getAttribute("aria-describedby")).toContain("lookingDuration-error");
    expect(document.getElementById("lookingDuration-error").textContent).toContain("1 to 99");
  });

  it("shows availableWhen only for no", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    expect(document.getElementById("availableWhen")).toBeNull();
    fireEvent.click(radio("willingToWorkImmediately", "No"));
    expect(seen.at(-1).willingToWorkImmediately).toBe(false);
    fireEvent.change(document.getElementById("availableWhen"), { target: { value: "January" } });
    expect(seen.at(-1).availableWhen).toBe("January");
    fireEvent.click(radio("willingToWorkImmediately", "Yes"));
    expect(seen.at(-1).willingToWorkImmediately).toBe(true);
    expect(seen.at(-1).availableWhen).toBe("");
    expect(document.getElementById("availableWhen")).toBeNull();
  });

  it("reflects saved answers", () => {
    render(<Harness initial={{ activelyLookingForWork: true, lookingDuration: "1 year", willingToWorkImmediately: false, availableWhen: "March" }} />);
    expect(radio("activelyLookingForWork", "Yes").checked).toBe(true);
    expect(radio("willingToWorkImmediately", "No").checked).toBe(true);
    expect(document.getElementById("lookingDuration").value).toBe("1");
    expect(document.getElementById("lookingDuration-unit").value).toBe("years");
    expect(document.getElementById("availableWhen").value).toBe("March");
  });

  it("renders inline errors with the exact field ids", () => {
    render(
      <Harness
        initial={{ ...EMPTY, willingToWorkImmediately: false }}
        errors={{
          activelyLookingForWork: makeError("wizardErrors.activelyLookingForWork"),
          willingToWorkImmediately: makeError("wizardErrors.willingToWorkImmediately"),
          availableWhen: makeError("wizardErrors.availableWhen"),
        }}
      />,
    );
    for (const name of ["activelyLookingForWork", "willingToWorkImmediately"]) {
      const group = document.getElementById(name);
      expect(group.getAttribute("aria-invalid")).toBe("true");
      expect(group.getAttribute("aria-describedby")).toContain(`${name}-error`);
      expect(document.getElementById(`${name}-error`)).toBeTruthy();
    }
    const when = document.getElementById("availableWhen");
    expect(when.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById("availableWhen-error")).toBeTruthy();
  });
});

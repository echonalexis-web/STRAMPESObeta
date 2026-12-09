import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import i18n from "../../i18n";
import LanguageCertifications from "./LanguageCertifications";
import { LANGUAGE_TESTS } from "../../constants/nsrpOptions";
import { makeError } from "../../utils/formErrors";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

const EMPTY = { tests: [], othersLabel: "", validityDate: "" };

function Harness({ initial = EMPTY, errors, onSpy }) {
  const [value, setValue] = useState(initial);
  return (
    <LanguageCertifications
      value={value}
      onChange={(next) => { onSpy?.(next); setValue(next); }}
      errors={errors}
    />
  );
}

describe("LanguageCertifications", () => {
  it("lists the tests in Rev 3 order inside a fieldset", () => {
    render(<Harness />);
    expect(screen.getAllByRole("checkbox").map((c) => c.value)).toEqual(LANGUAGE_TESTS);
    expect(screen.getByRole("group", { name: /language test certificates/i }).tagName).toBe("FIELDSET");
  });

  it("shows the Others label box only when Others is ticked and clears it when unticked", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    expect(document.getElementById("languageOthersLabel")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    fireEvent.change(document.getElementById("languageOthersLabel"), { target: { value: "DELF" } });
    expect(seen.at(-1)).toEqual({ tests: ["Others"], othersLabel: "DELF", validityDate: "" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    expect(seen.at(-1)).toEqual({ tests: [], othersLabel: "", validityDate: "" });
    expect(document.getElementById("languageOthersLabel")).toBeNull();
  });

  it("emits the validity date (typed as mm/dd/yyyy into the shared DateField) and keeps the other fields", async () => {
    const user = userEvent.setup();
    const seen = [];
    render(<Harness initial={{ tests: [LANGUAGE_TESTS[0]], othersLabel: "", validityDate: "" }} onSpy={(v) => seen.push(v)} />);
    const box = screen.getByLabelText("Validity of the certification");
    expect(box.id).toBe("languageValidityDate");
    expect(box.getAttribute("type")).toBe("text");
    await user.type(box, "05012028");
    expect(box.value).toBe("05/01/2028");
    expect(seen.at(-1)).toEqual({ tests: [LANGUAGE_TESTS[0]], othersLabel: "", validityDate: "2028-05-01" });
    expect(screen.getByRole("button", { name: "Open calendar" })).toBeTruthy();
  });

  it("shows a saved yyyy-mm-dd validity date as mm/dd/yyyy without emitting anything", () => {
    const seen = [];
    render(<Harness initial={{ tests: [LANGUAGE_TESTS[0]], othersLabel: "", validityDate: "2028-05-01" }} onSpy={(v) => seen.push(v)} />);
    expect(screen.getByLabelText("Validity of the certification").value).toBe("05/01/2028");
    expect(seen).toEqual([]);
  });

  it("passes the languageValidityDate error to the date field with aria wiring", () => {
    render(<Harness initial={{ tests: [LANGUAGE_TESTS[0]], othersLabel: "", validityDate: "" }} errors={{ languageValidityDate: makeError("wizardErrors.languageOthersLabel") }} />);
    const box = document.getElementById("languageValidityDate");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(box.getAttribute("aria-describedby")).toContain("languageValidityDate-error");
  });

  it("renders the languageOthersLabel error with aria wiring", () => {
    render(
      <Harness
        initial={{ tests: ["Others"], othersLabel: "", validityDate: "" }}
        errors={{ languageOthersLabel: makeError("wizardErrors.languageOthersLabel") }}
      />,
    );
    const input = document.getElementById("languageOthersLabel");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("languageOthersLabel-error");
    expect(document.getElementById("languageOthersLabel-error")).toBeTruthy();
  });
});

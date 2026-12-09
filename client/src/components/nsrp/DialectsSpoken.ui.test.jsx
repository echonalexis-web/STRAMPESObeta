import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import i18n from "../../i18n";
import DialectsSpoken from "./DialectsSpoken";
import { DIALECTS } from "../../constants/nsrpOptions";
import { makeError } from "../../utils/formErrors";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

function Harness({ initial = { dialects: [], dialectOther: "" }, errors, onSpy }) {
  const [value, setValue] = useState(initial);
  return (
    <DialectsSpoken
      value={value}
      onChange={(next) => { onSpy?.(next); setValue(next); }}
      errors={errors}
    />
  );
}

describe("DialectsSpoken", () => {
  it("lists dialects in Rev 3 order inside a fieldset", () => {
    render(<Harness />);
    expect(screen.getAllByRole("checkbox").map((c) => c.value)).toEqual(DIALECTS);
    expect(screen.getByRole("group", { name: /dialects/i }).tagName).toBe("FIELDSET");
  });

  it("shows the text box only when Others is ticked and clears it when unticked", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    expect(document.getElementById("dialectOther")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    fireEvent.change(document.getElementById("dialectOther"), { target: { value: "Kapampangan" } });
    expect(seen.at(-1)).toEqual({ dialects: ["Others"], dialectOther: "Kapampangan" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    expect(seen.at(-1)).toEqual({ dialects: [], dialectOther: "" });
    expect(document.getElementById("dialectOther")).toBeNull();
  });

  it("toggles regular dialects", () => {
    const seen = [];
    render(<Harness onSpy={(v) => seen.push(v)} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Tagalog" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Bikol" }));
    expect(seen.at(-1).dialects).toEqual(["Tagalog", "Bikol"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Tagalog" }));
    expect(seen.at(-1).dialects).toEqual(["Bikol"]);
  });

  it("renders the dialectOther error with aria wiring", () => {
    render(
      <Harness
        initial={{ dialects: ["Others"], dialectOther: "" }}
        errors={{ dialectOther: makeError("wizardErrors.dialectOther") }}
      />,
    );
    const input = document.getElementById("dialectOther");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("dialectOther-error");
    expect(document.getElementById("dialectOther-error").textContent).toContain("other dialect");
  });
});

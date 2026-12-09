import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import PreferencePills from "./PreferencePills";
import { JOB_TYPES, JOB_TYPE_LABELS, WORK_NATURE_OPTIONS } from "../constants/jobTypes";

function Harness({ options, initial = [], labelFor }) {
  const [selected, setSelected] = useState(initial);
  return (
    <PreferencePills
      legend="Job type"
      options={options}
      selected={selected}
      onToggle={(v) => setSelected((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]))}
      labelFor={labelFor}
    />
  );
}

describe("PreferencePills", () => {
  it("renders one pill per shared option inside a fieldset with a legend", () => {
    render(<Harness options={WORK_NATURE_OPTIONS} />);
    const group = screen.getByRole("group", { name: "Job type" });
    expect(group.tagName).toBe("FIELDSET");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Hybrid", "Onsite", "Remote"]);
  });

  it("uses the shared job types and their display labels", () => {
    render(<Harness options={JOB_TYPES} labelFor={(jt) => JOB_TYPE_LABELS[jt] || jt} />);
    expect(screen.getAllByRole("button")).toHaveLength(JOB_TYPES.length);
    if (JOB_TYPES.includes("Contract")) expect(screen.getByRole("button", { name: "Contractual" })).toBeTruthy();
  });

  it("starts with nothing selected (skipping leaves it empty) and toggles on and off", () => {
    render(<Harness options={WORK_NATURE_OPTIONS} />);
    const remote = screen.getByRole("button", { name: "Remote" });
    expect(screen.getAllByRole("button").every((b) => b.getAttribute("aria-pressed") === "false")).toBe(true);
    fireEvent.click(remote);
    expect(remote.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(remote);
    expect(remote.getAttribute("aria-pressed")).toBe("false");
  });

  it("shows saved values pre-selected", () => {
    render(<Harness options={WORK_NATURE_OPTIONS} initial={["Hybrid"]} />);
    expect(screen.getByRole("button", { name: "Hybrid" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Onsite" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("disabled pills do not toggle", () => {
    const onToggle = vi.fn();
    render(<PreferencePills legend="x" options={["A"]} selected={[]} onToggle={onToggle} disabled />);
    fireEvent.click(screen.getByRole("button", { name: "A" }));
    expect(onToggle).not.toHaveBeenCalled();
  });
});

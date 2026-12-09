import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import i18n from "../../i18n";
import ChipSelect from "./ChipSelect";

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

const SKILLS = ["Communication", "Teamwork", "Leadership", "Creativity", "Problem solving", "Adaptability", "Time management"];

function Harness({ initial = [], onChange, onExpandedChange, ...props }) {
  const [selected, setSelected] = useState(initial);
  return (
    <ChipSelect
      id="skills21"
      title="21st Century Skills"
      helperText="Choose 5 skills you are good at"
      options={SKILLS}
      selected={selected}
      onChange={(next) => {
        setSelected(next);
        onChange?.(next);
      }}
      onExpandedChange={onExpandedChange}
      {...props}
    />
  );
}

const header = () => screen.getByRole("button", { name: /21st Century Skills/ });

describe("ChipSelect structure", () => {
  it("header is a button with aria-expanded and aria-controls; title, helper and badge inside", () => {
    render(<Harness defaultExpanded={false} max={5} badgeFormat="of" initial={["Teamwork", "Leadership", "Creativity"]} />);
    const head = header();
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(head.getAttribute("aria-controls")).toBe("skills21-panel");
    expect(head.id).toBe("skills21-toggle");
    expect(within(head).getByText("Choose 5 skills you are good at")).toBeTruthy();
    expect(within(head).getByText("3 of 5")).toBeTruthy();
  });

  it("selected badge format", () => {
    render(<Harness defaultExpanded={false} badgeFormat="selected" initial={["Teamwork", "Leadership"]} />);
    expect(within(header()).getByText("2 selected")).toBeTruthy();
  });

  it("collapsed with nothing chosen says so", () => {
    render(<Harness defaultExpanded={false} />);
    expect(screen.getByText("None chosen yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Teamwork" })).toBeNull();
  });

  it("whole header toggles the section", async () => {
    const user = userEvent.setup();
    const onExpandedChange = vi.fn();
    render(<Harness defaultExpanded={false} onExpandedChange={onExpandedChange} />);
    await user.click(header());
    expect(header().getAttribute("aria-expanded")).toBe("true");
    expect(onExpandedChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("button", { name: "Teamwork" })).toBeTruthy();
    expect(screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-pressed"))).toHaveLength(SKILLS.length);
    await user.click(header());
    expect(header().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Teamwork" })).toBeNull();
  });

  it("controlled expanded wins over internal state", async () => {
    const user = userEvent.setup();
    const onExpandedChange = vi.fn();
    render(<Harness expanded={false} onExpandedChange={onExpandedChange} />);
    await user.click(header());
    expect(onExpandedChange).toHaveBeenCalledWith(true);
    expect(header().getAttribute("aria-expanded")).toBe("false");
  });

  it("defaults: expanded while a required section is below its minimum, collapsed once it is met", () => {
    const { unmount } = render(<Harness max={5} autoCollapseWhenMet initial={["Teamwork"]} />);
    expect(header().getAttribute("aria-expanded")).toBe("true");
    unmount();
    render(<Harness max={5} autoCollapseWhenMet initial={SKILLS.slice(0, 5)} />);
    expect(header().getAttribute("aria-expanded")).toBe("false");
  });

  it("an optional section with saved selections starts expanded; without, collapsed", () => {
    const { unmount } = render(<Harness initial={["Teamwork"]} />);
    expect(header().getAttribute("aria-expanded")).toBe("true");
    unmount();
    render(<Harness />);
    expect(header().getAttribute("aria-expanded")).toBe("false");
  });
});

describe("ChipSelect pills", () => {
  it("toggles a pill on and off with aria-pressed", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness defaultExpanded onChange={onChange} />);
    const teamwork = screen.getByRole("button", { name: "Teamwork" });
    expect(teamwork.getAttribute("aria-pressed")).toBe("false");
    await user.click(teamwork);
    expect(onChange).toHaveBeenLastCalledWith(["Teamwork"]);
    expect(screen.getByRole("button", { name: "Teamwork" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Teamwork" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("adds newly selected values in click order", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness defaultExpanded onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Leadership" }));
    await user.click(screen.getByRole("button", { name: "Communication" }));
    expect(onChange).toHaveBeenLastCalledWith(["Leadership", "Communication"]);
  });

  it("at max the other pills are disabled, selected ones stay enabled, and the hint shows", async () => {
    const user = userEvent.setup();
    render(<Harness defaultExpanded max={2} maxReachedHint="You can pick 2 (deselect one to change)" />);
    expect(screen.queryByText("You can pick 2 (deselect one to change)")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Teamwork" }));
    await user.click(screen.getByRole("button", { name: "Leadership" }));
    expect(screen.getByText("You can pick 2 (deselect one to change)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Creativity" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Teamwork" }).disabled).toBe(false);
    await user.click(screen.getByRole("button", { name: "Teamwork" }));
    expect(screen.getByRole("button", { name: "Creativity" }).disabled).toBe(false);
    expect(screen.queryByText("You can pick 2 (deselect one to change)")).toBeNull();
  });

  it("uses labelFor for the visible text but the raw option as the value", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness defaultExpanded options={["a", "b"]} labelFor={(o) => o.toUpperCase()} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "B" }));
    expect(onChange).toHaveBeenLastCalledWith(["b"]);
  });

  it("renders children below the pills, even while collapsed", () => {
    const { rerender } = render(<Harness defaultExpanded={false}><input aria-label="Others" /></Harness>);
    expect(screen.getByLabelText("Others")).toBeTruthy();
    rerender(<Harness defaultExpanded><input aria-label="Others" /></Harness>);
    expect(screen.getByLabelText("Others")).toBeTruthy();
  });
});

describe("ChipSelect collapsed chips", () => {
  it("shows removable chips; removing one deselects it and updates the count", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness defaultExpanded={false} max={5} badgeFormat="of" initial={["Teamwork", "Leadership"]} onChange={onChange} />);
    expect(within(header()).getByText("2 of 5")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Remove Teamwork" }));
    expect(onChange).toHaveBeenLastCalledWith(["Leadership"]);
    expect(within(header()).getByText("1 of 5")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove Teamwork" })).toBeNull();
    expect(screen.getByRole("button", { name: "Remove Leadership" })).toBeTruthy();
  });

  it("removing a chip does not toggle the section", async () => {
    const user = userEvent.setup();
    render(<Harness defaultExpanded={false} initial={["Teamwork"]} />);
    await user.click(screen.getByRole("button", { name: "Remove Teamwork" }));
    expect(header().getAttribute("aria-expanded")).toBe("false");
  });

  it("a saved value that is not in the options still shows as a chip and can be removed", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness defaultExpanded={false} initial={["Old skill name"]} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Remove Old skill name" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("a legacy value also shows as a selected pill when expanded", () => {
    render(<Harness defaultExpanded initial={["Old skill name"]} />);
    const legacy = screen.getByRole("button", { name: "Old skill name" });
    expect(legacy.getAttribute("aria-pressed")).toBe("true");
    expect(legacy.disabled).toBe(false);
  });

  it("a legacy value counts toward max and stays removable at max", () => {
    render(<Harness defaultExpanded max={1} initial={["Old skill name"]} />);
    expect(screen.getByRole("button", { name: "Teamwork" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Old skill name" }).disabled).toBe(false);
  });
});

describe("ChipSelect auto-collapse", () => {
  it("collapses once when the minimum (max when no min) is first reached", async () => {
    const user = userEvent.setup();
    const onExpandedChange = vi.fn();
    render(<Harness max={3} autoCollapseWhenMet onExpandedChange={onExpandedChange} />);
    expect(header().getAttribute("aria-expanded")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Teamwork" }));
    await user.click(screen.getByRole("button", { name: "Leadership" }));
    expect(header().getAttribute("aria-expanded")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Creativity" }));
    expect(header().getAttribute("aria-expanded")).toBe("false");
    expect(onExpandedChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: "Remove Creativity" })).toBeTruthy();
  });

  it("uses min when given", async () => {
    const user = userEvent.setup();
    render(<Harness max={5} min={2} autoCollapseWhenMet />);
    await user.click(screen.getByRole("button", { name: "Teamwork" }));
    await user.click(screen.getByRole("button", { name: "Leadership" }));
    expect(header().getAttribute("aria-expanded")).toBe("false");
  });

  it("does not collapse a second time after the user re-opens it", async () => {
    const user = userEvent.setup();
    render(<Harness max={2} autoCollapseWhenMet />);
    await user.click(screen.getByRole("button", { name: "Teamwork" }));
    await user.click(screen.getByRole("button", { name: "Leadership" }));
    expect(header().getAttribute("aria-expanded")).toBe("false");
    await user.click(header());
    await user.click(screen.getByRole("button", { name: "Leadership" })); // 1 left
    await user.click(screen.getByRole("button", { name: "Creativity" })); // met again
    expect(header().getAttribute("aria-expanded")).toBe("true");
  });

  it("does not auto-collapse if the user toggled the header manually first", async () => {
    const user = userEvent.setup();
    render(<Harness max={2} autoCollapseWhenMet />);
    await user.click(header()); // collapse
    await user.click(header()); // expand again
    await user.click(screen.getByRole("button", { name: "Teamwork" }));
    await user.click(screen.getByRole("button", { name: "Leadership" }));
    expect(header().getAttribute("aria-expanded")).toBe("true");
  });

  it("does nothing without autoCollapseWhenMet", async () => {
    const user = userEvent.setup();
    render(<Harness max={1} defaultExpanded />);
    await user.click(screen.getByRole("button", { name: "Teamwork" }));
    expect(header().getAttribute("aria-expanded")).toBe("true");
  });
});

describe("ChipSelect errors and wrapper", () => {
  it("renders the error under the section and marks the wrapper invalid and focusable", () => {
    render(<Harness error="Pick 5 skills" />);
    const wrapper = document.getElementById("skills21");
    expect(wrapper.getAttribute("aria-invalid")).toBe("true");
    expect(wrapper.getAttribute("tabindex")).toBe("-1");
    expect(wrapper.getAttribute("aria-describedby")).toContain("skills21-error");
    expect(document.getElementById("skills21-error").textContent).toContain("Pick 5 skills");
    expect(within(wrapper).getByRole("button", { name: /21st Century Skills/ })).toBeTruthy();
  });

  it("has no invalid attributes without an error", () => {
    render(<Harness />);
    const wrapper = document.getElementById("skills21");
    expect(wrapper.getAttribute("aria-invalid")).toBeNull();
    expect(wrapper.getAttribute("tabindex")).toBeNull();
  });

  it("marks a required section", () => {
    render(<Harness required />);
    expect(header().textContent).toContain("*");
  });
});

describe("ChipSelect disabled", () => {
  it("disables every pill and the chip remove buttons while the page is saving", () => {
    const { unmount } = render(<Harness defaultExpanded initial={["Teamwork"]} disabled />);
    expect(Array.from(document.querySelectorAll(".chip-select__pill")).every((b) => b.disabled)).toBe(true);
    unmount();
    render(<Harness defaultExpanded={false} initial={["Teamwork"]} disabled />);
    expect(screen.getByRole("button", { name: "Remove Teamwork" }).disabled).toBe(true);
  });
});

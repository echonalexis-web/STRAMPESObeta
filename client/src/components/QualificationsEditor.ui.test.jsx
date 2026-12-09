import { describe, expect, test } from "vitest";
import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import QualificationsEditor from "./QualificationsEditor";

function Harness({ initial = [], probe, ...props }) {
  const [value, setValue] = useState(initial);
  probe.current = value;
  return <QualificationsEditor value={value} onChange={setValue} {...props} />;
}
const setup = (props = {}) => {
  const probe = { current: null };
  const user = userEvent.setup();
  render(<Harness probe={probe} {...props} />);
  return { user, probe };
};
const section = (name) => screen.getByRole("heading", { name: new RegExp(name) }).closest("section");
// An empty section starts folded; open it the way a person would.
const openSection = async (user, name) => {
  const head = within(section(name)).getByRole("button", { name: new RegExp("^" + name) });
  if (head.getAttribute("aria-expanded") === "false") await user.click(head);
};

describe("QualificationsEditor", () => {
  test("empty sections start folded and a section with items opens by itself", () => {
    render(<QualificationsEditor value={[{ type: "skill", value: "Cooking", optional: true, order: 0 }]} onChange={() => {}} />);
    expect(screen.getByRole("button", { name: /^Personal skills/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /^TESDA & Certifications/ }).getAttribute("aria-expanded")).toBe("false");
  });

  test("shows all three sections at once, with no wizard buttons", () => {
    setup();
    expect(screen.getByRole("button", { name: /^Personal skills/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^TESDA & Certifications/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Government clearances/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.queryByRole("button", { name: "None needed" })).toBeNull();
  });

  test("a typed clearance is added as Required and can be switched to Preferred", async () => {
    const { user, probe } = setup();
    await openSection(user, "Government clearances");
    const box = within(section("Government clearances")).getByRole("combobox");
    await user.type(box, "Barangay Clearance{Enter}");
    expect(probe.current).toHaveLength(1);
    expect(probe.current[0]).toMatchObject({ value: expect.stringMatching(/barangay clearance/i), optional: false });

    await user.click(within(section("Government clearances")).getByRole("button", { name: "Preferred" }));
    expect(probe.current[0].optional).toBe(true);
  });

  test("a typed personal skill is Preferred and has no Required control", async () => {
    const { user, probe } = setup();
    await openSection(user, "Personal skills");
    const skills = section("Personal skills");
    await user.type(within(skills).getByRole("combobox"), "Welding torch repair{Enter}");
    expect(probe.current[0]).toMatchObject({ type: "skill", value: "Welding torch repair", optional: true });
    expect(within(skills).queryByRole("button", { name: "Required" })).toBeNull();
    expect(within(skills).getByText("Preferred")).toBeTruthy();
  });

  test("ticking a listed item adds it and ticking again removes it; the list stays open", async () => {
    const { user, probe } = setup();
    await openSection(user, "TESDA & Certifications");
    const box = within(section("TESDA & Certifications")).getByRole("combobox");
    await user.click(box);
    const listOptions = () => within(screen.getByRole("listbox")).getAllByRole("option");
    await user.click(listOptions()[0]);
    expect(probe.current).toHaveLength(1);
    expect(screen.getByRole("listbox")).toBeTruthy();
    await user.click(listOptions()[0]);
    expect(probe.current).toHaveLength(0);
  });

  test("an added item can be removed, and a section can be collapsed", async () => {
    const { user, probe } = setup({ initial: [{ type: "skill", value: "Cooking", optional: true, order: 0 }] });
    await user.click(screen.getByRole("button", { name: "Remove Cooking" }));
    expect(probe.current).toHaveLength(0);

    const head = screen.getByRole("button", { name: /^Personal skills/ });
    expect(head.getAttribute("aria-expanded")).toBe("true");
    await user.click(head);
    expect(head.getAttribute("aria-expanded")).toBe("false");
  });

  test("choosing a template fills the list", async () => {
    const { user, probe } = setup({ templates: [{ id: "t1", name: "Kitchen Staff", items: [{ type: "skill", value: "Cooking" }, { type: "certification", value: "Food Handler", optional: false }] }] });
    await user.selectOptions(screen.getByLabelText("Start from a template"), "t1");
    expect(probe.current.map((item) => item.value)).toEqual(expect.arrayContaining(["Cooking", "Food Handler"]));
  });
});

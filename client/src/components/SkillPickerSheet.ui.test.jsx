import { describe, expect, test, beforeEach } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import QualificationsEditor from "./QualificationsEditor";
import { setViewport } from "../test/viewport";

function Harness({ initial = [], probe }) {
  const [value, setValue] = useState(initial);
  probe.current = value;
  return <QualificationsEditor value={value} onChange={setValue} />;
}
const setup = (initial = []) => {
  const probe = { current: null };
  render(<Harness initial={initial} probe={probe} />);
  return probe;
};
const openSheet = async () => {
  const head = screen.getByRole("button", { name: /^Personal skills/ });
  if (head.getAttribute("aria-expanded") === "false") fireEvent.click(head);
  fireEvent.click(await screen.findByRole("button", { name: /Add skills/ }));
  return screen.findByRole("dialog", { name: "Select personal skills" });
};
const skillValues = (probe) => probe.current.filter((item) => item.type === "skill" || item.type === "other").map((item) => item.value).sort();

beforeEach(() => setViewport(390));

describe("Personal skills picker on a phone", () => {
  test("the inline search is replaced by an Add skills button that opens the sheet", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /^Personal skills/ }));
    expect(screen.queryByRole("combobox", { name: /^Add Personal skills/ })).toBeNull();
    const dialog = await openSheet();
    expect(within(dialog).getByRole("searchbox", { name: "Search skills" })).toBeTruthy();
    expect(within(dialog).getByText("0 selected")).toBeTruthy();
  });

  test("ticking skills and pressing Done adds them to the form, as Preferred", async () => {
    const probe = setup();
    const dialog = await openSheet();
    const boxes = within(dialog).getAllByRole("checkbox");
    const first = boxes[0].closest("label").textContent;
    const second = boxes[1].closest("label").textContent;
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[1]);
    expect(within(dialog).getByText("2 selected")).toBeTruthy();
    expect(probe.current).toHaveLength(0); // nothing applied yet

    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(skillValues(probe)).toEqual([first, second].sort());
    expect(probe.current.every((item) => item.optional === true)).toBe(true);
  });

  test("closing without Done throws the draft away", async () => {
    const probe = setup();
    const dialog = await openSheet();
    fireEvent.click(within(dialog).getAllByRole("checkbox")[0]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(probe.current).toHaveLength(0);
  });

  test("a query that matches nothing offers a custom skill row, and Done adds it", async () => {
    const probe = setup();
    const dialog = await openSheet();
    fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "Qwertyzzz" } });
    expect(within(dialog).getByText("No matching skills")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /Add .Qwertyzzz. as a custom skill/ }));
    expect(within(dialog).getByText("1 selected")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(skillValues(probe)).toEqual(["Qwertyzzz"]);
  });

  test("skills already in the form are pre-ticked, and unticking one then Done removes it", async () => {
    const probe = setup([{ type: "skill", value: "Cooking", optional: true, order: 0 }]);
    const dialog = await openSheet();
    const box = within(dialog).getByRole("checkbox", { name: "Cooking" });
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(skillValues(probe)).toEqual([]);
  });
});

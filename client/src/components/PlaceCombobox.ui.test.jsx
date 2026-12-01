import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { useState } from "react";
import PlaceCombobox from "./PlaceCombobox";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k, o) => (o && o.count !== undefined ? `${k}:${o.count}` : k) }),
}));

function Harness({ kind = "local", cap = 3, initial = [] }) {
  const [values, setValues] = useState(initial);
  return (
    <>
      <PlaceCombobox
        kind={kind}
        values={values}
        atCap={values.length >= cap}
        onPick={(v) => setValues((prev) => [...prev, v])}
        addLabel="Add place"
      />
      <ul aria-label="chosen">
        {values.map((v) => (
          <li key={v}>{v}</li>
        ))}
      </ul>
    </>
  );
}

const input = () => screen.getByRole("combobox");
const type = (text) => fireEvent.change(input(), { target: { value: text } });
const chosen = () => Array.from(screen.getByLabelText("chosen").querySelectorAll("li")).map((li) => li.textContent);

describe("PlaceCombobox", () => {
  it("suggests Boac, Marinduque first for 'boac' and adds only on selection", async () => {
    render(<Harness />);
    type("boac");
    const options = await screen.findAllByRole("option");
    expect(options[0].textContent).toBe("Boac, Marinduque");
    expect(input().getAttribute("aria-expanded")).toBe("true");
    fireEvent.pointerDown(options[0]);
    expect(chosen()).toEqual(["Boac, Marinduque"]);
    expect(input().value).toBe("");
  });

  it("free text that matches no place cannot be added", async () => {
    render(<Harness />);
    type("banana");
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Add place" }));
    expect(chosen()).toEqual([]);
    expect(screen.getAllByText("places.noMatch").length).toBeGreaterThan(0);
  });

  it("Enter adds the highlighted suggestion", async () => {
    render(<Harness />);
    type("mogpog");
    await screen.findAllByRole("option");
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(chosen()).toEqual(["Mogpog, Marinduque"]);
  });

  it("an exact place name typed in full can be added with Add", async () => {
    render(<Harness />);
    type("Gasan, Marinduque");
    await screen.findAllByRole("option");
    fireEvent.click(screen.getByRole("button", { name: "Add place" }));
    expect(chosen()).toEqual(["Gasan, Marinduque"]);
  });

  it("a duplicate is not offered and cannot be added twice", async () => {
    render(<Harness initial={["Boac, Marinduque"]} />);
    type("boac");
    await waitFor(() => {
      const labels = screen.queryAllByRole("option").map((o) => o.textContent);
      expect(labels).not.toContain("Boac, Marinduque");
    });
    type("boac, marinduque");
    fireEvent.click(screen.getByRole("button", { name: "Add place" }));
    expect(chosen()).toEqual(["Boac, Marinduque"]);
  });

  it("the limit is enforced", async () => {
    render(<Harness initial={["Boac, Marinduque", "Mogpog, Marinduque", "Gasan, Marinduque"]} />);
    expect(screen.getByRole("button", { name: "Add place" }).disabled).toBe(true);
  });

  it("overseas accepts countries only", async () => {
    render(<Harness kind="overseas" />);
    type("Boac, Marinduque");
    fireEvent.click(screen.getByRole("button", { name: "Add place" }));
    await waitFor(() => expect(screen.getAllByText("places.noMatch").length).toBeGreaterThan(0));
    expect(chosen()).toEqual([]);
    type("Japan");
    const options = await screen.findAllByRole("option");
    fireEvent.pointerDown(options[0]);
    expect(chosen()).toEqual(["Japan"]);
  });

  it("Esc closes the list and the result count is announced", async () => {
    render(<Harness />);
    type("santa");
    await screen.findAllByRole("option");
    expect(screen.getByRole("status").textContent).toMatch(/^places\.found:\d+$/);
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

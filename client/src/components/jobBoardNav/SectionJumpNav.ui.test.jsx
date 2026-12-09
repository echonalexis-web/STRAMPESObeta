import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SectionJumpNav from "./SectionJumpNav";

const TABS = [
  { key: "preferred", tabId: "jb-tab-preferred", label: "Preferred", count: 4 },
  { key: "close", tabId: "jb-tab-close", label: "Close matches", count: 0 },
  { key: "other", tabId: "jb-tab-other", label: "All jobs", count: 11 },
];

const setup = (activeKey = "preferred") => {
  const onSelect = vi.fn();
  render(<SectionJumpNav tabs={TABS} activeKey={activeKey} onSelect={onSelect} panelId="jb-tabpanel" />);
  return { onSelect, tabs: screen.getAllByRole("tab") };
};

describe("SectionJumpNav as a tab switcher", () => {
  it("shows every tab, even one with no jobs, with its count", () => {
    const { tabs } = setup();
    expect(screen.getByRole("tablist", { name: "Job sections" })).toBeTruthy();
    expect(tabs.map((t) => t.textContent)).toEqual(["Preferred4", "Close matches0", "All jobs11"]);
    expect(tabs[1].className).toContain("is-empty");
  });

  it("marks the selected tab and wires it to the panel; only it is in the tab order", () => {
    const { tabs } = setup("close");
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(tabs.every((t) => t.getAttribute("aria-controls") === "jb-tabpanel")).toBe(true);
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("click selects; arrow keys, Home and End move between tabs and wrap around", () => {
    const { onSelect, tabs } = setup("preferred");
    fireEvent.click(tabs[2]);
    expect(onSelect).toHaveBeenLastCalledWith("other");
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    expect(onSelect).toHaveBeenLastCalledWith("close");
    fireEvent.keyDown(tabs[0], { key: "ArrowLeft" });
    expect(onSelect).toHaveBeenLastCalledWith("other");
    fireEvent.keyDown(tabs[1], { key: "Home" });
    expect(onSelect).toHaveBeenLastCalledWith("preferred");
    fireEvent.keyDown(tabs[1], { key: "End" });
    expect(onSelect).toHaveBeenLastCalledWith("other");
  });

  it("shows page controls only when it is given a pager, and they work", () => {
    const { rerender } = render(<SectionJumpNav tabs={TABS} activeKey="preferred" onSelect={() => {}} panelId="p" />);
    expect(screen.queryByRole("group")).toBeNull();

    const onPage = vi.fn();
    const pager = { page: 2, totalPages: 3, label: "Preferred pages", busy: false, onPage };
    rerender(<SectionJumpNav tabs={TABS} activeKey="preferred" onSelect={() => {}} panelId="p" pager={pager} />);
    expect(screen.getByRole("group", { name: "Preferred pages" })).toBeTruthy();
    expect(screen.getByText("2 / 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPage).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPage).toHaveBeenLastCalledWith(1);
  });

  it("disables Previous on the first page, Next on the last, and both while busy", () => {
    const base = { totalPages: 2, label: "pages", onPage: vi.fn() };
    const { rerender } = render(<SectionJumpNav tabs={TABS} activeKey="preferred" onSelect={() => {}} panelId="p" pager={{ ...base, page: 1, busy: false }} />);
    expect(screen.getByRole("button", { name: "Previous" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(false);
    rerender(<SectionJumpNav tabs={TABS} activeKey="preferred" onSelect={() => {}} panelId="p" pager={{ ...base, page: 2, busy: false }} />);
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);
    rerender(<SectionJumpNav tabs={TABS} activeKey="preferred" onSelect={() => {}} panelId="p" pager={{ ...base, page: 1, busy: true }} />);
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);
  });

  it("renders the three segments, each with its label and count", () => {
    const { tabs } = setup();
    expect(tabs).toHaveLength(3);
    expect(tabs.map((t) => t.querySelector(".sjn__label").textContent)).toEqual(["Preferred", "Close matches", "All jobs"]);
    expect(tabs.map((t) => t.querySelector(".sjn__count").textContent)).toEqual(["4", "0", "11"]);
  });
});

import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import BottomTabBar, { OFFSET_VAR } from "./BottomTabBar";

const TABS = [
  { key: "preferred", tabId: "jb-tab-preferred", label: "Preferred", count: 16 },
  { key: "close", tabId: "jb-tab-close", label: "Close matches", count: 9 },
  { key: "other", tabId: "jb-tab-other", label: "All jobs", count: 1 },
];

const setup = (activeKey = "preferred") => {
  const onSelect = vi.fn();
  const view = render(<BottomTabBar tabs={TABS} activeKey={activeKey} onSelect={onSelect} panelId="jb-tabpanel" />);
  return { onSelect, tabs: screen.getAllByRole("tab"), ...view };
};
const offset = () => document.documentElement.style.getPropertyValue(OFFSET_VAR);

describe("BottomTabBar (phones)", () => {
  it("renders three tabs with a count badge, an accessible name with the count, and aria-selected on the active one", () => {
    const { tabs } = setup("close");
    expect(screen.getByRole("tablist", { name: "Job sections" })).toBeTruthy();
    expect(tabs.map((t) => t.getAttribute("aria-label"))).toEqual(["Preferred, 16 jobs", "Close matches, 9 jobs", "All jobs, 1 job"]);
    expect(tabs.map((t) => t.querySelector(".btb__badge").textContent)).toEqual(["16", "9", "1"]);
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(tabs.every((t) => t.getAttribute("aria-controls") === "jb-tabpanel")).toBe(true);
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("click selects a tab, and arrow keys move between them", () => {
    const { onSelect, tabs } = setup("preferred");
    fireEvent.click(tabs[2]);
    expect(onSelect).toHaveBeenLastCalledWith("other");
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    expect(onSelect).toHaveBeenLastCalledWith("close");
    fireEvent.keyDown(tabs[0], { key: "ArrowLeft" });
    expect(onSelect).toHaveBeenLastCalledWith("other");
  });

  it("sets --bottom-nav-offset on mount and clears it on unmount", () => {
    const { unmount } = setup();
    expect(offset()).toContain("68px");
    expect(offset()).toContain("safe-area-inset-bottom");
    expect(offset()).toContain("12px");
    unmount();
    expect(offset()).toBe("");
  });

  it("is hidden, and the offset cleared, while a modal is open", async () => {
    const { container } = setup();
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    await waitFor(() => expect(offset()).toBe(""));
    expect(container.querySelector(".btb")).toBeNull();
    modal.remove();
    await waitFor(() => expect(offset()).not.toBe(""));
  });
});

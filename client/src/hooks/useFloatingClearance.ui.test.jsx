import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render } from "@testing-library/react";
import useFloatingClearance, { CLEARANCE_CLASS } from "./useFloatingClearance";
import { setViewport } from "../test/viewport";

let observers = [];
class FakeResizeObserver {
  constructor(callback) {
    this.callback = callback;
    observers.push(this);
  }
  observe() {}
  disconnect() {}
}

const setPageHeight = (px) => Object.defineProperty(document.documentElement, "scrollHeight", { value: px, configurable: true });
const resizePage = () => act(() => observers.forEach((o) => o.callback()));
const Page = () => {
  useFloatingClearance();
  return <p>page</p>;
};
const has = () => document.body.classList.contains(CLEARANCE_CLASS);

beforeEach(() => {
  observers = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  setViewport(390);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.classList.remove(CLEARANCE_CLASS);
});

describe("useFloatingClearance (phones)", () => {
  it("adds the class only while the page is taller than the screen", () => {
    setPageHeight(1500);
    render(<Page />);
    expect(has()).toBe(true);

    setPageHeight(600); // the list got shorter: it fits the screen now
    resizePage();
    expect(has()).toBe(false);

    setPageHeight(900);
    resizePage();
    expect(has()).toBe(true);
  });

  it("does not add it for a page that fits the screen", () => {
    setPageHeight(700);
    render(<Page />);
    expect(has()).toBe(false);
  });

  it("removes the class when the page goes away", () => {
    setPageHeight(1500);
    const { unmount } = render(<Page />);
    expect(has()).toBe(true);
    unmount();
    expect(has()).toBe(false);
  });

  it("does nothing on a wide screen", () => {
    setViewport(1280);
    setPageHeight(1500);
    render(<Page />);
    expect(has()).toBe(false);
  });
});

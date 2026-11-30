import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import ScrollManager from "./ScrollManager";
import { disableBrowserScrollRestoration } from "../utils/scrollRestoration";

let scrollTo;
let scrollIntoView;

const setScrollY = (value) =>
  Object.defineProperty(window, "scrollY", { value, writable: true, configurable: true });

// A reader scrolling: update the position, then let listeners hear about it.
const scrollReaderTo = (value) => {
  setScrollY(value);
  window.dispatchEvent(new Event("scroll"));
};

const tops = () => scrollTo.mock.calls.map(([arg]) => arg?.top);

function Nav() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate("/jobs")}>to-jobs</button>
      <button type="button" onClick={() => navigate("/jobs?page=2")}>to-query</button>
      <button type="button" onClick={() => navigate("/about#team")}>to-team</button>
      <button type="button" onClick={() => navigate("/about#missing")}>to-missing</button>
      <button type="button" onClick={() => navigate(-1)}>back</button>
      <main>
        <h1>Page heading</h1>
        <div id="team">team</div>
      </main>
    </>
  );
}

const renderAt = (initialEntries, initialIndex) =>
  render(
    <MemoryRouter initialEntries={initialEntries} initialIndex={initialIndex}>
      <ScrollManager />
      <Nav />
    </MemoryRouter>
  );

beforeEach(() => {
  scrollTo = vi.fn();
  window.scrollTo = scrollTo;
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  setScrollY(0);
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fresh load, reload, reopened tab", () => {
  it("starts at the top and never reads a stored position", () => {
    // Whatever an older version or another tab left behind must be ignored.
    sessionStorage.setItem("scrollPositions", JSON.stringify({ "/news": 900 }));
    sessionStorage.setItem("scroll:/news", "900");
    renderAt(["/news"]);
    expect(tops().at(-1)).toBe(0);
    expect(tops()).not.toContain(900);
  });

  it("a Back to an entry this page session never saw goes to the top, not to a guess", () => {
    // Simulates: reload, then Back to the previous entry. Memory is empty.
    renderAt(["/a", "/b"], 1);
    scrollTo.mockClear();
    fireEvent.click(screen.getByText("back"));
    expect(tops().at(-1)).toBe(0);
  });

  it("switches the browser's own restoration to manual", () => {
    Object.defineProperty(window.history, "scrollRestoration", { value: "auto", writable: true, configurable: true });
    disableBrowserScrollRestoration();
    expect(window.history.scrollRestoration).toBe("manual");
  });
});

describe("in-app navigation", () => {
  it("a new route opens at the top", () => {
    renderAt(["/news"]);
    scrollTo.mockClear();
    fireEvent.click(screen.getByText("to-jobs"));
    expect(tops().at(-1)).toBe(0);
  });

  it("a query-only change on the same page keeps the position", () => {
    renderAt(["/jobs"]);
    scrollTo.mockClear();
    fireEvent.click(screen.getByText("to-query"));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("focus moves to the page heading without scrolling, but not on the first load", async () => {
    const focusSpy = vi.spyOn(HTMLElement.prototype, "focus");
    renderAt(["/news"]);
    expect(document.activeElement).toBe(document.body);

    fireEvent.click(screen.getByText("to-jobs"));
    const heading = screen.getByRole("heading", { name: "Page heading" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(heading.getAttribute("tabindex")).toBe("-1");
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("does not steal focus from a field that already has it", async () => {
    renderAt(["/news"]);
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    fireEvent.click(screen.getByText("to-jobs"));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(document.activeElement).toBe(input);
    input.remove();
  });
});

describe("#hash", () => {
  it("scrolls to the element instead of the top", () => {
    renderAt(["/news"]);
    scrollTo.mockClear();
    fireEvent.click(screen.getByText("to-team"));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "instant" });
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("falls back to the top when the element never appears", async () => {
    renderAt(["/news"]);
    scrollTo.mockClear();
    fireEvent.click(screen.getByText("to-missing"));
    await waitFor(() => expect(tops().at(-1)).toBe(0), { timeout: 2000 });
  });
});

describe("Back and Forward", () => {
  it("restores the earlier position, and only on POP", async () => {
    renderAt(["/news"]);
    scrollReaderTo(480);
    // The position is saved on the next animation frame.
    await act(() => new Promise((resolve) => setTimeout(resolve, 40)));

    fireEvent.click(screen.getByText("to-jobs"));
    expect(tops().at(-1)).toBe(0);

    scrollTo.mockClear();
    fireEvent.click(screen.getByText("back"));
    expect(tops()).toContain(480);
  });
});

describe("late scroll displacement just after arriving", () => {
  it("is undone until the reader does something", () => {
    renderAt(["/news"]);
    scrollTo.mockClear();

    // Something moves the page on its own (late restoration, layout shift).
    scrollReaderTo(300);
    expect(tops().at(-1)).toBe(0);

    // The reader takes over: from now on their scroll is respected.
    window.dispatchEvent(new Event("wheel"));
    scrollTo.mockClear();
    scrollReaderTo(300);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("is not applied to a #hash arrival", () => {
    renderAt(["/news"]);
    fireEvent.click(screen.getByText("to-team"));
    scrollTo.mockClear();
    scrollReaderTo(300);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

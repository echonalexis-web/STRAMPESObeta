import { describe, it, expect, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import i18n, { LANGUAGE_STORAGE_KEY } from "../i18n";
import FloatingLanguageSwitch from "./FloatingLanguageSwitch";

const trigger = () => screen.getByRole("button", { name: /language|wika/i });

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
  localStorage.removeItem(LANGUAGE_STORAGE_KEY);
});

describe("FloatingLanguageSwitch", () => {
  it("renders a closed trigger with the current language badge", () => {
    render(<FloatingLanguageSwitch />);
    expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().textContent).toContain("EN");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens a menu with both languages and the active one checked", () => {
    render(<FloatingLanguageSwitch />);
    fireEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("menu", { name: "Language / Wika" })).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "English" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("menuitemradio", { name: "Filipino" }).getAttribute("aria-checked")).toBe("false");
    // Focus lands on the active option.
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "English" }));
  });

  it("selecting Filipino switches language, html lang and storage, then closes with focus on the trigger", async () => {
    render(<FloatingLanguageSwitch />);
    fireEvent.click(trigger());
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: "Filipino" }));
    });
    expect(i18n.language).toBe("fil");
    expect(document.documentElement.lang).toBe("fil");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("fil");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(trigger().textContent).toContain("FIL");
  });

  it("switches back to English", async () => {
    await act(() => i18n.changeLanguage("fil"));
    render(<FloatingLanguageSwitch />);
    fireEvent.click(trigger());
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: "English" }));
    });
    expect(i18n.language).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
  });

  it("Escape closes the menu and returns focus to the trigger", () => {
    render(<FloatingLanguageSwitch />);
    fireEvent.click(trigger());
    fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "English" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("arrow keys move between options", () => {
    render(<FloatingLanguageSwitch />);
    fireEvent.click(trigger());
    fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "English" }), { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Filipino" }));
    fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "Filipino" }), { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "English" }));
  });

  it("an outside click closes the menu", () => {
    render(
      <div>
        <button type="button">elsewhere</button>
        <FloatingLanguageSwitch />
      </div>
    );
    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByRole("button", { name: "elsewhere" }));
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

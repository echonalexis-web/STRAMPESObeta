import { describe, it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import CountryFlag from "./CountryFlag";
import ProfileAbout from "./ProfileAbout";
import { MemoryRouter } from "react-router-dom";

describe("CountryFlag", () => {
  it("shows the flag image once it has loaded, hidden from screen readers", async () => {
    const { container } = render(<CountryFlag country="Hong Kong" />);
    await waitFor(() => expect(container.querySelector("img.country-flag")).not.toBeNull());
    const img = container.querySelector("img.country-flag");
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("aria-hidden")).toBe("true");
    expect(img.getAttribute("src")).toMatch(/svg/);
  });

  it("falls back to a globe for a name that is not a country", () => {
    const { container } = render(<CountryFlag country="Narnia" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".country-flag--fallback")).not.toBeNull();
  });

  it("a different country shows its own flag, never the previous one", async () => {
    const { container, rerender } = render(<CountryFlag country="Japan" />);
    await waitFor(() => expect(container.querySelector("img")).not.toBeNull());
    const japan = container.querySelector("img").getAttribute("src");
    rerender(<CountryFlag country="United States" />);
    await waitFor(() => {
      const img = container.querySelector("img");
      expect(img && img.getAttribute("src")).not.toBe(japan);
      expect(img).not.toBeNull();
    });
  });
});

describe("profile About card, overseas locations", () => {
  it("gives every overseas place a flag next to its name", async () => {
    const { container } = render(
      <MemoryRouter>
        <ProfileAbout overseasLocations={["Hong Kong", "United States", "United Kingdom"]} isOwner={false} />
      </MemoryRouter>
    );
    expect(screen.getByText("Hong Kong")).toBeTruthy();
    expect(container.querySelectorAll(".pa-place--overseas .pa-place__icon--flag")).toHaveLength(3);
    await waitFor(() => expect(container.querySelectorAll(".pa-place--overseas img.country-flag")).toHaveLength(3));
  });
});

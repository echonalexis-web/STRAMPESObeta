import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import UserManual from "./UserManual";

const renderManual = (user = null, props = {}) =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user, loading: false }}>
        <UserManual {...props} />
      </AuthContext.Provider>
    </MemoryRouter>
  );

const partIds = () => [...document.querySelectorAll("h2.umn-h2")].map((h) => h.id);

describe("UserManual page", () => {
  it("shows the hero with a desktop and a phone frame, and all 8 Parts for a visitor", () => {
    renderManual();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("STRAM-PESO User Manual");
    expect(document.querySelector(".umn-hero .umn-device--desktop")).not.toBeNull();
    expect(document.querySelector(".umn-hero .umn-device--phone")).not.toBeNull();
    expect(partIds()).toHaveLength(8);
    expect(screen.getByText("The manual text is in English.")).toBeTruthy();
  });

  it("role chips filter the Parts (employer = everyone + employer + signed-in + FAQ)", () => {
    renderManual();
    fireEvent.click(screen.getByRole("button", { name: "Employers" }));
    expect(partIds()).toEqual([
      "part-1-getting-started-everyone",
      "part-4-employers",
      "part-7-features-shared-by-all-signed-in-users",
      "part-8-troubleshooting-and-faq",
    ]);
  });

  it("signed-in users start on their own role", () => {
    renderManual({ role: "employer" });
    expect(screen.getByRole("button", { name: "Employers" }).getAttribute("aria-pressed")).toBe("true");
    expect(partIds()).toContain("part-4-employers");
    expect(partIds()).not.toContain("part-3-job-seekers");
  });

  it("search narrows to the matching Parts and reports no results", () => {
    renderManual();
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "backup codes" } });
    expect(partIds()).toContain("part-1-getting-started-everyone");
    expect(partIds().length).toBeLessThan(8);
    fireEvent.change(box, { target: { value: "zzzzqqqq" } });
    expect(screen.getByRole("status").textContent).toContain("zzzzqqqq");
  });

  it("renders a screen frame (placeholder before the file exists) for a mapped section", () => {
    renderManual();
    const section = document.getElementById("13-create-a-job-seeker-account");
    expect(section).not.toBeNull();
    const step = section.closest(".umn-step");
    expect(step.querySelector(".umn-device--phone")).not.toBeNull();
  });

  it("embedded mode has the Settings header and no hero", () => {
    renderManual({ role: "jobseeker" }, { embedded: true });
    expect(document.querySelector(".umn-hero")).toBeNull();
    expect(screen.getByRole("link", { name: /Back to Settings/ }).getAttribute("href")).toBe("/settings");
  });
});

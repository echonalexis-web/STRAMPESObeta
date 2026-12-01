import { describe, it, expect } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { DesktopFrame, PhoneFrame } from "./ManualFrames";
import ManualLightbox from "./ManualLightbox";

describe("PhoneFrame / DesktopFrame", () => {
  it("renders the screenshot with its alt text and fixed size", () => {
    render(<PhoneFrame src="/manual/login-phone.webp" alt="Sign-in page on a phone" path="/login" width={390} height={844} />);
    const img = screen.getByAltText("Sign-in page on a phone");
    expect(img.getAttribute("src")).toBe("/manual/login-phone.webp");
    expect(img.getAttribute("width")).toBe("390");
    expect(img.getAttribute("height")).toBe("844");
    expect(img.getAttribute("loading")).toBe("lazy");
  });

  it("swaps to the placeholder when the image file is missing", () => {
    render(<DesktopFrame src="/manual/missing.webp" alt="Dashboard" path="/dashboard" caption="Desktop" />);
    fireEvent.error(screen.getByAltText("Dashboard"));
    expect(screen.queryByAltText("Dashboard")).toBeNull();
    expect(screen.getByText("Screenshot coming soon")).toBeTruthy();
    expect(screen.getAllByText("/dashboard").length).toBeGreaterThan(0);
    expect(screen.getByText("Desktop")).toBeTruthy();
  });

  it("shows the placeholder straight away when there is no src, and offers zoom only for a loaded image", () => {
    const { rerender } = render(<PhoneFrame alt="x" path="/register" width={390} height={844} />);
    expect(screen.getByText("Screenshot coming soon")).toBeTruthy();
    rerender(<PhoneFrame src="/manual/a.webp" alt="Register page" path="/register" width={390} height={844} onZoom={() => {}} />);
    expect(screen.getByRole("button", { name: /Enlarge screenshot: Register page/ })).toBeTruthy();
  });
});

describe("ManualLightbox", () => {
  function Harness() {
    const [image, setImage] = useState(null);
    return (
      <>
        <button onClick={() => setImage({ src: "/manual/a.webp", alt: "Big view" })}>open</button>
        <ManualLightbox image={image} onClose={() => setImage(null)} />
      </>
    );
  }

  it("opens as a dialog, closes with Escape and returns focus to the opener", () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "open" });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole("dialog", { name: "Big view" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close enlarged screenshot" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

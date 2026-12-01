import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import InfoPopover from "./InfoPopover";

const button = (name) => screen.getByRole("button", { name });

describe("InfoPopover", () => {
  it("renders nothing but the button until opened", () => {
    render(
      <InfoPopover label="Rules" title="T">
        <p>body text</p>
      </InfoPopover>
    );
    expect(button("Rules").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("body text")).toBeNull();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens on click and links the button to the panel", () => {
    render(
      <InfoPopover label="Rules" title="T">
        <p>body text</p>
      </InfoPopover>
    );
    fireEvent.click(button("Rules"));
    const tip = screen.getByRole("tooltip");
    expect(screen.getByText("body text")).toBeTruthy();
    expect(button("Rules").getAttribute("aria-expanded")).toBe("true");
    expect(button("Rules").getAttribute("aria-controls")).toBe(tip.id);
    expect(button("Rules").getAttribute("aria-describedby")).toBe(tip.id);
  });

  it("a second tap closes it", () => {
    render(<InfoPopover label="Rules">x</InfoPopover>);
    fireEvent.click(button("Rules"));
    fireEvent.click(button("Rules"));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("closes on Esc", () => {
    render(<InfoPopover label="Rules">x</InfoPopover>);
    fireEvent.click(button("Rules"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("closes on an outside tap but not on a tap inside the panel", () => {
    render(
      <div>
        <span>outside</span>
        <InfoPopover label="Rules">inside text</InfoPopover>
      </div>
    );
    fireEvent.click(button("Rules"));
    fireEvent.pointerDown(screen.getByText("inside text"));
    expect(screen.queryByRole("tooltip")).not.toBeNull();
    fireEvent.pointerDown(screen.getByText("outside"));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("only one popover is open at a time", () => {
    render(
      <>
        <InfoPopover label="First">one</InfoPopover>
        <InfoPopover label="Second">two</InfoPopover>
      </>
    );
    fireEvent.click(button("First"));
    fireEvent.click(button("Second"));
    expect(screen.getAllByRole("tooltip").length).toBe(1);
    expect(screen.getByText("two")).toBeTruthy();
  });

  it("a mouse hover opens it and leaving closes it, unless pinned by a click", () => {
    render(<InfoPopover label="Rules">x</InfoPopover>);
    const wrap = button("Rules").parentElement;
    fireEvent.pointerEnter(wrap, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).not.toBeNull();
    fireEvent.pointerLeave(wrap, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.pointerEnter(wrap, { pointerType: "mouse" });
    fireEvent.pointerDown(button("Rules"), { pointerType: "mouse" });
    fireEvent.click(button("Rules"));
    fireEvent.pointerLeave(wrap, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).not.toBeNull();
  });
});

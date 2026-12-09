import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MobilePager from "./MobilePager";

const show = (props) => {
  const onPage = vi.fn();
  render(<MobilePager page={1} totalPages={3} total={25} pageSize={9} label="Preferred for you pages" onPage={onPage} {...props} />);
  return onPage;
};

describe("MobilePager", () => {
  it("shows the page and the range, and disables Prev on the first page", () => {
    show({ page: 1 });
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    expect(screen.getByText("Showing 1–9 of 25")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Prev" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(false);
  });

  it("disables Next on the last page and clips the range to the total", () => {
    show({ page: 3 });
    expect(screen.getByText("Showing 19–25 of 25")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Prev" }).disabled).toBe(false);
  });

  it("Next and Prev ask for the neighbouring page", () => {
    const onPage = show({ page: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPage).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "Prev" }));
    expect(onPage).toHaveBeenLastCalledWith(1);
  });

  it("is not rendered for a single page, and both buttons wait while a page loads", () => {
    const { container } = render(<MobilePager page={1} totalPages={1} total={4} pageSize={9} label="x" onPage={() => {}} />);
    expect(container.firstChild).toBeNull();
    show({ page: 2, busy: true });
    expect(screen.getByRole("button", { name: "Prev" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);
  });
});

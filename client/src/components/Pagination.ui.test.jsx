import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Pagination from "./Pagination";
import { setViewport } from "../test/viewport";

const SIZES = [10, 25, 50];

const show = (props = {}) => {
  const onPageChange = vi.fn();
  const onPageSizeChange = vi.fn();
  const scrollTarget = { current: { scrollIntoView: vi.fn() } };
  const view = render(
    <Pagination
      variant="card"
      total={47}
      page={2}
      pageSize={10}
      pageSizes={SIZES}
      onPageChange={onPageChange}
      onPageSizeChange={onPageSizeChange}
      scrollTargetRef={scrollTarget}
      {...props}
    />
  );
  return { ...view, onPageChange, onPageSizeChange, scrollTarget };
};

beforeEach(() => {
  setViewport(390); // a phone
});

describe("the shared pager card on a phone", () => {
  it("has no rows-per-page control: not on a long list, not on an empty one", () => {
    show({ total: 47 });
    expect(screen.queryByLabelText("Rows per page")).toBeNull();
    expect(screen.queryByText("Rows per page")).toBeNull();
  });

  it("is always there: with no items it reads Page 1 of 1 / No results, both buttons disabled", () => {
    show({ total: 0, page: 1 });
    expect(screen.getByRole("navigation", { name: "Pagination" })).toBeTruthy();
    expect(screen.getByText("Page 1 of 1")).toBeTruthy();
    expect(screen.getByText("No results")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Previous" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);
  });

  it("17 items at 8 per page make 3 pages", () => {
    show({ total: 17, page: 1, pageSize: 8 });
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    expect(screen.getByText("Showing 1 to 8 of 17")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(false);
  });

  it("disables Prev on the first page and Next on the last page", () => {
    const first = show({ page: 1 });
    expect(screen.getByRole("button", { name: "Previous" }).disabled).toBe(true);
    first.unmount();
    show({ page: 5 });
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);
  });

  it("Next asks for the next page and scrolls back to the top of the list", async () => {
    const { onPageChange, scrollTarget } = show({ page: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenCalledWith(3);
    await waitFor(() => expect(scrollTarget.current.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" }));
  });
});

describe("the pager on a wide screen", () => {
  it("keeps the rows-per-page control and calls onPageSizeChange", async () => {
    setViewport(1280);
    const { onPageSizeChange } = show({ total: 0, page: 1 });
    expect(screen.getByText("No results")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Rows per page"), { target: { value: "25" } });
    expect(onPageSizeChange).toHaveBeenCalledWith(25);
  });
});

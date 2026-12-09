import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const fileHook = vi.fn(() => ({ loading: false, url: "blob:x", type: "image/png" }));
vi.mock("../hooks/useGovernmentIdFile", () => ({ useGovernmentIdFile: (...args) => fileHook(...args) }));
vi.mock("./GovernmentIdStatus", () => ({
  GovernmentIdStatusBadge: ({ status }) => <span>{status}</span>,
  GovernmentIdReviewControl: () => <button type="button">Approve</button>,
}));

import IdReviewList from "./IdReviewList";

const items = [
  { userId: "a", name: "Ana Cruz", idType: "Passport", idNumberMasked: "•••• 1234", status: "pending_review", hasBack: false, autoCheck: { score: 90, flags: [] } },
  { userId: "b", name: "Ben Reyes", idType: "UMID", idNumberMasked: "•••• 9876", status: "pending_review", hasBack: true, autoCheck: { score: 40, flags: ["image_blank"] } },
];

const head = (name) => screen.getByRole("button", { name: new RegExp(name) });

describe("IdReviewList accordion", () => {
  it("starts collapsed, shows the chips, and requests no image until a row is opened", () => {
    fileHook.mockClear();
    render(<IdReviewList items={items} onReviewed={() => {}} resetKey="pending|1" />);
    expect(head("Ana Cruz").getAttribute("aria-expanded")).toBe("false");
    expect(head("Ben Reyes").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("Score 90")).toBeTruthy();
    expect(screen.getByText("1 flag")).toBeTruthy();
    expect(fileHook).not.toHaveBeenCalled();
  });

  it("only one row is open at a time, and clicking the open row closes it", () => {
    render(<IdReviewList items={items} onReviewed={() => {}} resetKey="pending|1" />);
    fireEvent.click(head("Ana Cruz"));
    expect(head("Ana Cruz").getAttribute("aria-expanded")).toBe("true");
    expect(head("Ana Cruz").getAttribute("aria-controls")).toBeTruthy();
    expect(fileHook).toHaveBeenCalled();
    fireEvent.click(head("Ben Reyes"));
    expect(head("Ana Cruz").getAttribute("aria-expanded")).toBe("false");
    expect(head("Ben Reyes").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(head("Ben Reyes"));
    expect(head("Ben Reyes").getAttribute("aria-expanded")).toBe("false");
  });

  it("collapses every row when the tab or page changes", () => {
    const { rerender } = render(<IdReviewList items={items} onReviewed={() => {}} resetKey="pending|1" />);
    fireEvent.click(head("Ben Reyes"));
    expect(head("Ben Reyes").getAttribute("aria-expanded")).toBe("true");
    rerender(<IdReviewList items={items} onReviewed={() => {}} resetKey="pending|2" />);
    expect(head("Ben Reyes").getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(head("Ben Reyes"));
    rerender(<IdReviewList items={items} onReviewed={() => {}} resetKey="verified|1" />);
    expect(head("Ben Reyes").getAttribute("aria-expanded")).toBe("false");
  });
});

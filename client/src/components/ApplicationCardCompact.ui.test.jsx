import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ApplicationCardCompact from "./ApplicationCardCompact";

vi.mock("./EmployerAvatar", () => ({ default: () => null }));

const application = {
  _id: "a1",
  status: "pending",
  resume: "uploads/resumes/a-very-long-resume-file-name-final-v7.pdf",
  vacancy: { _id: "v1", title: "Wholesale Sales Representative", employer: { companyName: "Salvatore General Merchandise" } },
};

const show = (props = {}) =>
  render(
    <MemoryRouter>
      <ApplicationCardCompact
        application={application}
        meta={{ label: "Pending", tone: "pending" }}
        title="Wholesale Sales Representative"
        company="Salvatore General Merchandise"
        location="Boac, Marinduque"
        appliedLabel="Applied Dec 7"
        canEdit
        canWithdraw
        onEdit={vi.fn()}
        onWithdraw={vi.fn()}
        {...props}
      />
    </MemoryRouter>
  );

describe("ApplicationCardCompact", () => {
  it("shows the title as a link, the status, the date and one company line, and never the résumé file name", () => {
    show();
    const link = screen.getByRole("link", { name: "Wholesale Sales Representative" });
    expect(link.getAttribute("href")).toBe("/jobs/v1");
    expect(screen.getByText("Pending")).toBeTruthy();
    expect(screen.getByText("Applied Dec 7")).toBeTruthy();
    expect(screen.getByText("Salvatore General Merchandise · Boac, Marinduque")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/resume-file-name|\.pdf/i);
    expect(screen.queryByRole("button", { name: /^View/ })).toBeNull();
  });

  it("the ... menu lists Edit and Withdraw for an application that allows both", () => {
    show();
    const trigger = screen.getByRole("button", { name: /More actions for/ });
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent.trim())).toEqual(["Edit", "Withdraw"]);
  });

  it("choosing Withdraw calls its handler and closes the menu", () => {
    const onWithdraw = vi.fn();
    show({ onWithdraw });
    fireEvent.click(screen.getByRole("button", { name: /More actions for/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Withdraw/ }));
    expect(onWithdraw).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("has no ... button when no action is allowed", () => {
    show({ canEdit: false, canWithdraw: false });
    expect(screen.queryByRole("button", { name: /More actions for/ })).toBeNull();
  });

  it("Esc closes the menu and focus goes back to the trigger", () => {
    show();
    const trigger = screen.getByRole("button", { name: /More actions for/ });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

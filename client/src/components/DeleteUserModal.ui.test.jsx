import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../services/api", () => ({
  adminAPI: { getDeletePreview: vi.fn(), deleteUser: vi.fn() },
}));

const { adminAPI } = await import("../services/api");
const { default: DeleteUserModal } = await import("./DeleteUserModal");

const employer = { _id: "e1", name: "Acme Corp", role: "employer", username: "acme", email: "hr@acme.test", isActive: true };

const open = (props = {}) => {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  render(<DeleteUserModal user={employer} onClose={onClose} onDeleted={onDeleted} {...props} />);
  return { onClose, onDeleted };
};
const submitButton = () => screen.getByRole("button", { name: "Delete permanently" });

beforeEach(() => {
  vi.clearAllMocks();
  adminAPI.getDeletePreview.mockResolvedValue({
    data: { permanent: true, summary: { role: "employer", postings: 3, openPostings: 2, applicationsReceived: 9, applicationsInProgress: 4, hires: 1 } },
  });
  adminAPI.deleteUser.mockResolvedValue({ data: { completed: true } });
});

describe("DeleteUserModal", () => {
  test("shows what will be erased, including an employer's postings and applications", async () => {
    open();
    expect(await screen.findByText(/3 posting\(s\) \(2 open\), 9 application\(s\) received/)).toBeTruthy();
    expect(screen.getByText(/job postings and every application they received are erased too/)).toBeTruthy();
  });

  test("stays locked until a reason, the typed username and the acknowledgement are all set", async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText(/3 posting/);
    expect(submitButton().disabled).toBe(true);

    await user.selectOptions(screen.getByLabelText("Reason"), "policy_violation");
    expect(submitButton().disabled).toBe(true);

    await user.type(screen.getByLabelText(/Type acme to confirm/), "acme");
    expect(submitButton().disabled).toBe(true);

    await user.click(screen.getByLabelText("I understand this cannot be undone."));
    expect(submitButton().disabled).toBe(false);

    // A wrong confirmation locks it again.
    await user.type(screen.getByLabelText(/Type acme to confirm/), "x");
    expect(submitButton().disabled).toBe(true);
  });

  test("sends the reason, the typed confirmation and acknowledge:true, then reports the result", async () => {
    const user = userEvent.setup();
    const { onDeleted } = open();
    await screen.findByText(/3 posting/);
    await user.selectOptions(screen.getByLabelText("Reason"), "fraud_or_fake");
    await user.type(screen.getByLabelText(/Type acme to confirm/), "acme");
    await user.click(screen.getByLabelText("I understand this cannot be undone."));
    await user.click(submitButton());

    await waitFor(() =>
      expect(adminAPI.deleteUser).toHaveBeenCalledWith("e1", { reason: "fraud_or_fake", note: "", confirm: "acme", acknowledge: true })
    );
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(employer, { completed: true }));
  });

  test("shows the server's message and stays open when the delete is refused", async () => {
    adminAPI.deleteUser.mockRejectedValue({ response: { status: 409, data: { message: "This account is already deleted." } } });
    const user = userEvent.setup();
    const { onDeleted } = open();
    await screen.findByText(/3 posting/);
    await user.selectOptions(screen.getByLabelText("Reason"), "other");
    await user.type(screen.getByLabelText(/Type acme to confirm/), "acme");
    await user.click(screen.getByLabelText("I understand this cannot be undone."));
    await user.click(submitButton());

    expect((await screen.findByRole("alert")).textContent).toContain("already deleted");
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

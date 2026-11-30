import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import AccountPasswordCard from "./AccountPasswordCard";
import { authAPI } from "../services/api";

// Google's real button is a cross-origin iframe; a plain button stands in and
// "returns" a fresh ID token.
vi.mock("./GoogleSignInButton", () => ({
  default: ({ onCredential }) => (
    <button type="button" onClick={() => onCredential("fresh-google-id-token")}>
      Continue with Google
    </button>
  ),
}));

vi.mock("../services/api", () => ({
  authAPI: { verifyAddPassword: vi.fn(), addPassword: vi.fn() },
}));

const googleOnlyUser = { _id: "u1", email: "juan@example.com", googleId: "g-1", hasPassword: false };
const GOOD = "Str0ng!Passw0rd";

const renderCard = (props = {}) => {
  const toast = { success: vi.fn(), error: vi.fn() };
  const onPasswordAdded = vi.fn();
  const utils = render(
    <MemoryRouter>
      <AccountPasswordCard user={googleOnlyUser} toast={toast} onPasswordAdded={onPasswordAdded} {...props} />
    </MemoryRouter>
  );
  return { ...utils, toast, onPasswordAdded };
};

const openDialog = () => fireEvent.click(screen.getByRole("button", { name: "Add a password" }));
const verify = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
  await screen.findByLabelText("New password");
};

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => i18n.changeLanguage("en"));
  authAPI.verifyAddPassword.mockResolvedValue({ data: { verificationToken: "proof-token", expiresIn: 300 } });
  authAPI.addPassword.mockResolvedValue({ data: { token: "new-session", hasPassword: true } });
});

describe("Add a password card", () => {
  it("shows only the title, the explanation and one button", () => {
    renderCard();
    expect(screen.getByText("Add a password", { selector: ".set-subrow__title" })).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByLabelText("New password")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("step 2 appears only after the Google verification succeeds", async () => {
    renderCard();
    openDialog();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Step 1 of 2")).toBeTruthy();
    expect(screen.queryByLabelText("New password")).toBeNull();

    await verify();
    expect(authAPI.verifyAddPassword).toHaveBeenCalledWith("fresh-google-id-token");
    expect(screen.getByText("Step 2 of 2")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("New password")));
  });

  it("a mismatched Google account stays on step 1 with an error and Retry", async () => {
    authAPI.verifyAddPassword.mockRejectedValue({ response: { status: 401, data: { code: "GOOGLE_ACCOUNT_MISMATCH" } } });
    renderCard();
    openDialog();
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/not the one linked/);
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("Add password stays disabled until the password is valid and confirmed, then closes with the success message", async () => {
    const { toast, onPasswordAdded } = renderCard();
    openDialog();
    await verify();

    const submit = screen.getByRole("button", { name: "Add password" });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "short" } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: GOOD } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: GOOD + "x" } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: GOOD } });
    expect(submit.disabled).toBe(false);

    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(authAPI.addPassword).toHaveBeenCalledWith("proof-token", GOOD);
    expect(toast.success).toHaveBeenCalledWith(
      "Password added. You can now sign in with your username or email and password."
    );
    expect(onPasswordAdded).toHaveBeenCalled();
  });

  it("each password field has its own eye toggle", async () => {
    renderCard();
    openDialog();
    await verify();
    const toggles = screen.getAllByRole("button", { name: "Show password" });
    expect(toggles).toHaveLength(2);
    fireEvent.click(toggles[0]);
    expect(screen.getByLabelText("New password").getAttribute("type")).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("closing early saves nothing and discards what was typed", async () => {
    renderCard();
    openDialog();
    await verify();
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: GOOD } });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(authAPI.addPassword).not.toHaveBeenCalled();

    openDialog();
    expect(screen.getByText("Step 1 of 2")).toBeTruthy();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("an expired verification sends the user back to step 1 with a message", async () => {
    authAPI.addPassword.mockRejectedValue({ response: { status: 401, data: { code: "ADD_PASSWORD_VERIFICATION_EXPIRED" } } });
    renderCard();
    openDialog();
    await verify();
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: GOOD } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: GOOD } });
    fireEvent.click(screen.getByRole("button", { name: "Add password" }));
    expect(await screen.findByText(/verification expired/i)).toBeTruthy();
    expect(screen.getByText("Step 1 of 2")).toBeTruthy();
  });
});

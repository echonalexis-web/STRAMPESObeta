import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import i18n from "../i18n";
import PasswordField from "./PasswordField";
import GoogleTermsButton from "./GoogleTermsButton";
import { useScrollTopOnChange } from "../hooks/useScrollTopOnChange";

// Google's real button is a cross-origin iframe; stand in a plain button that
// "returns" a credential when clicked.
vi.mock("./GoogleSignInButton", () => ({
  default: ({ onCredential }) => (
    <button type="button" onClick={() => onCredential("google-id-token")}>
      mock-google-popup
    </button>
  ),
}));

beforeEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

describe("PasswordField", () => {
  it("toggles between hidden and visible with an accessible pressed button", () => {
    render(<PasswordField id="pw" aria-label="Password" value="secret" onChange={() => {}} />);
    const input = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button", { name: "Show password" });

    expect(input.getAttribute("type")).toBe("password");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggle);
    expect(input.getAttribute("type")).toBe("text");
    const hide = screen.getByRole("button", { name: "Hide password" });
    expect(hide.getAttribute("aria-pressed")).toBe("true");
    expect(hide.getAttribute("aria-controls")).toBe("pw");

    fireEvent.click(hide);
    expect(input.getAttribute("type")).toBe("password");
  });

  it("never submits the surrounding form", () => {
    const onSubmit = vi.fn((e) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <PasswordField id="pw2" aria-label="Password" value="" onChange={() => {}} />
      </form>
    );
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("GoogleTermsButton", () => {
  beforeEach(() => vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client"));
  afterEach(() => vi.unstubAllEnvs());

  it("shows the terms dialog first; the Google popup is reachable only after I agree", () => {
    const onCredential = vi.fn();
    render(<GoogleTermsButton onCredential={onCredential} />);

    expect(screen.queryByText("mock-google-popup")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign up with Google" }));

    const dialog = screen.getByRole("dialog", { name: "Terms and Conditions" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.queryByText("mock-google-popup")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "I agree" }));
    fireEvent.click(screen.getByText("mock-google-popup"));

    expect(onCredential).toHaveBeenCalledWith("google-id-token");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Cancel and Escape close it without ever reaching Google, and focus returns to the trigger", () => {
    const onCredential = vi.fn();
    render(<GoogleTermsButton onCredential={onCredential} />);
    const trigger = screen.getByRole("button", { name: "Sign up with Google" });

    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onCredential).not.toHaveBeenCalled();
  });

  it("lists the employer 18+ statement when asked", () => {
    render(<GoogleTermsButton onCredential={() => {}} extraPoints={["employerAdult"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign up with Google" }));
    expect(screen.getByText(/18 years old or older/)).toBeTruthy();
  });
});

describe("useScrollTopOnChange (pages that scroll inside their own container)", () => {
  function Panel({ step }) {
    const ref = useRef(null);
    useScrollTopOnChange(ref, step);
    return <div data-testid="panel" ref={ref} />;
  }

  it("resets the container to the top when the step changes, not otherwise", () => {
    const { rerender } = render(<Panel step={1} />);
    const panel = screen.getByTestId("panel");
    panel.scrollTo = (opts) => { panel.scrollTop = opts.top; };

    panel.scrollTop = 480;
    rerender(<Panel step={1} />);
    expect(panel.scrollTop).toBe(480);

    rerender(<Panel step={2} />);
    expect(panel.scrollTop).toBe(0);
  });
});

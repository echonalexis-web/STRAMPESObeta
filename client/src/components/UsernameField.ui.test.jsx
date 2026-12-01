import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { useMemo, useState } from "react";
import UsernameField from "./UsernameField";
import { useUsernameField } from "../hooks/useUsernameField";
import { personUsernameCandidates } from "../utils/usernameSuggest";
import { authAPI } from "../services/api";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k) => k }) }));
vi.mock("../services/api", () => ({
  authAPI: { checkUsernameAvailable: vi.fn() },
}));

function Harness() {
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const candidates = useMemo(() => personUsernameCandidates({ firstName: first, surname: last }), [first, last]);
  const field = useUsernameField(candidates);
  return (
    <>
      <input aria-label="first" value={first} onChange={(e) => setFirst(e.target.value)} />
      <input aria-label="last" value={last} onChange={(e) => setLast(e.target.value)} />
      <UsernameField field={field} label="Username" />
    </>
  );
}

const input = () => screen.getByLabelText("Username");
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const suggestButton = () => screen.getByRole("button", { name: "register.usernameSuggest" });

describe("UsernameField suggestion", () => {
  beforeEach(() => {
    authAPI.checkUsernameAvailable.mockReset();
    authAPI.checkUsernameAvailable.mockResolvedValue({ data: { available: true } });
  });

  it("fills from the name while the user has not edited it", () => {
    render(<Harness />);
    type("first", "Humberto");
    type("last", "Perez");
    expect(input().value).toBe("humberto.perez");
  });

  it("stops overwriting after a manual edit", () => {
    render(<Harness />);
    type("first", "Humberto");
    type("last", "Perez");
    fireEvent.change(input(), { target: { value: "my_own_name" } });
    type("last", "Santos");
    expect(input().value).toBe("my_own_name");
  });

  it("Suggest another changes the suggestion and resumes auto-fill", () => {
    render(<Harness />);
    type("first", "Humberto");
    type("last", "Perez");
    fireEvent.change(input(), { target: { value: "typed" } });
    fireEvent.click(suggestButton());
    expect(input().value).toBe("h.perez");
    fireEvent.click(suggestButton());
    expect(input().value).toBe("humbertoperez");
  });

  it("status line shows only the failing rule, and the rules list is not rendered until opened", () => {
    render(<Harness />);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.change(input(), { target: { value: "ab" } });
    expect(input().getAttribute("aria-invalid")).toBe("true");
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("register.usernameRule.length");
    expect(status.textContent).not.toContain("register.usernameRule.reserved");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("shows Looks good for a valid name once nothing is wrong", async () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "valid_name" } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("register.usernameGoodAvailable"), {
      timeout: 2000,
    });
  });

  it("the rules icon opens the full list and stays available", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "register.usernameRulesButton" }));
    expect(screen.getByRole("tooltip").querySelectorAll("li").length).toBe(6);
  });

  it("helper says Suggested only while a suggestion fills the field", () => {
    render(<Harness />);
    expect(screen.queryByText("register.usernameSuggestHint")).toBeNull();
    type("first", "Humberto");
    type("last", "Perez");
    expect(screen.queryByText("register.usernameSuggestHint")).not.toBeNull();
    fireEvent.change(input(), { target: { value: "my_own" } });
    expect(screen.queryByText("register.usernameSuggestHint")).toBeNull();
  });

  it("shows Already taken when the check says so", async () => {
    authAPI.checkUsernameAvailable.mockResolvedValue({ data: { available: false } });
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "taken_name" } });
    await waitFor(() => expect(screen.getByText("register.usernameTaken")).toBeTruthy(), { timeout: 2000 });
  });
});

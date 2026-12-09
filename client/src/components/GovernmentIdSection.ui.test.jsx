import { describe, expect, test, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../services/api", () => ({
  authAPI: { getIdFormats: vi.fn(() => Promise.resolve({ data: { formats: {} } })) },
  governmentIdAPI: { getFile: vi.fn(() => Promise.reject(new Error("no file"))) },
}));

const { default: GovernmentIdSection } = await import("./GovernmentIdSection");

const TYPES = ["Driver's License", "Passport", "Other valid government-issued ID"];

function Harness() {
  const [value, setValue] = useState({});
  const [files, setFiles] = useState({});
  return (
    <GovernmentIdSection
      value={value}
      onChange={(patch) => setValue((prev) => ({ ...prev, ...patch }))}
      files={files}
      onFileChange={(side, file) => setFiles((prev) => ({ ...prev, [side]: file }))}
      typeOptions={TYPES}
    />
  );
}

describe("GovernmentIdSection", () => {
  test("choosing a type shows the number, uploads and consent; nothing chosen hides them", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.queryByLabelText(/License No\./)).toBeNull();
    expect(screen.queryByText("Front of ID")).toBeNull();

    await user.selectOptions(screen.getByLabelText("ID type"), "Driver's License");
    expect(screen.getByLabelText(/License No\./)).toBeTruthy();
    expect(screen.getByText("Front of ID")).toBeTruthy();
    expect(screen.getByText("Back of ID")).toBeTruthy();
    expect(screen.getByRole("checkbox")).toBeTruthy();

    await user.selectOptions(screen.getByLabelText("ID type"), "");
    expect(screen.queryByText("Front of ID")).toBeNull();
  });

  test("Passport hides the back upload and relabels the number", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.selectOptions(screen.getByLabelText("ID type"), "Passport");
    expect(screen.getByLabelText(/Passport No\./)).toBeTruthy();
    expect(screen.getByText("Front of ID")).toBeTruthy();
    expect(screen.queryByText("Back of ID")).toBeNull();
  });

  test("Other asks to specify the ID type", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.selectOptions(screen.getByLabelText("ID type"), "Other valid government-issued ID");
    expect(screen.getByLabelText(/Specify ID type/)).toBeTruthy();
  });
});

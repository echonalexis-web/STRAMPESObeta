import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OnboardingProfilePreview from "./OnboardingProfilePreview";

const FORM = {
  firstName: "Maria", middleName: "", surname: "Santos", suffix: "",
  preferredOccupations: ["Welder", "Cook"],
  presentAddress: { municipality: "Boac", province: "Marinduque" },
  educationalAttainment: "College Graduate",
  workExperience: "1–3 years",
  availabilityStatus: "Actively Looking",
};

describe("OnboardingProfilePreview", () => {
  test("shows the entered name, headline, place, skills, industries and background", () => {
    render(<OnboardingProfilePreview user={{}} form={FORM} skills={["Welding", "Cooking"]} preferredIndustries={["Manufacturing"]} />);
    expect(screen.getByText("Maria Santos")).toBeTruthy();
    expect(screen.getAllByText("Welder").length).toBeGreaterThan(0); // headline, and the "Looking for" chips
    expect(screen.getByText("Boac, Marinduque")).toBeTruthy();
    expect(screen.getByText("Welding")).toBeTruthy();
    expect(screen.getByText("Manufacturing")).toBeTruthy();
    expect(screen.getByText("College Graduate")).toBeTruthy();
  });

  test("placeholders appear where nothing is entered yet", () => {
    render(<OnboardingProfilePreview user={{ name: "Jo" }} form={{}} skills={[]} preferredIndustries={[]} />);
    expect(screen.getByText("Jo")).toBeTruthy();
    expect(screen.getByText("No skills added yet")).toBeTruthy();
    expect(screen.getByText("No industries picked yet")).toBeTruthy();
    expect(screen.getByText("Add where you live")).toBeTruthy();
  });

  test("Edit sends the person back to that section's step; many skills collapse to +N", async () => {
    const onEditStep = vi.fn();
    const many = Array.from({ length: 11 }, (_, i) => `Skill ${i + 1}`);
    render(<OnboardingProfilePreview user={{}} form={FORM} skills={many} preferredIndustries={[]} onEditStep={onEditStep} />);
    expect(screen.getByText("+3 more")).toBeTruthy();
    await userEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    expect(onEditStep).toHaveBeenCalled();
  });
});

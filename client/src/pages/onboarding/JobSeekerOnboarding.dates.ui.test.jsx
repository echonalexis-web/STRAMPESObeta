import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useState } from "react";
import i18n from "../../i18n";
import JobSeekerOnboarding from "./JobSeekerOnboarding";
import { AuthContext } from "../../context/AuthContext";
import { TWENTY_FIRST_CENTURY_SKILLS } from "../../constants/nsrpOptions";
import { monthValue } from "../../utils/onboardingRev3";

vi.mock("../../services/api", async (importOriginal) => ({
  ...(await importOriginal()),
  authAPI: { updateProfile: vi.fn(), setUsername: vi.fn(), usernameAvailable: vi.fn() },
  governmentIdAPI: { get: vi.fn(() => Promise.resolve({ data: null })), submit: vi.fn() },
  systemOptionsAPI: { list: vi.fn(() => Promise.resolve({ data: { options: [] } })) },
}));
vi.mock("../../components/AvatarPicker", () => ({ default: () => null }));
vi.mock("../../components/IdOcrReview", () => ({ default: () => null }));

const USER_ID = "u1";
const DRAFT_KEY = `jobseekerOnboarding_${USER_ID}`;
const presentAddress = { street: "", region: "IV-B", province: "Marinduque", municipality: "Boac", barangay: "Poblacion" };
const FIVE = TWENTY_FIRST_CENTURY_SKILLS.slice(0, 5);

const completeForm = (extra = {}) => ({
  surname: "Dela Cruz",
  firstName: "Ana",
  phone: "917 123 4567",
  dateOfBirth: "2000-01-01",
  gender: "Female",
  address: "Brgy. Poblacion",
  preferredOccupations: ["Welder"],
  availabilityStatus: "Actively Looking",
  educationalAttainment: "College Level",
  currentlyInSchool: false,
  workExperience: "Fresh Graduate",
  civilStatus: "Single",
  citizenship: "Filipino",
  placeOfBirth: "Boac",
  presentAddress,
  employmentStatus: "unemployed",
  unemploymentReason: "fresh_grad",
  activelyLookingForWork: true,
  lookingDuration: "3 months",
  willingToWorkImmediately: true,
  twentyFirstCenturySkills: FIVE,
  ...extra,
});

const storeDraft = ({ step, form = {} }) => {
  localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({ form: completeForm(form), preferredIndustries: ["Construction"], industryPreferenceLevel: "flexible", skills: ["Welding"], step }),
  );
};
const draftForm = () => JSON.parse(localStorage.getItem(DRAFT_KEY)).form;

const authUser = { _id: USER_ID, role: "jobseeker", name: "Ana", phone: "", hasCompletedOnboarding: false };
const renderPage = () =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user: authUser, login: vi.fn(), setUser: vi.fn() }}>
        <JobSeekerOnboarding />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const box = (id) => document.getElementById(id);
const errorText = (id) => document.getElementById(`${id}-error`)?.textContent || "";

const EMPTY_JOB = { companyName: "", address: "", position: "", dateFrom: "", dateTo: "", status: "" };

beforeEach(async () => {
  localStorage.clear();
  await act(() => i18n.changeLanguage("en"));
  window.requestAnimationFrame = (cb) => { cb(0); return 0; };
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});

// Root cause evidence: the old work-history control was <input type="month" value={monthValue(x)} onChange={raw}>.
// A browser without a native month picker (Firefox desktop, older Safari) renders it as a plain text box, so each
// partial keystroke ("2", "20", ..., "2020-0") goes through monthValue() -> "" and React writes "" back.
describe("root cause of the old Work History FROM/TO", () => {
  function OldMonthInput() {
    const [raw, setRaw] = useState("");
    return <input aria-label="old from" type="text" value={monthValue(raw)} onChange={(e) => setRaw(e.target.value)} />;
  }
  it("typing a whole yyyy-mm leaves the old text box empty: every partial keystroke is wiped", async () => {
    const user = userEvent.setup();
    render(<OldMonthInput />);
    const input = screen.getByLabelText("old from");
    await user.type(input, "2020-03");
    expect(input.value).toBe("");
  });
  it("the old pattern can never accept a keystroke that is not already a complete yyyy-mm", async () => {
    const user = userEvent.setup();
    render(<OldMonthInput />);
    const input = screen.getByLabelText("old from");
    await user.type(input, "2");
    expect(input.value).toBe("");
    await user.type(input, "0");
    expect(input.value).toBe("");
  });
});

describe("onboarding work history dates (DateField, month precision)", () => {
  it("typing 032020 into FROM sticks as stored yyyy-mm; TO 022020 errors under TO; fixing FROM re-validates TO", async () => {
    const user = userEvent.setup();
    storeDraft({ step: 5, form: { workHistory: [{ ...EMPTY_JOB, companyName: "Co" }] } });
    renderPage();
    const from = box("workHistoryDateFrom-0");
    const to = box("workHistoryDateTo-0");
    expect(from.getAttribute("type")).toBe("text");

    await user.type(from, "032020");
    expect(from.value).toBe("03/2020");
    await waitFor(() => expect(draftForm().workHistory[0].dateFrom).toBe("2020-03"));

    await user.type(to, "022020");
    expect(to.value).toBe("02/2020");
    await waitFor(() => expect(draftForm().workHistory[0].dateTo).toBe("2020-02"));
    await user.tab(); // blur TO
    expect(errorText("workHistoryDateTo-0")).toBe("The end month can't be before the start month.");
    expect(to.getAttribute("aria-invalid")).toBe("true");
    expect(errorText("workHistoryDateFrom-0")).toBe("");

    // FROM moves earlier: TO is valid again
    await user.clear(from);
    await user.type(from, "012020");
    await user.tab();
    expect(errorText("workHistoryDateTo-0")).toBe("");
    expect(to.getAttribute("aria-invalid")).toBeNull();
  });

  it("TO empty (still working) is accepted and Next moves on", () => {
    storeDraft({ step: 5, form: { workHistory: [{ ...EMPTY_JOB, companyName: "Co", dateFrom: "2020-03", dateTo: "" }] } });
    renderPage();
    next();
    expect(screen.getByText("Step 6 of 10")).toBeTruthy();
  });

  it("Next blocks a TO before FROM and a future FROM, shows each message under its own field and focuses the first", () => {
    storeDraft({
      step: 5,
      form: {
        workHistory: [
          { ...EMPTY_JOB, companyName: "A", dateFrom: "2020-05", dateTo: "2020-01" },
          { ...EMPTY_JOB, companyName: "B", dateFrom: "2999-01", dateTo: "" },
        ],
      },
    });
    renderPage();
    next();
    expect(screen.getByText("Step 5 of 10")).toBeTruthy();
    expect(errorText("workHistoryDateTo-0")).toBe("The end month can't be before the start month.");
    expect(errorText("workHistoryDateFrom-1")).toBe("The start month can't be in the future.");
    expect(box("workHistoryDateTo-0").getAttribute("aria-invalid")).toBe("true");
    expect(box("workHistoryDateTo-0").getAttribute("aria-describedby")).toContain("workHistoryDateTo-0-error");
    expect(document.activeElement).toBe(box("workHistoryDateTo-0"));
    // editing FROM of row 0 clears the TO error of that row straight away
    fireEvent.change(box("workHistoryDateFrom-0"), { target: { value: "01/2019" } });
    expect(errorText("workHistoryDateTo-0")).toBe("");
  });

  it("a future FROM typed in shows the error on blur, before Next", async () => {
    const user = userEvent.setup();
    storeDraft({ step: 5, form: { workHistory: [{ ...EMPTY_JOB }] } });
    renderPage();
    await user.type(box("workHistoryDateFrom-0"), "012999");
    await user.tab();
    expect(errorText("workHistoryDateFrom-0")).toBe("The start month can't be in the future.");
  });

  it("saved legacy values load without being rewritten: yyyy-mm-dd as mm/yyyy, a plain school year as a hint", () => {
    storeDraft({
      step: 5,
      form: { yearGraduated: "2019", workHistory: [{ ...EMPTY_JOB, companyName: "Old", dateFrom: "2010-01-15", dateTo: "2011-02-20" }] },
    });
    renderPage();
    expect(box("workHistoryDateFrom-0").value).toBe("01/2010");
    expect(box("workHistoryDateTo-0").value).toBe("02/2011");
    expect(box("yearGraduated").value).toBe("");
    expect(document.getElementById("yearGraduated-legacy").textContent).toContain("2019");
    const form = draftForm();
    expect(form.yearGraduated).toBe("2019");
    expect(form.workHistory[0]).toMatchObject({ dateFrom: "2010-01-15", dateTo: "2011-02-20" });
  });

  it("year graduated is mm/yyyy and stored yyyy-mm", async () => {
    const user = userEvent.setup();
    storeDraft({ step: 5 });
    renderPage();
    await user.type(box("yearGraduated"), "062019");
    expect(box("yearGraduated").value).toBe("06/2019");
    await waitFor(() => expect(draftForm().yearGraduated).toBe("2019-06"));
  });

  it("rows keep what was typed when the list re-sorts after focus leaves the section", async () => {
    const user = userEvent.setup();
    storeDraft({
      step: 5,
      form: { workHistory: [{ ...EMPTY_JOB, companyName: "Old", dateFrom: "2005-01", dateTo: "2008-06" }, { ...EMPTY_JOB, companyName: "New", dateFrom: "2022-01", dateTo: "2024-06" }] },
    });
    renderPage();
    const from = box("workHistoryDateFrom-0");
    await user.clear(from);
    await user.type(from, "072005");
    expect(from.value).toBe("07/2005");
    fireEvent.blur(from, { relatedTarget: document.body });
    await waitFor(() => expect(box("workHistoryDateFrom-0").value).toBe("01/2022"));
    expect(box("workHistoryDateFrom-1").value).toBe("07/2005");
    expect(draftForm().workHistory.map((row) => row.dateFrom)).toEqual(["2022-01", "2005-07"]);
  });
});

describe("work history re-sort does not move rows under an open calendar", () => {
  const twoRows = () =>
    storeDraft({
      step: 5,
      form: { workHistory: [{ ...EMPTY_JOB, companyName: "Old", dateFrom: "2005-01", dateTo: "2008-06" }, { ...EMPTY_JOB, companyName: "New", dateFrom: "2022-01", dateTo: "2024-06" }] },
    });
  const firstFrom = () => box("workHistoryDateFrom-0");

  it("blur with relatedTarget null while the calendar is open keeps the order; it sorts once the calendar is closed", async () => {
    const user = userEvent.setup();
    twoRows();
    renderPage();
    await user.click(within(document.getElementById("workHistory-section")).getAllByRole("button", { name: "Open calendar" })[0]);
    expect(document.documentElement.hasAttribute("data-date-calendar-open")).toBe(true);
    fireEvent.blur(firstFrom(), { relatedTarget: null });
    expect(firstFrom().value).toBe("01/2005");
    expect(draftForm().workHistory.map((row) => row.companyName)).toEqual(["Old", "New"]);
    await user.keyboard("{Escape}");
    expect(document.documentElement.hasAttribute("data-date-calendar-open")).toBe(false);
    fireEvent.focus(firstFrom());
    fireEvent.blur(firstFrom(), { relatedTarget: document.body });
    await waitFor(() => expect(draftForm().workHistory.map((row) => row.companyName)).toEqual(["New", "Old"]));
  });

  it("a pointer that just started inside the list (Safari: buttons take no focus) suppresses the sort until focus lands inside again", async () => {
    twoRows();
    renderPage();
    const button = within(document.getElementById("workHistory-section")).getAllByRole("button", { name: "Open calendar" })[0];
    fireEvent.mouseDown(button);
    fireEvent.blur(firstFrom(), { relatedTarget: null });
    expect(draftForm().workHistory.map((row) => row.companyName)).toEqual(["Old", "New"]);
    fireEvent.focus(firstFrom());
    fireEvent.blur(firstFrom(), { relatedTarget: document.body });
    await waitFor(() => expect(draftForm().workHistory.map((row) => row.companyName)).toEqual(["New", "Old"]));
  });

  it("Next still sorts newest first", async () => {
    twoRows();
    renderPage();
    next();
    expect(screen.getByText("Step 6 of 10")).toBeTruthy();
    await waitFor(() => expect(draftForm().workHistory.map((row) => row.companyName)).toEqual(["New", "Old"]));
  });
});

describe("onboarding other dates", () => {
  it("date of birth is a masked DateField that keeps yyyy-mm-dd and rejects a future date", async () => {
    const user = userEvent.setup();
    storeDraft({ step: 1, form: { dateOfBirth: "" } });
    renderPage();
    const dob = box("dateOfBirth");
    await user.type(dob, "03152001");
    expect(dob.value).toBe("03/15/2001");
    await waitFor(() => expect(draftForm().dateOfBirth).toBe("2001-03-15"));
    await user.clear(dob);
    await user.type(dob, "01012999");
    await user.tab();
    expect(errorText("dateOfBirth")).toBe("Your date of birth can't be in the future.");
  });

  it("training duration is a full mm/dd/yyyy date and TO before FROM is rejected on Next", () => {
    storeDraft({
      step: 6,
      form: { vocationalTrainings: [{ course: "Welding", institution: "", institutionOther: "", durationFrom: "2022-05-10", durationTo: "2022-05-01", certificate: "" }] },
    });
    renderPage();
    expect(box("trainingDurationFrom-0").value).toBe("05/10/2022");
    next();
    expect(screen.getByText("Step 6 of 10")).toBeTruthy();
    expect(errorText("trainingDurationTo-0")).toBe("The end date can't be before the start date.");
  });

  it("a legacy yyyy-mm training date shows the hint and is kept until edited", () => {
    storeDraft({
      step: 6,
      form: { vocationalTrainings: [{ course: "Welding", institution: "", institutionOther: "", durationFrom: "2022-05", durationTo: "", certificate: "" }] },
    });
    renderPage();
    expect(box("trainingDurationFrom-0").value).toBe("");
    expect(document.getElementById("trainingDurationFrom-0-legacy").textContent).toContain("2022-05");
    expect(draftForm().vocationalTrainings[0].durationFrom).toBe("2022-05");
  });

  it("eligibility expiry, license valid until and exam date use the shared date field", async () => {
    const user = userEvent.setup();
    storeDraft({
      step: 6,
      form: {
        eligibilities: [{ name: "Professional", rating: "", examDate: "", licenseNumber: "", expiryDate: "" }],
        professionalLicenses: [{ name: "Nurse", validUntil: "" }],
      },
    });
    renderPage();
    expect(document.querySelectorAll('input[type="date"]').length).toBe(0);
    await user.type(box("eligibility-expiry-0"), "05012030");
    await user.type(box("license-valid-until-0"), "12312031");
    await user.type(box("eligibility-date-0"), "03152018");
    await waitFor(() => {
      const form = draftForm();
      expect(form.eligibilities[0]).toMatchObject({ expiryDate: "2030-05-01", examDate: "2018-03-15" });
      expect(form.professionalLicenses[0].validUntil).toBe("2031-12-31");
    });
  });
});

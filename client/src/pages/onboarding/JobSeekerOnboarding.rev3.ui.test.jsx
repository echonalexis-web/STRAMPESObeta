import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../../i18n";
import JobSeekerOnboarding from "./JobSeekerOnboarding";
import { AuthContext } from "../../context/AuthContext";
import { authAPI } from "../../services/api";
import { TWENTY_FIRST_CENTURY_SKILLS } from "../../constants/nsrpOptions";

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

// A draft that is complete on every required step.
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

const storeDraft = ({ step, form = {}, skills = ["Welding"], preferredIndustries = ["Construction"] }) => {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ form: completeForm(form), preferredIndustries, industryPreferenceLevel: "flexible", skills, step }));
};

const user = { _id: USER_ID, role: "jobseeker", name: "Ana", phone: "", hasCompletedOnboarding: false };

const renderPage = () =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user, login: vi.fn(), setUser: vi.fn() }}>
        <JobSeekerOnboarding />
      </AuthContext.Provider>
    </MemoryRouter>
  );

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));

beforeEach(async () => {
  localStorage.clear();
  await act(() => i18n.changeLanguage("en"));
  window.requestAnimationFrame = (cb) => { cb(0); return 0; };
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe("onboarding step 3 (Rev 3 skills)", () => {
  it("blocks Next with the 'Pick 5 skills' error when 4 twenty-first-century skills are picked", () => {
    storeDraft({ step: 3, form: { twentyFirstCenturySkills: FIVE.slice(0, 4) } });
    renderPage();
    expect(screen.getByText("Step 3 of 10")).toBeTruthy();
    next();
    expect(screen.getByText("Step 3 of 10")).toBeTruthy();
    expect(document.getElementById("twentyFirstCenturySkills-error").textContent).toContain("Pick 5 skills");
  });

  it("advances to step 4 when exactly 5 are picked", () => {
    storeDraft({ step: 3 });
    renderPage();
    next();
    expect(screen.getByText("Step 4 of 10")).toBeTruthy();
  });

  it("ticking a fifth skill clears the error and lets Next through", () => {
    storeDraft({ step: 3, form: { twentyFirstCenturySkills: FIVE.slice(0, 4) } });
    renderPage();
    next();
    fireEvent.click(screen.getByRole("button", { name: TWENTY_FIRST_CENTURY_SKILLS[5] }));
    expect(document.getElementById("twentyFirstCenturySkills-error")).toBeNull();
    next();
    expect(screen.getByText("Step 4 of 10")).toBeTruthy();
  });

  it("loads a draft with five saved skills as chips under a collapsed header with a 5 of 5 badge", () => {
    storeDraft({ step: 3 });
    renderPage();
    expect(document.getElementById("twentyFirstCenturySkills-toggle").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("5 of 5")).toBeTruthy();
    FIVE.forEach((name) => expect(screen.getByRole("button", { name: `Remove ${name}` })).toBeTruthy());
  });

  it("keeps the technical skills section folded when nothing is saved, and open with chips of what is saved", () => {
    storeDraft({ step: 3 });
    renderPage();
    expect(document.getElementById("technicalSkillsInformal-toggle").getAttribute("aria-expanded")).toBe("false");
  });

  it("loads saved technical skills (checkbox-era array of strings) with the section open", () => {
    storeDraft({ step: 3, form: { technicalSkillsInformal: ["Welding", "Cooking"] } });
    renderPage();
    expect(document.getElementById("technicalSkillsInformal-toggle").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("2 selected")).toBeTruthy();
  });

  it("Others in technical skills needs its text before Next", () => {
    storeDraft({ step: 3, form: { technicalSkillsInformal: ["Others"], technicalSkillsOther: "" } });
    renderPage();
    next();
    expect(screen.getByText("Step 3 of 10")).toBeTruthy();
    expect(document.getElementById("technicalSkillsOther-error")).toBeTruthy();
  });
});

describe("onboarding step 4 (job preference rows)", () => {
  it("seeds rows from a draft that only has legacy preferredOccupations, and shows no industry control", () => {
    storeDraft({ step: 4, form: { preferredOccupations: ["Welder", "Cook"] } });
    renderPage();
    expect(document.getElementById("jobPreferences-0-occupation").value).toBe("Welder");
    expect(document.getElementById("jobPreferences-1-occupation").value).toBe("Cook");
    expect(document.getElementById("jobPreferences-0-industry")).toBeNull();
    expect(document.querySelector("#jobPreferences select")).toBeNull();
  });

  it("a draft with a saved row industry loads it unchanged and Next passes without touching it", () => {
    storeDraft({ step: 4, form: { jobPreferences: [{ occupation: "Welder", industry: "Construction" }], preferredOccupations: ["Welder"] } });
    renderPage();
    expect(document.getElementById("jobPreferences-0-occupation").value).toBe("Welder");
    next();
    expect(screen.getByText("Step 5 of 10")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)).form.jobPreferences).toEqual([{ occupation: "Welder", industry: "Construction" }]);
  });

  it("shows the jobPreferences error inline when there is no occupation at all", () => {
    storeDraft({ step: 4, form: { preferredOccupations: [] } });
    renderPage();
    next();
    expect(document.getElementById("jobPreferences-error")).toBeTruthy();
  });
});

describe("onboarding step 5 (education and work history)", () => {
  it("asks if currently in school and lists the Rev 3 education levels in order", () => {
    storeDraft({ step: 5, form: { currentlyInSchool: null, educationalAttainment: "" } });
    renderPage();
    expect(screen.getByRole("group", { name: /currently in school/i })).toBeTruthy();
    const select = document.getElementById("educationalAttainment");
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "Select", "No formal education", "Elementary Level", "Elementary Graduate", "High School Level", "High School Graduate",
      "College Level", "Technical-vocational graduate", "College Graduate", "Post Graduate",
    ]);
    next();
    expect(document.getElementById("currentlyInSchool-error")).toBeTruthy();
  });

  it("keeps a legacy education value visible as an extra option", () => {
    storeDraft({ step: 5, form: { educationalAttainment: "Master's Degree" } });
    renderPage();
    expect(document.getElementById("educationalAttainment").value).toBe("Master's Degree");
  });

  it("work history uses mm/yyyy date fields, four statuses, a 10-year warning, and sorts newest first on leaving the section", () => {
    storeDraft({
      step: 5,
      form: {
        workHistory: [
          { companyName: "Old Co", address: "", position: "", dateFrom: "2005-01", dateTo: "2008-06", status: "Casual" },
          { companyName: "New Co", address: "", position: "", dateFrom: "2022-01", dateTo: "2024-06", status: "Permanent" },
        ],
      },
    });
    renderPage();
    expect(document.querySelectorAll('input[type="month"]').length).toBe(0);
    const months = [...document.getElementById("workHistory-section").querySelectorAll("input.date-field__input")];
    expect(months.map((el) => el.id)).toEqual(["workHistoryDateFrom-0", "workHistoryDateTo-0", "workHistoryDateFrom-1", "workHistoryDateTo-1"]);
    expect(months.map((el) => el.value)).toEqual(["01/2005", "06/2008", "01/2022", "06/2024"]);
    const statuses = [...document.querySelectorAll("select")].filter((s) => [...s.options].some((o) => o.value === "Probationary"));
    expect([...statuses[0].options].map((o) => o.value)).toEqual(["", "Permanent", "Contractual", "Part-time", "Probationary", "Casual"]);
    expect(screen.getAllByText(/ended more than 10 years ago/i).length).toBe(1);
    const section = document.getElementById("workHistory-section");
    fireEvent.blur(within(section).getAllByRole("textbox")[0], { relatedTarget: document.body });
    const names = within(section).getAllByLabelText(/Company Name/i).map((el) => el.value);
    expect(names).toEqual(["New Co", "Old Co"]);
  });
});

describe("onboarding step 6 and 7", () => {
  it("step 6 offers training Completed, in-training, license number/expiry and the Rev 3 sections", () => {
    storeDraft({
      step: 6,
      form: {
        vocationalTrainings: [{ course: "Welding NC II", institution: "", institutionOther: "", durationFrom: "", durationTo: "", certificate: "" }],
        eligibilities: [{ name: "", rating: "", examDate: "", licenseNumber: "123", expiryDate: "" }],
      },
    });
    renderPage();
    expect(screen.getByRole("group", { name: /currently in training/i })).toBeTruthy();
    expect(screen.getByRole("group", { name: /completed/i })).toBeTruthy();
    expect(document.getElementById("eligibilityName-0")).toBeTruthy();
    expect(screen.getByLabelText(/License number/i)).toBeTruthy();
    expect(screen.getByLabelText(/Expiry date/i)).toBeTruthy();
    expect(screen.getByRole("group", { name: /Dialects spoken/i })).toBeTruthy();
    next();
    expect(screen.getByText("Step 6 of 10")).toBeTruthy();
    expect(document.getElementById("eligibilityName-0-error")).toBeTruthy();
  });

  it("step 7 civil status lists exactly the Rev 3 choices; a legacy value shows only when selected", () => {
    storeDraft({ step: 7, form: { civilStatus: "" } });
    const view = renderPage();
    const select = document.getElementById("civilStatus");
    expect([...select.options].map((o) => o.value)).toEqual(["", "Single", "Married", "Widowed", "Separated", "Other"]);
    view.unmount();
    storeDraft({ step: 7, form: { civilStatus: "Divorced" } });
    renderPage();
    expect([...document.getElementById("civilStatus").options].map((o) => o.value)).toContain("Divorced");
  });
});

describe("onboarding step 8 (actively looking and disability Others)", () => {
  it("ticking Others, specify reveals a required disabilityOther box", () => {
    storeDraft({ step: 8 });
    renderPage();
    expect(document.getElementById("disabilityOther")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Others, specify/i }));
    expect(document.getElementById("disabilityOther")).toBeTruthy();
    next();
    expect(screen.getByText("Step 8 of 10")).toBeTruthy();
    expect(document.getElementById("disabilityOther-error")).toBeTruthy();
  });

  it("asks the two actively-looking questions and blocks Next until answered", () => {
    storeDraft({ step: 8, form: { activelyLookingForWork: null, willingToWorkImmediately: null } });
    renderPage();
    next();
    expect(document.getElementById("activelyLookingForWork-error")).toBeTruthy();
    expect(document.getElementById("willingToWorkImmediately-error")).toBeTruthy();
  });

  it("puts the two questions in one row and, for Yes, shows the duration field under it", () => {
    storeDraft({ step: 8, form: { lookingDuration: "" } });
    renderPage();
    const row = document.querySelector(".nsrp-looking__row");
    expect(row.contains(document.getElementById("activelyLookingForWork"))).toBe(true);
    expect(row.contains(document.getElementById("willingToWorkImmediately"))).toBe(true);
    expect(screen.getByRole("group", { name: /How long have you been looking/i })).toBeTruthy();
  });

  it("Yes with no duration blocks Next with an inline error on the number box; a number lets it through", () => {
    storeDraft({ step: 8, form: { lookingDuration: "" } });
    renderPage();
    next();
    expect(screen.getByText("Step 8 of 10")).toBeTruthy();
    expect(document.getElementById("lookingDuration-error")).toBeTruthy();
    expect(document.getElementById("lookingDuration").getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(document.getElementById("lookingDuration"), { target: { value: "2" } });
    expect(document.getElementById("lookingDuration-error")).toBeNull();
    next();
    expect(screen.getByText("Step 9 of 10")).toBeTruthy();
  });

  it("switching to No hides the duration and clears the draft's lookingDuration", () => {
    storeDraft({ step: 8, form: { lookingDuration: "3 months" } });
    renderPage();
    expect(document.getElementById("lookingDuration").value).toBe("3");
    fireEvent.click(document.getElementById("activelyLookingForWork-no"));
    expect(document.getElementById("lookingDuration")).toBeNull();
    next();
    expect(screen.getByText("Step 9 of 10")).toBeTruthy();
  });
});

describe("onboarding final step (consent and submit)", () => {
  it("Finish without the certification shows the consent error and sends nothing", async () => {
    storeDraft({ step: 10 });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Finish Setup" }));
    await waitFor(() => expect(document.getElementById("nsrpConsent-error")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();
  });

  it("a restored draft holding a stale nsrpConsent: true shows the box unticked and Finish is blocked until it is ticked in-session", async () => {
    authAPI.updateProfile.mockResolvedValue({ data: { user: { _id: USER_ID } } });
    storeDraft({ step: 10, form: { nsrpConsent: true } });
    renderPage();
    const box = screen.getByRole("checkbox", { name: /certify/i });
    expect(box.checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Finish Setup" }));
    await waitFor(() => expect(document.getElementById("nsrpConsent-error")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: /certify/i }));
    expect(screen.getByRole("checkbox", { name: /certify/i }).checked).toBe(true);
    expect(document.getElementById("nsrpConsent-error")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Finish Setup" }));
    await waitFor(() => expect(authAPI.updateProfile).toHaveBeenCalledTimes(1));
    expect(authAPI.updateProfile.mock.calls[0][0].get("nsrpConsent")).toBe("true");
  });

  it("with the certification ticked it submits the Rev 3 fields and nsrpConsent 'true'", async () => {
    authAPI.updateProfile.mockResolvedValue({ data: { user: { _id: USER_ID } } });
    storeDraft({ step: 10, form: { disability: ["Others"], disabilityOther: "Asthma", dialects: ["Tagalog"] } });
    renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: /certify/i }));
    fireEvent.click(screen.getByRole("button", { name: "Finish Setup" }));
    await waitFor(() => expect(authAPI.updateProfile).toHaveBeenCalledTimes(1));
    const data = authAPI.updateProfile.mock.calls[0][0];
    expect(data.get("nsrpConsent")).toBe("true");
    expect(JSON.parse(data.get("twentyFirstCenturySkills"))).toEqual(FIVE);
    expect(data.get("disabilityOther")).toBe("Asthma");
    expect(JSON.parse(data.get("dialects"))).toEqual(["Tagalog"]);
    expect(data.get("currentlyInSchool")).toBe("false");
    expect(data.get("activelyLookingForWork")).toBe("true");
    // legacy occupations were seeded into one row
    expect(JSON.parse(data.get("jobPreferences"))).toEqual([{ occupation: "Welder", industry: "" }]);
  });
});

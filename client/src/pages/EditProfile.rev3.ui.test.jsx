import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import EditProfile from "./EditProfile";
import { AuthContext } from "../context/AuthContext";
import { authAPI } from "../services/api";
import { TWENTY_FIRST_CENTURY_SKILLS } from "../constants/nsrpOptions";

const confirmFn = vi.fn(() => Promise.resolve(true));
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock("../components/feedback/context", () => ({ useToast: () => toast, useConfirm: () => confirmFn }));
vi.mock("../services/api", async (importOriginal) => ({
  ...(await importOriginal()),
  authAPI: { getProfile: vi.fn(), updateProfile: vi.fn() },
  governmentIdAPI: { get: vi.fn(() => Promise.resolve({ data: null })), submit: vi.fn() },
  systemOptionsAPI: { list: vi.fn(() => Promise.resolve({ data: { options: [] } })) },
  jobseekerDocumentAPI: { upload: vi.fn() },
  verificationAPI: { submit: vi.fn() },
}));
vi.mock("../components/IdOcrReview", () => ({ default: () => null }));

const USER_ID = "u1";
const DRAFT_KEY = `editProfileState_${USER_ID}`;
const FIVE = TWENTY_FIRST_CENTURY_SKILLS.slice(0, 5);

const authUser = { _id: USER_ID, role: "jobseeker", name: "Ana Cruz", phone: "" };

const profileResponse = ({ user = {}, profile = {} } = {}) => ({
  data: {
    user: { _id: USER_ID, role: "jobseeker", name: "Ana Cruz", surname: "Cruz", firstName: "Ana", email: "ana@example.test", about: "Hello", ...user },
    profile: { civilStatus: "Single", citizenship: "Filipino", ...profile },
    profileCompleteness: null,
  },
});

// What the save endpoint answers: the same shape as the profile read.
const mockSave = () => authAPI.updateProfile.mockImplementation(() => Promise.resolve({ data: { message: "ok", ...profileResponse().data } }));

const renderPage = async (tab, response = profileResponse()) => {
  authAPI.getProfile.mockResolvedValue(response);
  // A save answers with the same profile, as the server does when nothing else changed.
  authAPI.updateProfile.mockImplementation(() => Promise.resolve({ data: { message: "ok", ...response.data } }));
  const login = vi.fn();
  render(
    <MemoryRouter initialEntries={[`/profile/edit?tab=${tab}`]}>
      <AuthContext.Provider value={{ user: authUser, login, setToken: vi.fn() }}>
        <EditProfile />
      </AuthContext.Provider>
    </MemoryRouter>
  );
  await waitFor(() => expect(authAPI.getProfile).toHaveBeenCalled());
  // Let the form take the loaded profile.
  await act(async () => {});
  return { login };
};

const submit = () => fireEvent.submit(document.getElementById("edit-profile-form"));
const saved = async () => {
  submit();
  await waitFor(() => expect(authAPI.updateProfile).toHaveBeenCalled());
  return authAPI.updateProfile.mock.calls.at(-1)[0];
};
// The section rail button reads "<Tab label>, <status>"; the "still to do" links read just the label.
const openTab = (name) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}, `) }));

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  mockSave();
  confirmFn.mockImplementation(() => Promise.resolve(true));
  await act(() => i18n.changeLanguage("en"));
  window.requestAnimationFrame = (cb) => { cb(0); return 0; };
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe("NSRP tab", () => {
  it("shows the Rev 3 civil status list and keeps a legacy value selectable", async () => {
    await renderPage("nsrp", profileResponse({ profile: { civilStatus: "Divorced" } }));
    const select = document.getElementById("civilStatus");
    expect(select.value).toBe("Divorced");
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "Select", "Single", "Married", "Widowed", "Separated", i18n.t("profile.civilStatus.other"), "Divorced",
    ]);
  });

  it("disability Others opens a required specify box and the save sends disabilityOther", async () => {
    await renderPage("nsrp");
    expect(document.getElementById("disabilityOther")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Others, specify" }));
    expect(document.getElementById("disabilityOther")).toBeTruthy();

    submit();
    await waitFor(() => expect(document.getElementById("disabilityOther-error")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();

    fireEvent.change(document.getElementById("disabilityOther"), { target: { value: "Hearing aid user" } });
    const data = await saved();
    expect(JSON.parse(data.get("disability"))).toEqual(["Others"]);
    expect(data.get("disabilityOther")).toBe("Hearing aid user");
    expect(data.getAll("disabilityOther")).toHaveLength(1);
  });

  it("unticking Others clears the text", async () => {
    await renderPage("nsrp", profileResponse({ profile: { disability: ["Others"], disabilityOther: "Hearing aid user" } }));
    expect(document.getElementById("disabilityOther").value).toBe("Hearing aid user");
    fireEvent.click(screen.getByRole("checkbox", { name: "Others, specify" }));
    expect(document.getElementById("disabilityOther")).toBeNull();
    const data = await saved();
    expect(data.get("disabilityOther")).toBe("");
  });

  it("sends the actively looking answers", async () => {
    await renderPage("nsrp");
    fireEvent.click(document.getElementById("activelyLookingForWork-yes"));
    fireEvent.change(document.getElementById("lookingDuration"), { target: { value: "3" } });
    fireEvent.change(document.getElementById("lookingDuration-unit"), { target: { value: "years" } });
    fireEvent.click(document.getElementById("willingToWorkImmediately-no"));
    fireEvent.change(document.getElementById("availableWhen"), { target: { value: "January" } });
    const data = await saved();
    expect(data.get("activelyLookingForWork")).toBe("true");
    expect(data.get("lookingDuration")).toBe("3 years");
    expect(data.get("willingToWorkImmediately")).toBe("false");
    expect(data.get("availableWhen")).toBe("January");
  });

  it("an unanswered yes/no question is sent blank, not false", async () => {
    await renderPage("nsrp");
    const data = await saved();
    expect(data.get("activelyLookingForWork")).toBe("");
    expect(data.get("willingToWorkImmediately")).toBe("");
    expect(data.get("currentlyInSchool")).toBe("");
  });

  it("permanent address follows the present address while 'same as present' is ticked", async () => {
    await renderPage("nsrp");
    const streets = () => screen.getAllByPlaceholderText("Street");
    fireEvent.change(streets()[0], { target: { value: "Rizal St" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /same as Present Address/i }));
    expect(streets()[1].value).toBe("Rizal St");
    fireEvent.change(streets()[0], { target: { value: "Mabini St" } });
    expect(streets()[1].value).toBe("Mabini St");
    // Unticking keeps the values and makes them editable on their own.
    fireEvent.click(screen.getByRole("checkbox", { name: /same as Present Address/i }));
    fireEvent.change(streets()[1], { target: { value: "Luna St" } });
    expect(streets()[0].value).toBe("Mabini St");
    expect(streets()[1].value).toBe("Luna St");
  });
});

describe("legacy profile", () => {
  it("saves an unrelated edit without a validation block", async () => {
    await renderPage("profile", profileResponse({
      user: { educationalAttainment: "Master's Degree" },
      profile: { civilStatus: "Divorced", disability: ["Others"] },
    }));
    fireEvent.change(screen.getByLabelText("About You"), { target: { value: "Updated about text" } });
    const data = await saved();
    expect(document.querySelector(".ds-field__error")).toBeNull();
    expect(data.get("about")).toBe("Updated about text");
    expect(data.get("educationalAttainment")).toBe("Master's Degree");
    expect(data.get("civilStatus")).toBe("Divorced");
    expect(JSON.parse(data.get("disability"))).toEqual(["Others"]);
  });

  it("still asks for the text once the person changes the disability answer", async () => {
    await renderPage("nsrp", profileResponse({ profile: { disability: ["Others"] } }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Hearing" }));
    submit();
    await waitFor(() => expect(document.getElementById("disabilityOther-error")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();
  });

  it("career tab shows the legacy education as an extra selected option after the Rev 3 levels", async () => {
    await renderPage("career", profileResponse({ user: { educationalAttainment: "Master's Degree" } }));
    const select = document.getElementById("educationalAttainment");
    expect(select.value).toBe("Master's Degree");
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "Select", "No formal education", "Elementary Level", "Elementary Graduate", "High School Level", "High School Graduate",
      "College Level", "Technical-vocational graduate", "College Graduate", "Post Graduate", "Master's Degree",
    ]);
  });
});

describe("career tab", () => {
  it("accepts no 21st century skills (an old profile) but rejects 4", async () => {
    await renderPage("career");
    const none = await saved();
    expect(JSON.parse(none.get("twentyFirstCenturySkills"))).toEqual([]);

    authAPI.updateProfile.mockClear();
    FIVE.slice(0, 4).forEach((name) => fireEvent.click(screen.getByRole("button", { name })));
    submit();
    await waitFor(() => expect(document.getElementById("twentyFirstCenturySkills-error")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();
  });

  it("accepts exactly 5 and sends them", async () => {
    await renderPage("career");
    FIVE.forEach((name) => fireEvent.click(screen.getByRole("button", { name })));
    expect(document.getElementById("twentyFirstCenturySkills-toggle").getAttribute("aria-expanded")).toBe("false");
    const data = await saved();
    expect(JSON.parse(data.get("twentyFirstCenturySkills"))).toEqual(FIVE);
  });

  it("opens the career tab when a 21st century skills error is on another tab", async () => {
    await renderPage("career");
    FIVE.slice(0, 4).forEach((name) => fireEvent.click(screen.getByRole("button", { name })));
    openTab("NSRP Details");
    expect(document.getElementById("twentyFirstCenturySkills")).toBeNull();
    submit();
    await waitFor(() => expect(document.getElementById("twentyFirstCenturySkills-error")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();
  });

  it("seeds job preference rows from legacy preferredOccupations; an untouched list is not rewritten", async () => {
    await renderPage("career", profileResponse({ profile: { preferredOccupations: ["Welder", "Cook"] } }));
    expect(document.getElementById("jobPreferences-0-occupation").value).toBe("Welder");
    expect(document.getElementById("jobPreferences-1-occupation").value).toBe("Cook");
    const data = await saved();
    expect(data.has("jobPreferences")).toBe(false);
    expect(JSON.parse(data.get("preferredOccupations"))).toEqual(["Welder", "Cook"]);
    expect(data.get("desiredJobTitle")).toBe("Welder");
  });

  it("an unrelated save keeps all 4 legacy occupations: no jobPreferences is sent", async () => {
    await renderPage("profile", profileResponse({ profile: { preferredOccupations: ["Welder", "Cook", "Driver", "Baker"] } }));
    fireEvent.change(screen.getByLabelText("About You"), { target: { value: "Only the about text changed" } });
    const data = await saved();
    expect(data.has("jobPreferences")).toBe(false);
    expect(JSON.parse(data.get("preferredOccupations"))).toEqual(["Welder", "Cook", "Driver", "Baker"]);
    expect(data.get("about")).toBe("Only the about text changed");
  });

  it("editing a seeded row sends the rows", async () => {
    await renderPage("career", profileResponse({ profile: { preferredOccupations: ["Welder", "Cook"] } }));
    fireEvent.change(document.getElementById("jobPreferences-1-occupation"), { target: { value: "Chef" } });
    const data = await saved();
    expect(JSON.parse(data.get("jobPreferences"))).toEqual([{ occupation: "Welder", industry: "" }, { occupation: "Chef", industry: "" }]);
    expect(JSON.parse(data.get("preferredOccupations"))).toEqual(["Welder", "Chef"]);
  });

  it("a profile with stored rows sends the full rows once one is edited, and none when untouched", async () => {
    const rows = [{ occupation: "Welder", industry: "Construction" }, { occupation: "Cook", industry: "" }, { occupation: "Driver", industry: "" }];
    await renderPage("career", profileResponse({ profile: { preferredOccupations: ["Welder", "Cook", "Driver"], jobPreferences: rows } }));
    const untouched = await saved();
    expect(untouched.has("jobPreferences")).toBe(false);
    authAPI.updateProfile.mockClear();
    fireEvent.change(document.getElementById("jobPreferences-2-occupation"), { target: { value: "Pilot" } });
    const data = await saved();
    expect(JSON.parse(data.get("jobPreferences"))).toEqual([rows[0], rows[1], { occupation: "Pilot", industry: "" }]);
  });

  it("does not send jobPreferences when the profile has none and none were typed", async () => {
    await renderPage("career");
    const data = await saved();
    expect(data.has("jobPreferences")).toBe(false);
  });

  it("clearing every row on purpose sends an empty list", async () => {
    await renderPage("career", profileResponse({ profile: { jobPreferences: [{ occupation: "Welder", industry: "" }], preferredOccupations: ["Welder"] } }));
    fireEvent.change(document.getElementById("jobPreferences-0-occupation"), { target: { value: "" } });
    const data = await saved();
    expect(data.get("jobPreferences")).toBe("[]");
    expect(JSON.parse(data.get("preferredOccupations"))).toEqual([]);
  });

  it("asks if currently in school, lets the person add awards and sends both", async () => {
    await renderPage("career");
    fireEvent.click(screen.getByRole("button", { name: "Yes", pressed: false }));
    fireEvent.change(screen.getByLabelText(/Awards \/ honors received/), { target: { value: "Cum laude" } });
    const data = await saved();
    expect(data.get("currentlyInSchool")).toBe("true");
    expect(data.get("awardsHonors")).toBe("Cum laude");
  });

  it("work history: mm/yyyy date fields (legacy yyyy-mm-dd shown as month), ten-year notice, newest first on save", async () => {
    await renderPage("career", profileResponse({
      profile: {
        workHistory: [
          { companyName: "Old Co", dateFrom: "2010-01-01", dateTo: "2011-02-01", status: "Permanent" },
          { companyName: "New Co", dateFrom: "2024-03-01", dateTo: "", status: "Contractual" },
        ],
      },
    }));
    expect(document.querySelectorAll('input[type="month"]').length).toBe(0);
    const months = [...document.querySelectorAll("input.date-field__input")].filter((el) => el.id.startsWith("workHistoryDate"));
    expect(months.map((el) => el.id)).toEqual(["workHistoryDateFrom-0", "workHistoryDateTo-0", "workHistoryDateFrom-1", "workHistoryDateTo-1"]);
    expect(months.map((el) => el.value)).toEqual(["01/2010", "02/2011", "03/2024", ""]);
    expect(screen.getAllByText(/ended more than 10 years ago/i)).toHaveLength(1);
    const data = await saved();
    expect(JSON.parse(data.get("workHistory")).map((row) => row.companyName)).toEqual(["New Co", "Old Co"]);
  });
});

describe("training tab", () => {
  it("a license number without an eligibility name shows an inline error on that row", async () => {
    await renderPage("training");
    fireEvent.click(screen.getByRole("button", { name: "+ Add eligibility" }));
    fireEvent.change(screen.getByLabelText("License number"), { target: { value: "123" } });
    submit();
    await waitFor(() => expect(document.getElementById("eligibilityName-0-error")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();
  });

  it("sends currentlyInTraining, per-row Completed and eligibility license details", async () => {
    await renderPage("training");
    fireEvent.click(screen.getByRole("button", { name: "Yes", pressed: false }));
    fireEvent.click(screen.getByRole("button", { name: "+ Add training" }));
    const completed = screen.getAllByRole("button", { name: "Yes", pressed: false });
    fireEvent.click(completed[0]);
    fireEvent.click(screen.getByRole("button", { name: "+ Add eligibility" }));
    fireEvent.change(document.getElementById("eligibilityName-0"), { target: { value: "Professional" } });
    fireEvent.change(screen.getByLabelText("License number"), { target: { value: "L-77" } });
    fireEvent.change(screen.getByLabelText("Expiry date"), { target: { value: "05/01/2030" } });
    const data = await saved();
    expect(data.get("currentlyInTraining")).toBe("true");
    expect(JSON.parse(data.get("vocationalTrainings"))[0].completed).toBe(true);
    expect(JSON.parse(data.get("eligibilities"))[0]).toMatchObject({ name: "Professional", licenseNumber: "L-77", expiryDate: "2030-05-01" });
  });

  it("sends the dialects and the language certification object", async () => {
    await renderPage("training");
    fireEvent.click(screen.getByRole("checkbox", { name: "Tagalog" }));
    const data = await saved();
    expect(JSON.parse(data.get("dialects"))).toEqual(["Tagalog"]);
    expect(JSON.parse(data.get("languageCertifications"))).toEqual({ tests: [], othersLabel: "", validityDate: "" });
  });
});

describe("documents tab consent", () => {
  const consentBox = () => screen.getByRole("checkbox", { name: /This is to certify/ });

  it("starts unticked even when the stored draft said true, and sends no consent until ticked", async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      formData: { nsrpConsent: true },
      skills: [], preferredIndustries: [], industryPreferenceLevel: "flexible", activeTab: "documents",
    }));
    await renderPage("documents");
    expect(consentBox().checked).toBe(false);
    const first = await saved();
    expect(first.has("nsrpConsent")).toBe(false);
  });

  it("sends nsrpConsent true only when ticked in this session, and unticks after the save", async () => {
    await renderPage("documents");
    fireEvent.click(consentBox());
    expect(consentBox().checked).toBe(true);
    const data = await saved();
    expect(data.get("nsrpConsent")).toBe("true");
    await waitFor(() => expect(consentBox().checked).toBe(false));
  });

  it("is never written to the saved draft", async () => {
    await renderPage("documents");
    fireEvent.click(consentBox());
    expect(localStorage.getItem(DRAFT_KEY) || "").not.toMatch(/nsrpConsent"\s*:\s*true/);
  });

  it("shows when consent was recorded", async () => {
    await renderPage("documents", profileResponse({ profile: { nsrpConsentAt: "2026-12-01T08:00:00.000Z", nsrpConsentVersion: "Rev 3" } }));
    expect(screen.getByText(/Consent recorded on/)).toBeTruthy();
    expect(consentBox().checked).toBe(false);
  });

  it("shows no consent line for a profile that never consented", async () => {
    await renderPage("documents");
    expect(screen.queryByText(/Consent recorded on/)).toBeNull();
  });
});

describe("loading", () => {
  it("maps every Rev 3 field from the profile and is not dirty after load", async () => {
    await renderPage("career", profileResponse({
      profile: {
        preferredOccupations: ["Welder"],
        jobPreferences: [{ _id: "x1", occupation: "Welder", industry: "Construction" }],
        currentlyInSchool: true,
        awardsHonors: "Dean's lister",
        twentyFirstCenturySkills: FIVE,
        technicalSkillsInformal: ["Others"],
        technicalSkillsOther: "Tiling",
        languageCertifications: { tests: ["Others"], othersLabel: "DELF", validityDate: "2027-03-04T00:00:00.000Z" },
        dialects: ["Tagalog"],
        activelyLookingForWork: false,
        willingToWorkImmediately: true,
      },
    }));
    expect(document.getElementById("jobPreferences-0-occupation").value).toBe("Welder");
    expect(screen.getByRole("button", { name: "Yes", pressed: true })).toBeTruthy();
    expect(screen.getByLabelText(/Awards \/ honors received/).value).toBe("Dean's lister");
    expect(screen.getByRole("button", { name: `Remove ${FIVE[0]}` })).toBeTruthy();
    expect(document.getElementById("technicalSkillsOther").value).toBe("Tiling");
    expect(document.querySelector(".ep-savestate").classList.contains("is-dirty")).toBe(false);
    const data = await saved();
    expect(data.get("activelyLookingForWork")).toBe("false");
    expect(data.get("willingToWorkImmediately")).toBe("true");
    expect(JSON.parse(data.get("languageCertifications"))).toEqual({ tests: ["Others"], othersLabel: "DELF", validityDate: "2027-03-04" });
    // Stored rows that were not touched are not sent again.
    expect(data.has("jobPreferences")).toBe(false);
  });

  it("a draft saved before Rev 3 (no new fields) still loads with safe defaults", async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      formData: { firstName: "Ana", workHistory: [], disability: ["Hearing"] },
      skills: [], preferredIndustries: [], industryPreferenceLevel: "flexible", activeTab: "nsrp",
    }));
    authAPI.getProfile.mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter initialEntries={["/profile/edit?tab=nsrp"]}>
        <AuthContext.Provider value={{ user: authUser, login: vi.fn(), setToken: vi.fn() }}>
          <EditProfile />
        </AuthContext.Provider>
      </MemoryRouter>
    );
    expect(document.getElementById("activelyLookingForWork-yes").checked).toBe(false);
    expect(document.getElementById("activelyLookingForWork-no").checked).toBe(false);
  });
});

describe("UI round 2: occupations only and the duration of the job search", () => {
  it("the career tab has no industry picker next to the occupations", async () => {
    await renderPage("career", profileResponse({ profile: { jobPreferences: [{ occupation: "Welder", industry: "Construction" }], preferredOccupations: ["Welder"] } }));
    expect(document.getElementById("jobPreferences-0-industry")).toBeNull();
    expect(document.querySelector("#jobPreferences select")).toBeNull();
    expect(screen.getByText("Pick 1 to 3, starting with your first choice")).toBeTruthy();
  });

  it("editing one occupation keeps the other rows' saved industry in the save", async () => {
    const rows = [{ occupation: "Welder", industry: "Construction" }, { occupation: "Cook", industry: "Food" }];
    await renderPage("career", profileResponse({ profile: { jobPreferences: rows, preferredOccupations: ["Welder", "Cook"] } }));
    fireEvent.change(document.getElementById("jobPreferences-1-occupation"), { target: { value: "Chef" } });
    const data = await saved();
    expect(JSON.parse(data.get("jobPreferences"))).toEqual([rows[0], { occupation: "Chef", industry: "Food" }]);
  });

  it("loads a saved '3 months' as number 3 with the Months unit, and an untouched save sends it back unchanged", async () => {
    await renderPage("nsrp", profileResponse({ profile: { activelyLookingForWork: true, lookingDuration: "3 months" } }));
    expect(document.getElementById("lookingDuration").value).toBe("3");
    expect(document.getElementById("lookingDuration-unit").value).toBe("months");
    const data = await saved();
    expect(data.get("lookingDuration")).toBe("3 months");
  });

  it("a legacy profile (Yes, free-text duration) saves an unrelated edit and keeps the old text; the hint shows it", async () => {
    await renderPage("nsrp", profileResponse({ profile: { activelyLookingForWork: true, lookingDuration: "a few weeks" } }));
    expect(document.getElementById("lookingDuration").value).toBe("");
    expect(screen.getByText(/Previously entered: a few weeks/)).toBeTruthy();
    fireEvent.click(document.getElementById("willingToWorkImmediately-yes"));
    const data = await saved();
    expect(data.get("lookingDuration")).toBe("a few weeks");
  });

  it("switching to Yes with no duration is blocked with an inline error and the number box is focusable", async () => {
    await renderPage("nsrp");
    fireEvent.click(document.getElementById("activelyLookingForWork-yes"));
    submit();
    await waitFor(() => expect(document.getElementById("lookingDuration-error")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();
    expect(document.getElementById("lookingDuration").getAttribute("aria-invalid")).toBe("true");
  });

  it("switching to No clears the duration that is sent", async () => {
    await renderPage("nsrp", profileResponse({ profile: { activelyLookingForWork: true, lookingDuration: "3 months" } }));
    fireEvent.click(document.getElementById("activelyLookingForWork-no"));
    expect(document.getElementById("lookingDuration")).toBeNull();
    const data = await saved();
    expect(data.get("activelyLookingForWork")).toBe("false");
    expect(data.get("lookingDuration")).toBe("");
  });
});

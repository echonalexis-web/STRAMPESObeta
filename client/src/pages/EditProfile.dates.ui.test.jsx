import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import EditProfile from "./EditProfile";
import { AuthContext } from "../context/AuthContext";
import { authAPI } from "../services/api";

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
const authUser = { _id: USER_ID, role: "jobseeker", name: "Ana Cruz", phone: "" };

const profileResponse = ({ user = {}, profile = {} } = {}) => ({
  data: {
    user: { _id: USER_ID, role: "jobseeker", name: "Ana Cruz", surname: "Cruz", firstName: "Ana", email: "ana@example.test", about: "Hello", ...user },
    profile: { civilStatus: "Single", citizenship: "Filipino", ...profile },
    profileCompleteness: null,
  },
});

const renderPage = async (tab, response = profileResponse(), user = authUser) => {
  authAPI.getProfile.mockResolvedValue(response);
  authAPI.updateProfile.mockImplementation(() => Promise.resolve({ data: { message: "ok", ...response.data } }));
  render(
    <MemoryRouter initialEntries={[`/profile/edit?tab=${tab}`]}>
      <AuthContext.Provider value={{ user, login: vi.fn(), setToken: vi.fn() }}>
        <EditProfile />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(authAPI.getProfile).toHaveBeenCalled());
  await act(async () => {});
};

const submit = () => fireEvent.submit(document.getElementById("edit-profile-form"));
const saved = async () => {
  submit();
  await waitFor(() => expect(authAPI.updateProfile).toHaveBeenCalled());
  return authAPI.updateProfile.mock.calls.at(-1)[0];
};
const box = (id) => document.getElementById(id);
const errorText = (id) => document.getElementById(`${id}-error`)?.textContent || "";

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  confirmFn.mockImplementation(() => Promise.resolve(true));
  await act(() => i18n.changeLanguage("en"));
  window.requestAnimationFrame = (cb) => { cb(0); return 0; };
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe("Edit profile work history dates", () => {
  it("typing FROM and TO sticks as yyyy-mm in the saved payload; TO before FROM blocks the save under TO", async () => {
    const user = userEvent.setup();
    await renderPage("career", profileResponse({ profile: { workHistory: [{ companyName: "Co", dateFrom: "", dateTo: "", status: "Permanent" }] } }));
    await user.type(box("workHistoryDateFrom-0"), "032020");
    await user.type(box("workHistoryDateTo-0"), "022020");
    await user.tab();
    expect(box("workHistoryDateFrom-0").value).toBe("03/2020");
    expect(errorText("workHistoryDateTo-0")).toBe("The end month can't be before the start month.");

    submit();
    await waitFor(() => expect(errorText("workHistoryDateTo-0")).toBeTruthy());
    expect(authAPI.updateProfile).not.toHaveBeenCalled();
    expect(box("workHistoryDateTo-0").getAttribute("aria-invalid")).toBe("true");

    // moving FROM earlier clears the TO error and the save goes through
    await user.clear(box("workHistoryDateFrom-0"));
    await user.type(box("workHistoryDateFrom-0"), "012020");
    expect(errorText("workHistoryDateTo-0")).toBe("");
    const data = await saved();
    expect(JSON.parse(data.get("workHistory"))[0]).toMatchObject({ dateFrom: "2020-01", dateTo: "2020-02" });
  });

  it("a stored entry with odd legacy dates does not block an unrelated save and is sent back unchanged", async () => {
    const legacy = { companyName: "Old Co", dateFrom: "2011-05-01", dateTo: "2011-01-01", status: "Permanent" };
    await renderPage("career", profileResponse({ profile: { workHistory: [legacy] } }));
    expect(box("workHistoryDateFrom-0").value).toBe("05/2011");
    fireEvent.change(document.getElementById("awardsHonors"), { target: { value: "Cum laude" } });
    const data = await saved();
    expect(data.get("awardsHonors")).toBe("Cum laude");
    expect(JSON.parse(data.get("workHistory"))[0]).toMatchObject({ dateFrom: "2011-05-01", dateTo: "2011-01-01" });
  });

  it("a plain school year loads as a hint, is saved unchanged, and becomes yyyy-mm when retyped", async () => {
    const user = userEvent.setup();
    await renderPage("career", profileResponse({ profile: { yearGraduated: "2019" } }));
    expect(box("yearGraduated").value).toBe("");
    expect(document.getElementById("yearGraduated-legacy").textContent).toContain("2019");
    expect((await saved()).get("yearGraduated")).toBe("2019");
    await user.type(box("yearGraduated"), "062019");
    expect((await saved()).get("yearGraduated")).toBe("2019-06");
  });
});

describe("Edit profile other dates", () => {
  it("date of birth stays locked when the account has one", async () => {
    await renderPage("profile", profileResponse({ user: { dateOfBirth: "2000-02-03" } }), { ...authUser, dateOfBirth: "2000-02-03" });
    const dob = box("dateOfBirth");
    expect(dob.value).toBe("02/03/2000");
    expect(dob.readOnly).toBe(true);
    expect(dob.getAttribute("aria-readonly")).toBe("true");
    expect(screen.getAllByRole("button", { name: "Open calendar" })[0].disabled).toBe(true);
  });

  it("training duration, eligibility expiry, license valid-until and passport expiry are DateFields", async () => {
    const user = userEvent.setup();
    await renderPage("training", profileResponse({
      profile: {
        vocationalTrainings: [{ course: "Welding", institution: "", institutionOther: "", durationFrom: "2022-05-10", durationTo: "", certificate: "", completed: null }],
        eligibilities: [{ name: "Professional", rating: "", examDate: "", licenseNumber: "", expiryDate: "" }],
        professionalLicenses: [{ name: "Nurse", validUntil: "" }],
      },
    }));
    expect(document.querySelectorAll('input[type="date"], input[type="month"]').length).toBe(0);
    expect(box("trainingDurationFrom-0").value).toBe("05/10/2022");
    await user.type(box("trainingDurationTo-0"), "05012022");
    await user.tab();
    expect(errorText("trainingDurationTo-0")).toBe("The end date can't be before the start date.");
    await user.clear(box("trainingDurationTo-0"));
    await user.type(box("trainingDurationTo-0"), "06302022");
    await user.type(box("eligibility-expiry-0"), "05012030");
    await user.type(box("license-valid-until-0"), "12312031");
    await user.type(box("eligibility-date-0"), "03152018");
    const data = await saved();
    expect(JSON.parse(data.get("vocationalTrainings"))[0]).toMatchObject({ durationFrom: "2022-05-10", durationTo: "2022-06-30" });
    expect(JSON.parse(data.get("eligibilities"))[0]).toMatchObject({ expiryDate: "2030-05-01", examDate: "2018-03-15" });
    expect(JSON.parse(data.get("professionalLicenses"))[0].validUntil).toBe("2031-12-31");
  });
});

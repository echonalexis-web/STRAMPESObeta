jest.mock("../services/systemOptionService", () => ({ getActiveValues: jest.fn() }));
jest.mock("../models/JobseekerProfile", () => ({ findOne: jest.fn() }));

const { getActiveValues } = require("../services/systemOptionService");
const JobseekerProfile = require("../models/JobseekerProfile");
const { guardPreferences, WORK_NATURE_VALUES } = require("../utils/preferenceGuard");

beforeEach(() => {
  jest.clearAllMocks();
  getActiveValues.mockResolvedValue(new Set(["Full-time", "Part-time", "Contract"]));
  JobseekerProfile.findOne.mockResolvedValue(null);
});

describe("guardPreferences", () => {
  test("work setup values match the profile model enum", () => {
    expect(WORK_NATURE_VALUES).toEqual(["Onsite", "Remote", "Hybrid"]);
  });

  test("accepts known values, trimmed and de-duplicated", async () => {
    const r = await guardPreferences(
      { preferredJobTypes: [" Full-time ", "Contract", "Full-time"], preferredWorkNature: JSON.stringify(["Remote", "Remote"]) },
      "u1",
      "jobseeker"
    );
    expect(r).toEqual({ ok: true, canonical: { preferredJobTypes: ["Full-time", "Contract"], preferredWorkNature: ["Remote"] } });
  });

  test("an empty value clears the list (skipping is fine)", async () => {
    const r = await guardPreferences({ preferredJobTypes: "", preferredWorkNature: [] }, "u1", "jobseeker");
    expect(r.canonical).toEqual({ preferredJobTypes: [], preferredWorkNature: [] });
  });

  test("an unknown value, wrong type or bad JSON is rejected with a field error", async () => {
    for (const body of [
      { preferredJobTypes: ["Astronaut"] },
      { preferredWorkNature: ["remote"] },
      { preferredWorkNature: [5] },
      { preferredJobTypes: "{bad" },
    ]) {
      const r = await guardPreferences(body, "u1", "jobseeker");
      expect(r.ok).toBe(false);
      expect(r.error.code).toBe("ENUM_INVALID");
    }
  });

  test("falls back to the built-in job type list when the catalog is empty", async () => {
    getActiveValues.mockResolvedValue(new Set());
    expect((await guardPreferences({ preferredJobTypes: ["Full-time"] }, "u1", "jobseeker")).ok).toBe(true);
  });

  test("a legacy value already stored is kept; a new unknown value is still rejected", async () => {
    JobseekerProfile.findOne.mockResolvedValue({ preferredJobTypes: ["Old Type"] });
    expect((await guardPreferences({ preferredJobTypes: ["Old Type", "Contract"] }, "u1", "jobseeker")).ok).toBe(true);
    expect((await guardPreferences({ preferredJobTypes: ["Old Type", "Nope"] }, "u1", "jobseeker")).ok).toBe(false);
  });

  test("employers and payloads without these fields are untouched", async () => {
    expect(await guardPreferences({ preferredJobTypes: ["Nope"] }, "u1", "employer")).toEqual({ ok: true, canonical: {} });
    expect(await guardPreferences({ name: "x" }, "u1", "jobseeker")).toEqual({ ok: true, canonical: {} });
  });
});

// (3) Matching compares skills by catalog id (custom entries by normalized key) and labels "Missing" from the catalog.
const { computeChecklistMatch } = require("../services/semanticService");

const job = (qualifications) => ({ title: "Cashier", qualifications });
const seeker = (profile = {}, user = {}) => ({ user, profile });

const required = (value, extra = {}) => ({ type: "skill", value, optional: false, ...extra });

describe("computeChecklistMatch by id", () => {
  test("an old spelling of a catalog skill matches the posting's skill by id", () => {
    const result = computeChecklistMatch(
      job([required("Teamwork", { skillId: "teamwork" })]),
      seeker({ skills: ["Team Work"], skillIds: ["teamwork"] })
    );
    expect(result.metMustHaves).toBe(1);
    expect(result.missingRequired).toEqual([]);
  });

  test("a seeker's NSRP pick (the form's own wording) counts as the same catalog skill", () => {
    const result = computeChecklistMatch(
      job([required("Teamwork", { skillId: "teamwork" }), required("Work Ethic", { skillId: "work-ethic" })]),
      seeker({ twentyFirstCenturySkills: ["Team Work", "Work Ethics"] })
    );
    expect(result.metMustHaves).toBe(2);
  });

  test("a custom entry matches by its normalized key, however it was typed", () => {
    const result = computeChecklistMatch(
      job([required("Fire Knife Dancing", { skillId: "custom:fire knife dancing", custom: true })]),
      seeker({ skills: ["fire-knife  dancing"] })
    );
    expect(result.metMustHaves).toBe(1);
  });

  test("a missing required skill is labelled with the catalog label, and carries its id", () => {
    const result = computeChecklistMatch(
      job([required("customer service"), required("Welding", { skillId: "welding" })]),
      seeker({ skills: ["Welding"], skillIds: ["welding"] })
    );
    expect(result.metMustHaves).toBe(1);
    expect(result.missingRequired).toEqual([{ type: "skill", value: "Customer Service", skillId: "customer-service" }]);
    expect(result.items.find((i) => i.skillId === "customer-service")).toMatchObject({ value: "Customer Service", met: false });
  });

  test("an unmigrated posting (no skillId) is still matched, through the label", () => {
    const result = computeChecklistMatch(
      job([required("Team Work")]),
      seeker({ skills: [], skillIds: ["teamwork"] })
    );
    expect(result.metMustHaves).toBe(1);
  });

  test("a document requirement matches a held credential by catalog id", () => {
    const result = computeChecklistMatch(
      job([{ type: "certification", value: "NBI Clearance", skillId: "nbi-clearance", group: "clearance", optional: false }]),
      seeker({ eligibilities: [{ name: "nbi clearance" }] })
    );
    expect(result.metMustHaves).toBe(1);
  });
});

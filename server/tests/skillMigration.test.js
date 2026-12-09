// (2) Migration: old label strings -> catalog ids, with a custom fallback, and idempotent.
const { stampQualification, stampQualifications, migrateProfileSkills } = require("../utils/skillRefs");
const { planJob, planProfile } = require("../scripts/migrateSkillRefs");

describe("job requirements", () => {
  const old = [
    { type: "skill", value: "customer service", optional: true, order: 0 },
    { type: "skill", value: "Team Work", optional: true, order: 1 },
    { type: "skill", value: "Fire Knife Dancing", optional: true, order: 2 },
    { type: "certification", value: "nbi clearance", optional: false, order: 3, group: "clearance" },
    { type: "certification", value: "TESDA National Certificate (NC II)", optional: false, order: 4 },
    { type: "license", value: "Welder's Permit", optional: false, order: 5 },
    { type: "education", value: "College graduate", optional: false, order: 6 },
  ];

  test("maps each old label to its catalog id and label; unmatched text becomes a custom entry", () => {
    const out = stampQualifications(old);
    expect(out.map((q) => [q.value, q.skillId, q.custom])).toEqual([
      ["Customer Service", "customer-service", undefined],
      ["Teamwork", "teamwork", undefined],
      ["Fire Knife Dancing", "custom:fire knife dancing", true],
      ["NBI Clearance", "nbi-clearance", undefined],
      ["TESDA National Certificate (NC II)", "tesda-national-certificate-nc-ii", undefined],
      ["Welder's Permit", "custom:welders permit", true],
      ["College graduate", undefined, undefined], // education is not a catalog item: untouched
    ]);
    expect(out[0]).toMatchObject({ type: "skill", optional: true, order: 0 }); // nothing else changes
    expect(out[3].group).toBe("clearance");
  });

  test("is idempotent, and a saved custom id stays custom when the label is unchanged", () => {
    const once = stampQualifications(old);
    expect(stampQualifications(once)).toEqual(once);
    expect(stampQualification({ type: "skill", value: "Fire Knife Dancing", skillId: "custom:fire knife dancing", custom: true }))
      .toEqual({ type: "skill", value: "Fire Knife Dancing", skillId: "custom:fire knife dancing", custom: true });
  });

  test("a posting is only written when something changes (migration script plan)", () => {
    const plan = planJob({ qualifications: old });
    expect(plan.qualifications).toHaveLength(old.length);
    expect(planJob({ qualifications: plan.qualifications })).toBeNull();
  });
});

describe("jobseeker profiles", () => {
  test("skills become catalog labels plus aligned ids; unmatched ones are custom entries; duplicates collapse", () => {
    expect(migrateProfileSkills({ skills: ["team work", "Teamwork", "Fire Knife Dancing", "customer service"] })).toEqual({
      skills: ["Teamwork", "Fire Knife Dancing", "Customer Service"],
      skillIds: ["teamwork", "custom:fire knife dancing", "customer-service"],
    });
  });

  test("is idempotent", () => {
    const once = migrateProfileSkills({ skills: ["team work", "Fire Knife Dancing"] });
    expect(migrateProfileSkills(once)).toEqual(once);
    expect(planProfile({ skills: once.skills, skillIds: once.skillIds, otherLanguages: [] })).toBeNull();
  });

  test("the plan writes skills and skillIds together, and only for profiles that hold skills", () => {
    expect(planProfile({ skills: ["team work"] })).toEqual({ skills: ["Teamwork"], skillIds: ["teamwork"] });
    expect(planProfile({ skills: [] })).toBeNull();
  });
});

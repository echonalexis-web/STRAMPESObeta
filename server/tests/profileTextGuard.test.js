jest.mock("../models/User", () => ({ findById: jest.fn() }));

const User = require("../models/User");
const { guardProfileText, PROFILE_TEXT_LIMITS } = require("../utils/profileTextGuard");

const stored = (doc) => User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(doc) });

beforeEach(() => {
  jest.clearAllMocks();
  stored(null);
});

describe("guardProfileText", () => {
  test("the limit is 500 for both fields", () => {
    expect(PROFILE_TEXT_LIMITS).toEqual({ about: 500, companyDescription: 500 });
  });

  test("trims, and accepts exactly 500 characters", async () => {
    const r = await guardProfileText({ about: `  ${"a".repeat(500)}  `, companyDescription: "  Acme  " }, "u1");
    expect(r.ok).toBe(true);
    expect(r.canonical.about).toHaveLength(500);
    expect(r.canonical.companyDescription).toBe("Acme");
  });

  test("rejects 501 characters with a field error", async () => {
    const r = await guardProfileText({ companyDescription: "b".repeat(501) }, "u1");
    expect(r).toEqual({
      ok: false,
      error: { code: "TEXT_TOO_LONG", message: "Use 500 characters or fewer.", field: "companyDescription", params: { max: 500 } },
    });
  });

  test("trailing spaces do not count toward the limit", async () => {
    expect((await guardProfileText({ about: `${"a".repeat(500)}      ` }, "u1")).ok).toBe(true);
  });

  test("an unchanged over-limit value saved earlier is kept; a changed one is rejected", async () => {
    const legacy = "z".repeat(600);
    stored({ about: legacy });
    expect((await guardProfileText({ about: legacy }, "u1")).ok).toBe(true);
    expect((await guardProfileText({ about: `${legacy}!` }, "u1")).ok).toBe(false);
  });

  test("fields that are absent, or not strings, are left alone", async () => {
    expect(await guardProfileText({ name: "x", about: 5 }, "u1")).toEqual({ ok: true, canonical: {} });
    expect(await guardProfileText(undefined, "u1")).toEqual({ ok: true, canonical: {} });
  });
});

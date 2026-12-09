// Government ID verification service (services/idVerification): format rules per
// ID type, fuzzy name match, duplicate detection and the status rules.

process.env.GOVERNMENT_ID_HASH_SECRET = "test-secret";

const { verify, mergeOcrFlags, FLAGS, checks } = require("../services/idVerification");
const { hashIdNumber, maskIdNumber, normalizeIdNumber } = require("../services/idVerification/numberHash");

describe("number format per ID type (soft check)", () => {
  test.each([
    ["Driver's License", "A01-23-456789"],
    ["Passport", "P1234567A"],
    ["Philippine National ID", "1234-5678-9012-3456"],
    ["SSS ID", "12-3456789-0"],
    ["UMID", "1234-5678901-2"],
    ["PhilHealth ID", "12-345678901-2"],
  ])("%s accepts %s", (type, number) => {
    expect(checks.checkNumberFormat(type, number)).toEqual([]);
  });

  test.each([
    ["Driver's License", "12345"],
    ["Passport", "1234567"],
    ["SSS ID", "123456789"],
  ])("%s flags %s instead of blocking it", (type, number) => {
    expect(checks.checkNumberFormat(type, number)).toEqual([FLAGS.NUMBER_FORMAT_MISMATCH]);
  });

  test("types with no rule and missing numbers are flagged for the officer", () => {
    expect(checks.checkNumberFormat("Voter's ID", "anything")).toEqual([FLAGS.TYPE_NOT_AUTO_CHECKED]);
    expect(checks.checkNumberFormat("Other valid government-issued ID", "X1")).toEqual([FLAGS.TYPE_NOT_AUTO_CHECKED]);
    expect(checks.checkNumberFormat("Passport", "  ")).toEqual([FLAGS.NUMBER_MISSING]);
  });
});

describe("fuzzy name match", () => {
  test("ignores order, case and accents", () => {
    expect(checks.namesMatch("DELA CRUZ, JUAN PEÑA", "Juan Pena Dela Cruz")).toBe(true);
    expect(checks.namesMatch("JUAN DELA CRUZ", "Juan Santos Dela Cruz")).toBe(true);
  });

  test("a different person does not match, and an empty side is unknown", () => {
    expect(checks.namesMatch("MARIA CLARA SANTOS", "Juan Dela Cruz")).toBe(false);
    expect(checks.namesMatch("", "Juan Dela Cruz")).toBeNull();
  });

  test("OCR flags name and number mismatches, and only reads finished runs", () => {
    const ocr = { status: "done", confidence: 0.9, extracted: { fullName: "MARIA SANTOS", idNumber: "P7654321B" } };
    const flags = checks.checkOcr(ocr, { profileName: "Juan Dela Cruz", idNumber: "P1234567A", idType: "Passport" });
    expect(flags).toEqual(expect.arrayContaining([FLAGS.OCR_NAME_MISMATCH, FLAGS.OCR_NUMBER_MISMATCH]));
    expect(checks.checkOcr({ status: "processing" }, {})).toEqual([]);
    expect(checks.checkOcr({ status: "failed" }, {})).toEqual([FLAGS.OCR_UNREADABLE]);
  });
});

describe("duplicate detection", () => {
  test("the same number hashes the same however it is typed, and the mask shows the last 4", () => {
    expect(normalizeIdNumber("a01-23 456789")).toBe("A0123456789");
    expect(hashIdNumber("A01-23-456789")).toBe(hashIdNumber("a0123456789"));
    expect(hashIdNumber("A01-23-456789")).not.toBe(hashIdNumber("A01-23-456780"));
    expect(maskIdNumber("A01-23-456789")).toBe("•••• 6789");
  });

  test("flags a number or an image already used by another account", async () => {
    const findOther = jest.fn(async (query) => Boolean(query.governmentIdNumberHash));
    const flags = await checks.checkDuplicates({ userId: "u1", numberHash: "h", fileHashes: ["f1"], findOther });
    expect(flags).toEqual([FLAGS.DUPLICATE_ID_NUMBER]);
    expect(findOther).toHaveBeenCalledWith({ _id: { $ne: "u1" }, governmentIdNumberHash: "h" });
  });

  test("the same image for front and back is flagged", async () => {
    const flags = await checks.checkDuplicates({ userId: "u1", fileHashes: ["same", "same"], findOther: async () => false });
    expect(flags).toEqual([FLAGS.SAME_FRONT_AND_BACK]);
  });
});

describe("status rules", () => {
  const user = { _id: "u1" };

  test("a clean submission still waits for a PESO officer (never auto-verified)", async () => {
    const out = await verify({ user, idType: "Passport", idNumber: "P1234567A", files: [], findOther: async () => false });
    expect(out).toEqual({ score: 100, flags: [], status: "pending_review" });
  });

  test("flags lower the score but keep the status pending_review", async () => {
    const out = await verify({ user, idType: "Voter's ID", idNumber: "123", files: [], expiryDate: "2001-01-01", findOther: async () => true, numberHash: "h" });
    expect(out.status).toBe("pending_review");
    expect(out.flags).toEqual(expect.arrayContaining([FLAGS.TYPE_NOT_AUTO_CHECKED, FLAGS.ID_EXPIRED, FLAGS.DUPLICATE_ID_NUMBER]));
    expect(out.score).toBeLessThan(100);
  });

  test("an unreadable file is flagged, not rejected", async () => {
    const out = await verify({ user, idType: "Passport", idNumber: "P1234567A", files: [{ buffer: Buffer.from("not an image"), mimetype: "image/png" }] });
    expect(out.flags).toContain(FLAGS.FILE_UNREADABLE);
    expect(out.status).toBe("pending_review");
  });

  test("a finished OCR run replaces earlier OCR flags and keeps the others", () => {
    const merged = mergeOcrFlags(
      [FLAGS.OCR_UNREADABLE, FLAGS.DUPLICATE_UPLOAD],
      { status: "done", confidence: 0.9, extracted: { fullName: "Juan Dela Cruz", idNumber: "P1234567A", expiryDate: "2001-01-01" } },
      { profileName: "Juan Dela Cruz", idNumber: "P1234567A", idType: "Passport" }
    );
    expect(merged.flags).toEqual([FLAGS.DUPLICATE_UPLOAD, FLAGS.ID_EXPIRED]);
    expect(merged.status).toBe("pending_review");
  });
});

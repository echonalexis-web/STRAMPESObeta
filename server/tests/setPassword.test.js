// Phase 1 — "add a password" for Google-only accounts (see
// markdowns/NOTIF_EMAIL_ID_OCR_AND_ACCOUNT_RECOVERY_PLAN.md §4.2).
//
// Mounts authController.setPassword directly behind a stub auth middleware
// (not the full authRoutes router, which also pulls in multer/nsrp/etc. —
// see tests/matchWeights.test.js for why that pattern is reserved for
// routes that actually need it). Follows the same mocked-models style as
// the rest of this suite.

jest.mock("../models/User", () => ({ findById: jest.fn() }));
jest.mock("../services/mailService", () => ({
  sendPasswordAddedEmail: jest.fn().mockResolvedValue({ delivered: false, channel: "console" }),
}));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn().mockResolvedValue(undefined) }));

const mockVerifyIdToken = jest.fn();
jest.mock("google-auth-library", () => ({
  OAuth2Client: jest.fn().mockImplementation(() => ({
    verifyIdToken: mockVerifyIdToken,
  })),
}));

const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const User = require("../models/User");
const { sendPasswordAddedEmail } = require("../services/mailService");
const { logAuditEvent } = require("../services/auditService");
const authController = require("../controllers/authController");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";

const USER_ID = "507f1f77bcf86cd799439011";
const GOOGLE_SUB = "google-sub-123";

const buildApp = () => {
  const app = express();
  app.use(express.json());
  // Stand-in for middleware/auth.js's verifyToken — this suite is about
  // setPassword's own logic, not JWT verification.
  app.use((req, _res, next) => {
    req.user = { id: USER_ID, role: "jobseeker" };
    next();
  });
  app.post("/set-password", authController.setPassword);
  app.post("/set-password/verify", authController.verifyAddPassword);
  return app;
};

const buildUserDoc = (overrides = {}) => ({
  _id: USER_ID,
  email: "jobseeker@example.com",
  name: "Juan Dela Cruz",
  role: "jobseeker",
  password: null,
  googleId: GOOGLE_SUB,
  tokenVersion: 0,
  save: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe("POST /auth/set-password", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = buildApp();
  });

  test("503s when Google sign-in isn't configured", async () => {
    const previous = process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_ID;

    const res = await request(app).post("/set-password").send({ credential: "x", newPassword: "longenough1" });

    expect(res.status).toBe(503);
    process.env.GOOGLE_CLIENT_ID = previous;
  });

  test("400s when the credential is missing", async () => {
    const res = await request(app).post("/set-password").send({ newPassword: "longenough1" });
    expect(res.status).toBe(400);
    expect(User.findById).not.toHaveBeenCalled();
  });

  test("400s when the new password is too short", async () => {
    const res = await request(app).post("/set-password").send({ credential: "x", newPassword: "short" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/at least 8 characters/i);
  });

  test("400s when the account already has a password", async () => {
    User.findById.mockResolvedValue(buildUserDoc({ password: "$2a$10$existinghash" }));

    const res = await request(app)
      .post("/set-password")
      .send({ credential: "x", newPassword: "longenough1" });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/already has a password/i);
    expect(mockVerifyIdToken).not.toHaveBeenCalled();
  });

  test("400s when the account has no linked Google id", async () => {
    User.findById.mockResolvedValue(buildUserDoc({ googleId: null }));

    const res = await request(app)
      .post("/set-password")
      .send({ credential: "x", newPassword: "longenough1" });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/isn't linked to Google/i);
  });

  test("401s when the Google credential fails verification", async () => {
    User.findById.mockResolvedValue(buildUserDoc());
    mockVerifyIdToken.mockRejectedValue(new Error("bad token"));

    const res = await request(app)
      .post("/set-password")
      .send({ credential: "bad-credential", newPassword: "longenough1" });

    expect(res.status).toBe(401);
  });

  // The core guard this endpoint exists to enforce: a valid Google credential
  // for the WRONG account must not be accepted just because the caller is
  // authenticated as this user.
  test("401s when the credential's Google account doesn't match the one linked to this user", async () => {
    User.findById.mockResolvedValue(buildUserDoc({ googleId: GOOGLE_SUB }));
    mockVerifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: "someone-elses-sub" }) });

    const res = await request(app)
      .post("/set-password")
      .send({ credential: "token-for-a-different-account", newPassword: "longenough1" });

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/doesn't match/i);
  });

  test("sets a hashed password, bumps tokenVersion, emails, audits, and returns a fresh token", async () => {
    const userDoc = buildUserDoc();
    User.findById.mockResolvedValue(userDoc);
    mockVerifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: GOOGLE_SUB }) });

    const res = await request(app)
      .post("/set-password")
      .send({ credential: "valid-fresh-credential", newPassword: "longenough1" });

    expect(res.status).toBe(200);
    expect(res.body.hasPassword).toBe(true);
    expect(typeof res.body.token).toBe("string");

    // A real bcrypt hash was stored, not the plaintext.
    expect(userDoc.password).not.toBe("longenough1");
    expect(await bcrypt.compare("longenough1", userDoc.password)).toBe(true);

    // Every other live session is forced to re-authenticate.
    expect(userDoc.tokenVersion).toBe(1);
    expect(userDoc.save).toHaveBeenCalledTimes(1);

    // The returned token is signed with the bumped tokenVersion, so this
    // session itself stays logged in.
    const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET);
    expect(decoded.tokenVersion).toBe(1);
    expect(decoded.id).toBe(USER_ID);

    expect(sendPasswordAddedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: userDoc.email })
    );
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "user.password.added", severity: "warning" })
    );
  });

  test("a mail-send failure does not fail the request", async () => {
    const userDoc = buildUserDoc();
    User.findById.mockResolvedValue(userDoc);
    mockVerifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: GOOGLE_SUB }) });
    sendPasswordAddedEmail.mockRejectedValue(new Error("smtp down"));

    const res = await request(app)
      .post("/set-password")
      .send({ credential: "valid-fresh-credential", newPassword: "longenough1" });

    expect(res.status).toBe(200);
  });
});

// The Settings dialog: step 1 trades a fresh Google credential for a
// 5-minute verificationToken; step 2 must present it.
describe("add-password dialog: POST /set-password/verify then /set-password with verificationToken", () => {
  let app;
  beforeEach(() => {
    jest.clearAllMocks();
    app = buildApp();
  });

  const verifiedToken = async () => {
    User.findById.mockResolvedValue(buildUserDoc());
    mockVerifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: GOOGLE_SUB }) });
    const res = await request(app).post("/set-password/verify").send({ credential: "fresh" });
    expect(res.status).toBe(200);
    return res.body;
  };

  test("verify issues a short-lived, single-purpose token bound to the user", async () => {
    const body = await verifiedToken();
    expect(body.expiresIn).toBe(300);
    const decoded = jwt.verify(body.verificationToken, process.env.JWT_SECRET);
    expect(decoded.purpose).toBe("add_password");
    expect(decoded.sub).toBe(USER_ID);
    expect(decoded.id).toBeUndefined(); // never usable as a session token
    expect(decoded.exp - decoded.iat).toBe(300);
  });

  test("verify rejects a Google account that is not the linked one, with a distinct code", async () => {
    User.findById.mockResolvedValue(buildUserDoc());
    mockVerifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: "someone-else" }) });
    const res = await request(app).post("/set-password/verify").send({ credential: "other" });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("GOOGLE_ACCOUNT_MISMATCH");
    expect(res.body.verificationToken).toBeUndefined();
  });

  test("set-password rejects without any verification proof and changes nothing", async () => {
    const res = await request(app).post("/set-password").send({ newPassword: "Longenough1!" });
    expect(res.status).toBe(400);
    expect(User.findById).not.toHaveBeenCalled();
  });

  test("set-password rejects an expired, forged, wrong-purpose or other-user token", async () => {
    const user = buildUserDoc();
    User.findById.mockResolvedValue(user);
    const sign = (claims, opts = { expiresIn: 300 }, secret = process.env.JWT_SECRET) => jwt.sign(claims, secret, opts);
    const bad = [
      sign({ purpose: "add_password", sub: USER_ID, tv: 0 }, { expiresIn: -10 }),
      sign({ purpose: "add_password", sub: USER_ID, tv: 0 }, { expiresIn: 300 }, "another-secret"),
      sign({ purpose: "google_signup", sub: USER_ID, tv: 0 }),
      sign({ purpose: "add_password", sub: "507f1f77bcf86cd799439099", tv: 0 }),
      sign({ purpose: "add_password", sub: USER_ID, tv: 7 }),
    ];
    for (const verificationToken of bad) {
      const res = await request(app).post("/set-password").send({ verificationToken, newPassword: "Longenough1!" });
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("ADD_PASSWORD_VERIFICATION_EXPIRED");
    }
    expect(user.save).not.toHaveBeenCalled();
  });

  test("set-password succeeds with a valid token: hashed, tokenVersion bumped, audited, emailed", async () => {
    const { verificationToken } = await verifiedToken();
    const user = buildUserDoc();
    User.findById.mockResolvedValue(user);
    const res = await request(app).post("/set-password").send({ verificationToken, newPassword: "Longenough1!" });
    expect(res.status).toBe(200);
    expect(res.body.hasPassword).toBe(true);
    expect(await bcrypt.compare("Longenough1!", user.password)).toBe(true);
    expect(user.tokenVersion).toBe(1);
    expect(logAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: "user.password.added" }));
    expect(sendPasswordAddedEmail).toHaveBeenCalled();
  });
});

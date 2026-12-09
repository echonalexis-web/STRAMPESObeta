// "N attempts left" warning before the lock: starts after the 3rd wrong password, and is identical for an unknown
// username so it never shows which accounts exist. Mocked models, no database.

jest.mock("../models/User", () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn() }));
jest.mock("../models/ReservedUsername", () => ({ findOne: jest.fn() }));
jest.mock("../models/JobseekerProfile", () => ({ create: jest.fn() }));
jest.mock("../models/EmployerProfile", () => ({ create: jest.fn() }));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn().mockResolvedValue(undefined) }));
jest.mock("../services/notificationService", () => ({ notifyManyUsers: jest.fn().mockResolvedValue([]) }));
jest.mock("../services/accountAlertService", () => ({
  notifyAccountLocked: jest.fn().mockResolvedValue(undefined),
  notifyFailedAttempts: jest.fn().mockResolvedValue(undefined),
  notifyPasswordChanged: jest.fn().mockResolvedValue(undefined),
  checkNewDevice: jest.fn().mockResolvedValue(false),
}));
jest.mock("../utils/logger", () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

const express = require("express");
const request = require("supertest");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const lock = require("../services/loginLockService");
const authController = require("../controllers/authController");

const app = () => {
  const a = express();
  a.use(express.json());
  a.post("/login", authController.login);
  return a;
};

let hash;
beforeAll(async () => {
  hash = await bcrypt.hash("Sup3rSecret!", 4);
});

const makeUser = () => ({ _id: "507f1f77bcf86cd799439011", name: "J", role: "jobseeker", username: "juan_dc", email: "a@b.co", password: hash, tokenVersion: 0, save: jest.fn() });

const wrongPassword = (user, identifier) => {
  User.findOne.mockReturnValue({ collation: jest.fn().mockResolvedValue(user) });
  return request(app()).post("/login").send({ identifier, password: "wrong" });
};

beforeEach(() => {
  jest.clearAllMocks();
  User.updateOne.mockResolvedValue({});
});

describe("attemptsRemaining", () => {
  test("warns only when 2 or 1 attempts are left", () => {
    expect([1, 2, 3, 4, 5].map(lock.attemptsRemaining)).toEqual([undefined, undefined, 2, 1, undefined]);
    expect(lock.attemptsRemaining(undefined)).toBeUndefined();
  });
});

describe("a real account", () => {
  test("the 3rd and 4th wrong passwords say 2 then 1 attempt left; earlier ones say nothing extra", async () => {
    const bodies = [];
    for (const failures of [1, 2, 3, 4]) {
      User.findOneAndUpdate.mockResolvedValueOnce({ loginLock: { failures, level: 0 } });
      bodies.push((await wrongPassword(makeUser(), "juan_dc")).body);
    }
    expect(bodies).toEqual([
      { message: "Invalid username/email or password" },
      { message: "Invalid username/email or password" },
      { message: "Invalid username/email or password", attemptsRemaining: 2 },
      { message: "Invalid username/email or password", attemptsRemaining: 1 },
    ]);
  });
});

describe("an unknown username answers the same way", () => {
  test("same warning on the 3rd and 4th try, then the same 429 lock on the 5th", async () => {
    const id = `nobody_${Date.now()}`;
    const seen = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await wrongPassword(null, id);
      seen.push([res.status, res.body.attemptsRemaining, res.body.code]);
    }
    expect(seen).toEqual([
      [400, undefined, undefined],
      [400, undefined, undefined],
      [400, 2, undefined],
      [400, 1, undefined],
      [429, undefined, "ACCOUNT_LOCKED"],
    ]);
    // while locked it stays locked, like a real account
    expect((await wrongPassword(null, id)).status).toBe(429);
  });
});

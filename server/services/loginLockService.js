// Per-account login lockout. Database-backed and atomic, so it works across
// restarts and instances and parallel guesses cannot skip the count. Applies
// to every role (jobseeker, employer, admin, superadmin) and does not depend
// on any feature flag. Trade-off, accepted by the owner: anyone who knows a
// staff identifier can lock that account for the lock time.
//
//   5 consecutive failures -> lock 15 min; each further lock level doubles
//   (15, 30, 60) and is capped at 60. A success clears everything.
//
// While locked, authController.login answers 429 with the minutes left and
// never checks the password.

const crypto = require("crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { logAuditEvent } = require("./auditService");
const { notifyAccountLocked } = require("./accountAlertService");
const logger = require("../utils/logger");

const isLockable = (user) => Boolean(user);

const LOCK_THRESHOLD = 5;
const BASE_LOCK_MINUTES = 15;
const MAX_LOCK_MINUTES = 60;

// The warning starts when this many attempts (or fewer) are left: after the 3rd wrong password.
const WARN_WHEN_REMAINING = 2;

const lockMinutes = (level) => Math.min(BASE_LOCK_MINUTES * 2 ** Math.max(level - 1, 0), MAX_LOCK_MINUTES);

const isLocked = (user, now = Date.now()) => {
  const until = user?.loginLock?.lockedUntil;
  return Boolean(until) && new Date(until).getTime() > now;
};

// Whole minutes left on an active lock (rounded up, at least 1).
const remainingMinutes = (user, now = Date.now()) => {
  const until = new Date(user?.loginLock?.lockedUntil || 0).getTime();
  return Math.max(1, Math.ceil((until - now) / 60000));
};

// Counts one failed password for `user`. Locks the account when this failure
// is the 5th. Never throws: a bookkeeping failure must not change what the
// caller answers.
const recordFailure = async (user, { req = null, now = new Date() } = {}) => {
  try {
    const doc = await User.findOneAndUpdate(
      { _id: user._id },
      { $inc: { "loginLock.failures": 1 }, $set: { "loginLock.lastFailureAt": now } },
      { new: true, projection: { loginLock: 1 } }
    );
    const failures = doc?.loginLock?.failures || 0;
    // Count only: never the password, never what was typed.
    await logAuditEvent({
      req,
      actorId: null,
      actorRole: "anonymous",
      action: "auth.login.failed",
      targetUserId: user._id,
      targetType: "user",
      targetId: String(user._id),
      severity: "info",
      metadata: { failures },
    }).catch(() => {});
    if (failures < LOCK_THRESHOLD) return { locked: false, failures };

    const level = (doc.loginLock.level || 0) + 1;
    const lockedUntil = new Date(now.getTime() + lockMinutes(level) * 60 * 1000);
    // The filter makes the lock a single winner: only the request that still
    // sees failures >= threshold and no active lock applies it, and it resets
    // the counter in the same write.
    const claimed = await User.findOneAndUpdate(
      {
        _id: user._id,
        "loginLock.failures": { $gte: LOCK_THRESHOLD },
        $or: [{ "loginLock.lockedUntil": { $exists: false } }, { "loginLock.lockedUntil": { $lte: now } }],
      },
      { $set: { "loginLock.failures": 0, "loginLock.lockedUntil": lockedUntil, "loginLock.level": level } },
      { new: true, projection: { _id: 1 } }
    );
    if (claimed) {
      await logAuditEvent({
        req,
        actorId: null,
        actorRole: "anonymous",
        action: "auth.account.locked",
        targetUserId: user._id,
        targetType: "user",
        targetId: String(user._id),
        severity: "warning",
        metadata: { level, minutes: lockMinutes(level) },
      }).catch(() => {});
      await notifyAccountLocked(user._id, req);
    }
    return { locked: Boolean(claimed), level, minutes: claimed ? lockMinutes(level) : 0 };
  } catch (error) {
    logger.error("Login lock bookkeeping failed", { userId: String(user._id), error: error.message });
    return { locked: false };
  }
};

// Same database write shape as recordFailure but against an id that matches
// nothing, so "unknown username" and "known username" cost the same.
const recordFailureDummy = async () => {
  try {
    await User.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId() },
      { $inc: { "loginLock.failures": 1 }, $set: { "loginLock.lastFailureAt": new Date() } },
      { new: true, projection: { loginLock: 1 } }
    );
  } catch {
    // Equalizing only; nothing to report.
  }
};

// Attempts left before the lock, or undefined while it is too early to warn (or when the count is unknown).
// The same rule answers for real and unknown identifiers, so the warning never says which accounts exist.
const attemptsRemaining = (failures) => {
  if (!Number.isFinite(failures)) return undefined;
  const left = LOCK_THRESHOLD - failures;
  return left > 0 && left <= WARN_WHEN_REMAINING ? left : undefined;
};

// Unknown identifiers (and accounts that answer like a wrong password) get the same count-and-lock behaviour in
// memory, keyed by a hash of what was typed, so "2 attempts left" and the lock look identical whether or not
// the account exists. Per instance and short-lived: it only has to look the same, the IP limiter still applies.
const GHOST_TTL_MS = BASE_LOCK_MINUTES * 60 * 1000;
const GHOST_MAX = 5000;
const ghosts = new Map();
const ghostKey = (identifier) => crypto.createHash("sha256").update(String(identifier || "").trim().toLowerCase()).digest("hex").slice(0, 32);
const ghostLockedMinutes = (identifier, now = Date.now()) => {
  const entry = ghosts.get(ghostKey(identifier));
  if (!entry || !entry.lockedUntil || entry.lockedUntil <= now) return 0;
  return Math.max(1, Math.ceil((entry.lockedUntil - now) / 60000));
};
const recordGhostFailure = (identifier, now = Date.now()) => {
  const key = ghostKey(identifier);
  let entry = ghosts.get(key);
  if (!entry || now - entry.last > GHOST_TTL_MS) entry = { failures: 0, lockedUntil: 0, last: now };
  entry.failures += 1;
  entry.last = now;
  let locked = false;
  if (entry.failures >= LOCK_THRESHOLD) {
    entry.failures = 0;
    entry.lockedUntil = now + BASE_LOCK_MINUTES * 60 * 1000;
    locked = true;
  }
  ghosts.delete(key);
  ghosts.set(key, entry);
  if (ghosts.size > GHOST_MAX) ghosts.delete(ghosts.keys().next().value);
  return { failures: entry.failures, locked, minutes: locked ? BASE_LOCK_MINUTES : 0 };
};

// A proven password (or a completed reset) clears the lock and the escalation.
const clearLock = async (userId) => {
  try {
    await User.updateOne({ _id: userId, loginLock: { $exists: true } }, { $unset: { loginLock: 1 } });
  } catch (error) {
    logger.error("Failed to clear login lock", { userId: String(userId), error: error.message });
  }
};

// Checks a password the way login does, so every place that asks for the
// CURRENT password feeds the same per-account counter (changePassword,
// change email, recovery email, deactivate). A stolen session therefore cannot
// use those routes as a free password-guessing oracle. Locked accounts and
// wrong passwords both return false.
const checkPasswordWithLock = async (user, plain, { req = null } = {}) => {
  const hash = user && user.password;
  if (!hash) return false;
  if (!isLockable(user)) return bcrypt.compare(String(plain || ""), hash);
  const locked = isLocked(user);
  const ok = await bcrypt.compare(String(plain || ""), hash);
  if (locked) return false;
  if (!ok) {
    await recordFailure(user, { req });
    return false;
  }
  if (user.loginLock) await clearLock(user._id);
  return true;
};

// Admin unlock. Returns true when a lock record existed.
const unlock = async (userId) => {
  const result = await User.updateOne({ _id: userId, loginLock: { $exists: true } }, { $unset: { loginLock: 1 } });
  return Boolean(result && (result.modifiedCount || result.nModified));
};

module.exports = {
  isLockable,
  checkPasswordWithLock,
  unlock,
  LOCK_THRESHOLD,
  BASE_LOCK_MINUTES,
  MAX_LOCK_MINUTES,
  lockMinutes,
  isLocked,
  remainingMinutes,
  recordFailure,
  recordFailureDummy,
  clearLock,
  WARN_WHEN_REMAINING,
  attemptsRemaining,
  ghostLockedMinutes,
  recordGhostFailure,
};

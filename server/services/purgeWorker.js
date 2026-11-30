// Scheduled safety net for permanent user deletes.
//
// A superadmin hard delete erases everything in one request. If a step failed
// (a file could not be removed, the database dropped out) the account stays in
// the deleted state with purgeAfter in the past, and this worker finishes it.
// It also removes accounts that were soft-deleted under the older rule once
// their grace period has passed.
//
// Off unless PURGE_WORKER_ENABLED=true. With PURGE_WORKER_DRY_RUN=true it only
// logs what it would erase. Runs once a day (PURGE_WORKER_INTERVAL_MS to change).
const User = require("../models/User");
const storage = require("./storageService");
const logger = require("../utils/logger");
const { eraseUser, DELETABLE_ROLES } = require("./userDeletionService");
const { logAuditEvent } = require("./auditService");

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 50;
let timer = null;
let running = false;

const runPurgeCycle = async ({ dryRun = false, limit = BATCH } = {}) => {
  if (running) return { skipped: true };
  running = true;
  const totals = { due: 0, erased: 0, partial: 0, failed: 0 };
  try {
    const due = await User.find({
      deletedAt: { $ne: null },
      purgedAt: null,
      purgeAfter: { $lte: new Date() },
      role: { $in: DELETABLE_ROLES },
    })
      .select("_id role")
      .sort({ purgeAfter: 1 })
      .limit(limit)
      .lean();
    totals.due = due.length;
    if (dryRun) {
      logger.info("purgeWorker: dry run", { due: due.length });
      return totals;
    }
    for (const row of due) {
      try {
        const result = await eraseUser(row._id, { storage, log: (message) => logger.warn(`purgeWorker: ${message}`) });
        if (result.status === "erased") {
          totals.erased += 1;
          try {
            await logAuditEvent({
              actorId: null,
              actorRole: "system",
              action: "admin.user.hard_deleted",
              targetUserId: String(row._id),
              targetType: "user",
              targetId: String(row._id),
              severity: "critical",
              metadata: { role: row.role, source: "scheduled_purge", counts: result.counts },
            });
          } catch (error) {
            logger.warn("purgeWorker: audit entry failed", { error: error.message });
          }
        } else if (result.status === "partial") {
          totals.partial += 1;
        }
      } catch (error) {
        totals.failed += 1;
        logger.error("purgeWorker: erase failed", { userId: String(row._id), error: error.message });
      }
    }
    logger.info("purgeWorker: cycle done", totals);
    return totals;
  } finally {
    running = false;
  }
};

const startPurgeWorker = () => {
  if (process.env.PURGE_WORKER_ENABLED !== "true") {
    logger.info("purgeWorker: disabled (set PURGE_WORKER_ENABLED=true to turn on)");
    return;
  }
  if (timer) return;
  const dryRun = process.env.PURGE_WORKER_DRY_RUN === "true";
  const intervalMs = Math.max(60_000, Number(process.env.PURGE_WORKER_INTERVAL_MS) || DAY_MS);
  const tick = () => runPurgeCycle({ dryRun }).catch((error) => logger.error("purgeWorker: cycle failed", { error: error.message }));
  tick();
  timer = setInterval(tick, intervalMs);
  timer.unref?.();
};

const stopPurgeWorker = () => {
  if (timer) clearInterval(timer);
  timer = null;
};

module.exports = { runPurgeCycle, startPurgeWorker, stopPurgeWorker };

// Cuts a user's open Socket.IO connections when their session is revoked.
//
// The socket handshake (server.js io.use) checks the token once. Without this,
// a socket opened before a password change, suspension or deletion stayed
// connected and kept receiving `user:<id>` events (messages, notifications)
// until it dropped on its own.
//
// Wired into the User model (see attachSocketRevocation below) so every path
// that bumps tokenVersion, sets isActive:false or sets deletedAt is covered
// without touching each controller. Best effort: never throws.

const logger = require("../utils/logger");

let ioRef = null;

const setSocketServer = (io) => {
  ioRef = io || null;
};

const revokeUserSockets = (userIds) => {
  if (!ioRef) return;
  const ids = (Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean).map(String);
  for (const id of ids) {
    try {
      ioRef.in(`user:${id}`).disconnectSockets(true);
    } catch (err) {
      logger.error("socketRevocation: disconnect failed", { userId: id, error: err.message });
    }
  }
};

// True when a Mongo update document revokes the session.
const updateRevokes = (update) => {
  if (!update || typeof update !== "object") return false;
  const set = update.$set || {};
  const inc = update.$inc || {};
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  if (has(inc, "tokenVersion") || has(set, "tokenVersion") || has(update, "tokenVersion")) return true;
  if (set.isActive === false || update.isActive === false) return true;
  if ((has(set, "deletedAt") && set.deletedAt) || (has(update, "deletedAt") && update.deletedAt)) return true;
  return false;
};

const attachSocketRevocation = (schema) => {
  schema.pre("save", function markRevocation(next) {
    this.$locals.revokeSockets =
      !this.isNew &&
      (this.isModified("tokenVersion") ||
        (this.isModified("isActive") && this.isActive === false) ||
        (this.isModified("deletedAt") && Boolean(this.deletedAt)));
    next();
  });
  schema.post("save", function revokeAfterSave(doc) {
    if (doc && doc.$locals && doc.$locals.revokeSockets) revokeUserSockets(doc._id);
  });

  // Query updates: collect the affected ids before the write, revoke after it.
  const collectIds = async function collectIds() {
    if (!ioRef || !updateRevokes(this.getUpdate())) return;
    try {
      const filter = this.getFilter() || {};
      const op = this.op;
      const id = filter._id;
      const isPlainId = id && (typeof id === "string" || id._bsontype === "ObjectId" || id._bsontype === "ObjectID");
      if (isPlainId) {
        this._revokeIds = [filter._id];
      } else if (op === "updateMany") {
        this._revokeIds = await this.model.find(filter).distinct("_id");
      } else {
        const one = await this.model.findOne(filter).select("_id").lean();
        this._revokeIds = one ? [one._id] : [];
      }
    } catch (err) {
      logger.error("socketRevocation: id lookup failed", { error: err.message });
    }
  };
  const revokeAfterUpdate = function revokeAfterUpdate() {
    if (this._revokeIds && this._revokeIds.length) revokeUserSockets(this._revokeIds);
  };
  for (const op of ["updateOne", "updateMany", "findOneAndUpdate"]) {
    schema.pre(op, collectIds);
    schema.post(op, revokeAfterUpdate);
  }
};

module.exports = { setSocketServer, revokeUserSockets, updateRevokes, attachSocketRevocation };

// services/socketRevocation: open sockets are cut when a session is revoked
// (tokenVersion bump, isActive:false, soft delete), via User schema hooks.

const {
  setSocketServer,
  revokeUserSockets,
  updateRevokes,
  attachSocketRevocation,
} = require("../services/socketRevocation");

const fakeIo = () => {
  const disconnect = jest.fn();
  const rooms = [];
  return {
    io: { in: (room) => { rooms.push(room); return { disconnectSockets: disconnect }; } },
    disconnect,
    rooms,
  };
};

// Captures what attachSocketRevocation registers so the hooks can be invoked directly.
const fakeSchema = () => {
  const pre = {};
  const post = {};
  return {
    pre: (op, fn) => { (pre[op] = pre[op] || []).push(fn); },
    post: (op, fn) => { (post[op] = post[op] || []).push(fn); },
    pre_: pre,
    post_: post,
  };
};

afterEach(() => setSocketServer(null));

describe("updateRevokes", () => {
  test.each([
    [{ $inc: { tokenVersion: 1 } }, true],
    [{ $set: { tokenVersion: 3 } }, true],
    [{ $set: { isActive: false } }, true],
    [{ isActive: false }, true],
    [{ $set: { deletedAt: new Date() } }, true],
    [{ $set: { deletedAt: null } }, false],
    [{ $set: { isActive: true } }, false],
    [{ $set: { lastLoginAt: new Date() } }, false],
    [null, false],
  ])("%j -> %s", (update, expected) => {
    expect(updateRevokes(update)).toBe(expected);
  });
});

describe("revokeUserSockets", () => {
  test("disconnects every socket in each user's room", () => {
    const f = fakeIo();
    setSocketServer(f.io);
    revokeUserSockets(["a1", "b2"]);
    expect(f.rooms).toEqual(["user:a1", "user:b2"]);
    expect(f.disconnect).toHaveBeenCalledWith(true);
  });

  test("is a no-op before the socket server is registered", () => {
    expect(() => revokeUserSockets("a1")).not.toThrow();
  });
});

describe("schema hooks", () => {
  test("save that bumps tokenVersion disconnects; an unrelated save does not", () => {
    const f = fakeIo();
    setSocketServer(f.io);
    const schema = fakeSchema();
    attachSocketRevocation(schema);
    const [pre] = schema.pre_.save;
    const [post] = schema.post_.save;

    const doc = (modified, extra = {}) => ({
      _id: "u1",
      isNew: false,
      $locals: {},
      isModified: (path) => modified.includes(path),
      ...extra,
    });

    const bumped = doc(["tokenVersion"]);
    pre.call(bumped, () => {});
    post(bumped);
    expect(f.rooms).toEqual(["user:u1"]);

    const renamed = doc(["name"]);
    pre.call(renamed, () => {});
    post(renamed);
    expect(f.rooms).toEqual(["user:u1"]);
  });

  test("updateOne by _id that suspends disconnects that user", async () => {
    const f = fakeIo();
    setSocketServer(f.io);
    const schema = fakeSchema();
    attachSocketRevocation(schema);
    const [pre] = schema.pre_.updateOne;
    const [post] = schema.post_.updateOne;
    const query = {
      op: "updateOne",
      getUpdate: () => ({ $set: { isActive: false } }),
      getFilter: () => ({ _id: "u9" }),
      model: {},
    };
    await pre.call(query);
    post.call(query);
    expect(f.rooms).toEqual(["user:u9"]);
  });

  test("updateMany looks up the matching ids first", async () => {
    const f = fakeIo();
    setSocketServer(f.io);
    const schema = fakeSchema();
    attachSocketRevocation(schema);
    const [pre] = schema.pre_.updateMany;
    const [post] = schema.post_.updateMany;
    const distinct = jest.fn().mockResolvedValue(["x1", "x2"]);
    const query = {
      op: "updateMany",
      getUpdate: () => ({ $inc: { tokenVersion: 1 } }),
      getFilter: () => ({ role: "jobseeker" }),
      model: { find: jest.fn(() => ({ distinct })) },
    };
    await pre.call(query);
    post.call(query);
    expect(distinct).toHaveBeenCalledWith("_id");
    expect(f.rooms).toEqual(["user:x1", "user:x2"]);
  });
});

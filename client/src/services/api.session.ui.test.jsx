import { describe, it, expect, beforeEach, afterEach } from "vitest";
import api from "./api";

// A fake transport: answers by the Authorization header it receives, so the
// tests can model "the server already bumped tokenVersion".
const respond = (config, status, data = {}) => {
  if (status < 400) return Promise.resolve({ data, status, statusText: "OK", headers: {}, config });
  const error = new Error(`Request failed with status ${status}`);
  error.config = config;
  error.response = { data, status, statusText: "", headers: {}, config };
  return Promise.reject(error);
};

let originalAdapter;
beforeEach(() => {
  originalAdapter = api.defaults.adapter;
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  api.defaults.adapter = originalAdapter;
});

describe("api session handling around a password change", () => {
  it("a request sent with the old token is retried with the new one instead of signing out", async () => {
    localStorage.setItem("token", "old-token");
    const seen = [];
    api.defaults.adapter = (config) => {
      const auth = config.headers.Authorization;
      seen.push(auth);
      if (auth === "Bearer old-token") {
        // While this request was in flight, the password-change response
        // arrived and the page stored the fresh token.
        localStorage.setItem("token", "new-token");
        return respond(config, 403, { code: "SESSION_EXPIRED" });
      }
      return respond(config, 200, { ok: true });
    };

    const res = await api.get("/ping");
    expect(res.data.ok).toBe(true);
    expect(seen).toEqual(["Bearer old-token", "Bearer new-token"]);
    expect(localStorage.getItem("token")).toBe("new-token");
    expect(localStorage.getItem("authNoticeCode")).toBeNull();
  });

  it("a 401 from the add-password Google check does not end the session", async () => {
    localStorage.setItem("token", "session-token");
    api.defaults.adapter = (config) => respond(config, 401, { code: "GOOGLE_ACCOUNT_MISMATCH" });

    await expect(api.post("/auth/set-password/verify", {}, { skipSessionEnd: true })).rejects.toBeTruthy();
    expect(localStorage.getItem("token")).toBe("session-token");
  });

  it("a genuine 401 for the current token still ends the session", async () => {
    localStorage.setItem("token", "dead-token");
    api.defaults.adapter = (config) => respond(config, 401, { message: "Invalid token" });

    await expect(api.get("/auth/profile")).rejects.toBeTruthy();
    expect(localStorage.getItem("token")).toBeNull();
  });
});

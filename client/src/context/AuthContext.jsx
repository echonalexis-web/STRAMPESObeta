import { createContext, useContext, useState, useEffect } from "react";
import { authAPI } from "../services/api";
import {
  getToken as readToken,
  setToken as writeToken,
  getStoredUser,
  setStoredUser,
  clearSession,
} from "../utils/authStorage";

const AuthContext = createContext();

const normalizeRole = (role) => (role === "employee" || role === "resident" ? "jobseeker" : role);

const normalizeUser = (user) => {
  if (!user) return user;
  return {
    ...user,
    role: normalizeRole(user.role),
  };
};

const mergeProfileIntoUser = (userData = {}, profileData = {}) => {
  const merged = { ...userData };

  if (userData.role === "employer") {
    const structuredAddress = profileData.businessAddressStructured || profileData.businessAddress;
    if (structuredAddress && typeof structuredAddress === "object") {
      merged.businessAddressStructured = structuredAddress;
    }
  }

  if (profileData && typeof profileData === "object") {
    // profileData is a separate document (JobseekerProfile/EmployerProfile)
    // with its own _id/userId/timestamps — those must never overwrite the
    // User document's own identity fields, or every "is this me?" check
    // downstream (message bubbles, comment ownership, likes, follows)
    // ends up comparing against the wrong id.
    const { businessAddress, _id, id, userId, createdAt, updatedAt, __v, ...restProfile } = profileData;
    Object.assign(merged, restProfile);
  }

  return normalizeUser(merged);
};

export const AuthProvider = ({ children }) => {
  const [user, setUserState] = useState(() => {
    const u = getStoredUser();
    return u ? normalizeUser(u) : null;
  });
  const [token, setToken] = useState(() => readToken());
  const [loading, setLoading] = useState(true);

  const persistUser = (nextUser) => {
    const normalizedUser = normalizeUser(nextUser);
    if (normalizedUser) {
      // The age tier is computed by the server per request. It lives in memory
      // only: never written to localStorage, so a stored tier can't go stale
      // (e.g. a 17-year-old who just turned 18).
      // eslint-disable-next-line no-unused-vars
      const { ageTier, ...persistable } = normalizedUser;
      setStoredUser(JSON.stringify(persistable));
    } else {
      localStorage.removeItem("user");
      sessionStorage.removeItem("user");
    }
    setUserState(normalizedUser);
  };

  const hydrateUserProfile = async () => {
    const currentToken = readToken();
    if (!currentToken) {
      setLoading(false);
      return;
    }

    try {
      const { data } = await authAPI.getProfile();
      const mergedUser = mergeProfileIntoUser(data?.user || {}, data?.profile || {});
      persistUser(mergedUser);
    } catch (error) {
      console.warn("Auth hydration failed:", error?.response?.data?.message || error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    hydrateUserProfile();
  }, []);

  // localStorage is shared across every tab of this origin. If a different
  // account logs in (or out) in another tab, this tab's in-memory `user`
  // would otherwise keep pointing at the old identity while every new API
  // call it makes actually authenticates as whoever is now in storage —
  // silently attributing this tab's actions to the wrong account. Re-sync
  // on any cross-tab change so that can't happen.
  useEffect(() => {
    const handleStorageChange = (event) => {
      if (event.key !== "token" && event.key !== "user" && event.key !== null) return;

      const nextToken = readToken();
      const nextUser = getStoredUser();
      setToken(nextToken);
      setUserState(nextUser ? normalizeUser(nextUser) : null);
    };

    // Same-tab counterpart: the Axios interceptor (services/api.js) clears
    // storage when the server rejects the token with 401, and a storage event
    // never fires in the tab that made the change.
    const handleSessionEnded = () => {
      setToken(null);
      setUserState(null);
    };
    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("auth:session-ended", handleSessionEnded);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("auth:session-ended", handleSessionEnded);
    };
  }, []);

  const setUser = (value) => {
    const nextValue = typeof value === "function" ? value(user) : value;
    persistUser(nextValue);
  };

  // Returns the merged user it ends up persisting, so a caller that needs it
  // right away (e.g. to decide where to navigate next) can use the return
  // value directly instead of re-fetching/re-merging the profile itself —
  // login() already does exactly that internally.
  //
  // options.persist: true = keep signed in after the browser closes
  // (localStorage), false = this browser session only (sessionStorage),
  // omitted = keep the current mode (localStorage for a fresh sign-in).
  const login = async (tokenValue, userValue, options = {}) => {
    const normalizedUser = normalizeUser(userValue);
    writeToken(tokenValue, options);
    setToken(tokenValue);
    persistUser(normalizedUser);

    try {
      const { data } = await authAPI.getProfile();
      const mergedUser = mergeProfileIntoUser(data?.user || normalizedUser, data?.profile || {});
      persistUser(mergedUser);
      return mergedUser;
    } catch (error) {
      console.warn("Login profile hydration failed:", error?.response?.data?.message || error.message);
      return normalizedUser;
    }
  };

  const logout = () => {
    setUserState(null);
    setToken(null);
    clearSession();
  };

  return (
    <AuthContext.Provider value={{ user, setUser, token, setToken, loading, setLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

export { AuthContext };
import { useEffect, useState } from "react";
import { governmentIdAPI } from "../services/api";

const EMPTY = { url: null, type: "", loading: false, error: false };

/**
 * Loads one side of the stored government ID through the authenticated endpoint and
 * returns a short-lived object URL (revoked on change/unmount). Nothing is cached.
 * `version` lets the caller force a reload after a new upload.
 */
export function useGovernmentIdFile(side, { enabled = true, userId = null, version = 0 } = {}) {
  const key = enabled && side ? `${side}|${userId || ""}|${version}` : null;
  const [loaded, setLoaded] = useState({ key: null, ...EMPTY });

  useEffect(() => {
    if (!key) return undefined;
    let objectUrl = null;
    let alive = true;
    governmentIdAPI
      .getFile(side, userId)
      .then(({ data }) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(data);
        setLoaded({ key, url: objectUrl, type: data?.type || "", loading: false, error: false });
      })
      .catch(() => {
        if (alive) setLoaded({ key, ...EMPTY, error: true });
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [key, side, userId]);

  if (!key) return EMPTY;
  return loaded.key === key ? loaded : { ...EMPTY, loading: true };
}

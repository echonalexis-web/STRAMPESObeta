import { useEffect, useState } from "react";
import { loadPlaceIndex } from "../utils/placeIndex";
import { validateAddressText } from "../utils/placeRules";

// The lazy place index (null until loaded), for forms that validate free-text
// address parts against the same allowlist the server uses.
export function usePlaceIndex() {
  const [index, setIndex] = useState(null);
  useEffect(() => {
    let live = true;
    loadPlaceIndex().then((ix) => live && setIndex(ix));
    return () => {
      live = false;
    };
  }, []);
  return index;
}

// "" when fine, otherwise true (the message text comes from i18n at the call site).
export const addressTextInvalid = (value, index) =>
  Boolean(String(value ?? "").trim()) && !validateAddressText(value, { max: 100, allow: index?.allow }).ok;

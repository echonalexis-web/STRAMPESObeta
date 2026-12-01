import { buildPlaceIndex } from "./placeRules";

// The place data (~47 KB) is loaded on first use, so it stays out of the main bundle.
let cached = null;
export function loadPlaceIndex() {
  if (!cached) cached = import("../data/phPlaces.json").then((m) => buildPlaceIndex(m.default || m));
  return cached;
}

import { useCallback, useState } from "react";
import { useUsernameAvailability } from "./useUsernameAvailability";

// State for a registration username field with a suggestion.
//
//  - While the user has not typed in the field, the value is the current
//    suggestion (derived from `candidates`, never written back by an effect).
//  - The first manual edit stops the auto-fill.
//  - suggestNext() cycles to the next candidate and resumes auto-fill. The
//    candidate list ends with numbered variants, so a taken name always has
//    another one to move on to.
//
// @param {string[]} candidates - best-first list from usernameSuggest.js.
// @returns {{value, setValue, suggestNext, reset, touched, availability, canSuggest}}
export function useUsernameField(candidates) {
  const key = candidates.join("|");
  const [touched, setTouched] = useState(false);
  const [manual, setManual] = useState("");
  // The index is tagged with the candidate list it belongs to, so a changed
  // name starts over at the first suggestion.
  const [pick, setPick] = useState({ key: "", index: 0 });

  const index = pick.key === key ? pick.index : 0;
  const suggestion = candidates.length ? candidates[index % candidates.length] : "";
  const value = touched ? manual : suggestion;

  const availability = useUsernameAvailability(value);

  const setValue = useCallback((next) => {
    setTouched(true);
    setManual(next);
  }, []);

  const suggestNext = useCallback(() => {
    setTouched(false);
    setPick((p) => ({ key, index: (p.key === key ? p.index : 0) + 1 }));
  }, [key]);

  const reset = useCallback(() => {
    setTouched(false);
    setManual("");
    setPick({ key: "", index: 0 });
  }, []);

  return { value, setValue, suggestNext, reset, touched, availability, canSuggest: candidates.length > 1 };
}

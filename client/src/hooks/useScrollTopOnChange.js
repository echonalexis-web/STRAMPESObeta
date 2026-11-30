import { useLayoutEffect } from "react";

// For pages that scroll inside their own container (onboarding's
// `.onboarding-scroll`) instead of the window. ScrollManager only resets the
// WINDOW on route changes, and these pages change "page" by swapping state
// (step 1 -> 2) on one route, so without this the next step opens at the
// previous step's scroll offset.
//
// `containerRef` is the scrolling element, `key` is anything that identifies
// the current view (the step number). Runs before paint, including on mount.
export function useScrollTopOnChange(containerRef, key) {
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      el.scrollTo({ top: 0, left: 0, behavior: "instant" });
    } catch {
      el.scrollTop = 0;
    }
  }, [containerRef, key]);
}

import { useRef } from "react";

// Attribute DateField sets on <html> while one of its calendars (popover or sheet) is open.
export const CALENDAR_OPEN_ATTR = "data-date-calendar-open";

const POINTER_WINDOW_MS = 1000;

// Props for a list section (work history) that re-sorts its rows only when the person has really left it.
// Focus can look like "left" when it has not: Safari/iOS buttons take no focus on click, so moving from a text box
// to the calendar button blurs with relatedTarget null. The sort is therefore skipped when
//   - a DateField calendar is open (the picked date must land on the row it was opened for), or
//   - a pointer started inside the section (React also delivers events from portals such as the calendar sheet)
//     a moment ago and focus has not landed inside the section since.
// Sorting still happens on Next / Save, and on blur once focus really leaves.
export function useSortOnSectionLeave(sortNow) {
  const lastPointerAt = useRef(0);
  const markPointer = () => { lastPointerAt.current = Date.now(); };
  const clearPointer = () => { lastPointerAt.current = 0; };

  const onBlur = (event) => {
    const target = event.relatedTarget;
    if (target && event.currentTarget.contains(target)) return;
    if (target?.closest?.('[role="dialog"]')) return;
    if (typeof document !== "undefined" && document.documentElement.hasAttribute(CALENDAR_OPEN_ATTR)) return;
    if (Date.now() - lastPointerAt.current < POINTER_WINDOW_MS) return;
    sortNow();
  };

  // The blur of a click on a non-focusing button happens between pointer down and up, so the mark ends at up.
  return {
    onBlur,
    onFocus: clearPointer,
    onPointerDown: markPointer,
    onMouseDown: markPointer,
    onTouchStart: markPointer,
    onPointerUp: clearPointer,
    onMouseUp: clearPointer,
    onTouchEnd: clearPointer,
  };
}

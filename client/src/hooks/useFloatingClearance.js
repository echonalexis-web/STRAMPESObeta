import { useEffect } from "react";
import useMediaQuery from "./useMediaQuery";

export const CLEARANCE_CLASS = "has-float-clearance";

// On phones the language / help / chat buttons float over the bottom-right corner. When a page is taller
// than the screen, its last row (the pager) can end up under them, so the page then needs extra room at the
// very end. A page that fits the screen needs none, and getting the extra space there would only make a short
// page scroll for nothing.
//
// This puts the class on <body> only while that room is needed (pagination.css turns it into the space).
// A ResizeObserver re-checks whenever the page changes size. The check subtracts the room the class itself
// adds, so adding it never flips the answer. Several pagers on one page share one count.
let users = 0;
let stop = null;

function watch() {
  const body = document.body;
  const measure = () => {
    const scroller = document.scrollingElement || document.documentElement;
    const extra = body.classList.contains(CLEARANCE_CLASS) ? parseFloat(getComputedStyle(body, "::after").height) || 0 : 0;
    body.classList.toggle(CLEARANCE_CLASS, scroller.scrollHeight - extra > window.innerHeight + 1);
  };
  measure();
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  if (observer) observer.observe(body);
  window.addEventListener("resize", measure);
  return () => {
    if (observer) observer.disconnect();
    window.removeEventListener("resize", measure);
    body.classList.remove(CLEARANCE_CLASS);
  };
}

export default function useFloatingClearance() {
  const isPhone = useMediaQuery("(max-width: 767px)");
  useEffect(() => {
    if (!isPhone) return undefined;
    if (users === 0) stop = watch();
    users += 1;
    return () => {
      users -= 1;
      if (users === 0 && stop) {
        stop();
        stop = null;
      }
    };
  }, [isPhone]);
}

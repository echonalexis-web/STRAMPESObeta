import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { disableBrowserScrollRestoration } from "../utils/scrollRestoration";

// Window scroll handling for the whole app. Rendered once, inside
// <BrowserRouter> (App.jsx). The browser's own restoration is switched off
// earlier still (utils/scrollRestoration.js, first import of main.jsx).
//
//   fresh load, reload, reopened or restored tab -> top of the page
//   new page (link, navigate, redirect)          -> top of the page
//   URL with #hash                               -> that element once it exists, else the top
//   Back / Forward within this page session      -> the position the page was left at
//   same page, only ?query changes               -> left alone (filters, tabs, pagination
//                                                   scroll themselves where they want to)
//
// Positions live in memory only. A reload or a new session starts empty, so a
// stale position can never be read back.

const positions = new Map(); // history entry key -> scrollY
const MAX_ENTRIES = 200;
// The entry now on screen. Scroll events still arriving for the previous entry
// (the jump below, or the browser clamping a shorter page) must not overwrite
// where that entry was left.
let activeKey = null;

// "instant" overrides the app-wide `html { scroll-behavior: smooth }`, so a
// route change never animates through the page. Reduced motion needs nothing
// extra: nothing here is smooth.
const jumpTo = (top) => {
  try {
    window.scrollTo({ top, left: 0, behavior: "instant" });
  } catch {
    window.scrollTo(0, top);
  }
};

const findHashTarget = (hash) => {
  if (!hash || hash.length < 2) return null;
  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // keep the raw id
  }
  return document.getElementById(id);
};

// Content often arrives after the first paint (lazy chunks, data). Retry for a
// short while instead of giving up on the first frame. `attempt` returns true
// when done; `onGiveUp` runs if it never does.
const retry = (attempt, { frames = 30, onGiveUp } = {}) => {
  let frame = 0;
  let raf = 0;
  let stopped = false;
  const step = () => {
    if (stopped) return;
    if (attempt()) return;
    if (frame++ >= frames) {
      onGiveUp?.();
      return;
    }
    raf = window.requestAnimationFrame(step);
  };
  step();
  return () => {
    stopped = true;
    window.cancelAnimationFrame(raf);
  };
};

// For a short time after arriving at the top, undo any scroll the reader did
// not ask for: a late restoration by the browser, a layout shift, or a focus
// scroll. The first real input (wheel, touch, key, click) ends the guard, so
// it never fights the reader.
const GUARD_MS = 2000;
const USER_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"];

const guardTop = () => {
  let active = true;
  const stop = () => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    window.removeEventListener("scroll", onScroll);
    for (const type of USER_EVENTS) window.removeEventListener(type, stop);
  };
  const onScroll = () => {
    if (active && window.scrollY > 0) jumpTo(0);
  };
  const timer = setTimeout(stop, GUARD_MS);
  window.addEventListener("scroll", onScroll, { passive: true });
  for (const type of USER_EVENTS) window.addEventListener(type, stop, { passive: true });
  return stop;
};

// After a page change, put keyboard and screen-reader focus on the page
// heading (or the main landmark) WITHOUT scrolling. Skipped when something
// already has focus, such as a form field that asked for it.
const focusPageStart = () => {
  const active = document.activeElement;
  if (active && active !== document.body && active !== document.documentElement) return true;
  const target =
    document.querySelector("main h1, [role='main'] h1") ||
    document.querySelector("h1") ||
    document.querySelector("main, [role='main']");
  if (!target) return false;
  if (!target.hasAttribute("tabindex")) {
    target.setAttribute("tabindex", "-1");
    // A heading/landmark is not a control: no focus ring when focus moves here.
    target.style.outline = "none";
  }
  target.focus({ preventScroll: true });
  return true;
};

export default function ScrollManager() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const firstRun = useRef(true);

  // Safety net: normally already done at startup by main.jsx.
  useEffect(() => {
    disableBrowserScrollRestoration();
  }, []);

  // Remember where the reader is on the current entry.
  useEffect(() => {
    const key = location.key;
    let raf = 0;
    const save = () => {
      raf = 0;
      if (key !== activeKey) return;
      positions.set(key, window.scrollY);
      if (positions.size > MAX_ENTRIES) positions.delete(positions.keys().next().value);
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(save);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [location.key]);

  useLayoutEffect(() => {
    activeKey = location.key;
  }, [location.key]);

  // Before paint, so the new page never flashes at the old offset.
  useLayoutEffect(() => {
    // The first run is the page load itself: a fresh tab, a reload, a reopened
    // or restored tab. Its navigation type is "POP", but there is nothing to
    // go "back" to, so it never restores: top (or the #hash).
    const isLoad = firstRun.current;
    firstRun.current = false;

    // Back / Forward inside this page session.
    if (!isLoad && navigationType === "POP" && positions.has(location.key)) {
      const target = positions.get(location.key);
      return retry(() => {
        jumpTo(target);
        return Math.abs(window.scrollY - target) < 2;
      });
    }

    const cleanups = [];

    if (location.hash) {
      // Scroll to the element once it exists; if it never does, start at the top.
      cleanups.push(
        retry(
          () => {
            const el = findHashTarget(location.hash);
            if (!el) return false;
            el.scrollIntoView({ block: "start", behavior: "instant" });
            return true;
          },
          { onGiveUp: () => jumpTo(0) }
        )
      );
    } else {
      jumpTo(0);
      cleanups.push(guardTop());
    }

    if (!isLoad) cleanups.push(retry(focusPageStart, { frames: 60 }));

    return () => cleanups.forEach((fn) => fn());
    // pathname + hash only: a ?query change on the same page keeps its place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.hash]);

  return null;
}

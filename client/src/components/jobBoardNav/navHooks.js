import { useEffect, useRef, useState } from "react";

// Hooks shared by the desktop pill (SectionJumpNav) and the phone tab bar (BottomTabBar).

const OVERLAY = '[aria-modal="true"], .app-modal-overlay, .drawer-overlay, [role="dialog"]';

// True while a modal or drawer is on screen (the tab switchers step out of its way).
export function useOverlayOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return undefined;
    const check = () => setOpen(Boolean(document.body.querySelector(OVERLAY)));
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    const frame = requestAnimationFrame(check);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);
  return open;
}

// Arrow keys, Home and End move between tabs (selecting as they go) and focus the new one.
// Returns { setRef(key), onKeyDown(index) }.
export function useTabKeys(tabs, onSelect) {
  const refs = useRef({});
  return {
    setRef: (key) => (node) => { refs.current[key] = node; },
    onKeyDown: (index) => (event) => {
      const last = tabs.length - 1;
      const target = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const next = tabs[target];
      onSelect(next.key);
      refs.current[next.key]?.focus();
    },
  };
}

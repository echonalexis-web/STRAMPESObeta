import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiInfo } from "react-icons/fi";
import "../styles/info-popover.css";

// Small "info" icon button that reveals a reference panel.
//   desktop: opens on hover and on keyboard focus; a mouse click pins it open
//   touch:   opens on tap, closes on a second tap
//   all:     Esc, a tap outside, or leaving the control closes it
// Only one InfoPopover is open at a time. The panel is portalled to <body>
// with fixed positioning, so a card with overflow:hidden never clips it, and
// it is shifted/flipped to stay inside the viewport.

const GAP = 8;
const MARGIN = 8;

let active = null; // { owner, close } of the open popover

export default function InfoPopover({ label, title, children }) {
  const [owner] = useState(() => ({}));
  const uid = useId();
  const panelId = `ip-${uid}`;
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const lastPointer = useRef("");
  const buttonRef = useRef(null);
  const panelRef = useRef(null);

  const close = useCallback(() => {
    pinned.current = false;
    if (active?.owner === owner) active = null;
    setOpen(false);
  }, [owner]);

  const show = useCallback(() => {
    if (active && active.owner !== owner) active.close();
    active = { owner, close };
    setOpen(true);
  }, [close, owner]);

  useEffect(
    () => () => {
      if (active?.owner === owner) active = null;
    },
    [owner]
  );

  const place = useCallback(() => {
    const button = buttonRef.current;
    const panel = panelRef.current;
    if (!button || !panel) return;
    const r = button.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pw = panel.offsetWidth;
    const ph = panel.offsetHeight;
    const left = Math.max(MARGIN, Math.min(r.left + r.width / 2 - pw / 2, vw - pw - MARGIN));
    let top = r.bottom + GAP;
    if (top + ph > vh - MARGIN && r.top - GAP - ph >= MARGIN) top = r.top - GAP - ph;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }, []);

  // Position before paint, then follow resizes and scrolling while open.
  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  // Esc and outside tap close it.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    const onDown = (e) => {
      if (buttonRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return;
      close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, close]);

  const onClick = () => {
    if (lastPointer.current === "mouse") {
      // Hover already opened it: the first click pins it, the next closes it.
      if (open && !pinned.current) pinned.current = true;
      else close();
    } else {
      // Touch, pen and keyboard: plain toggle.
      if (open) close();
      else show();
    }
    lastPointer.current = "";
  };

  const onFocus = (e) => {
    let keyboard = false;
    try {
      keyboard = e.currentTarget.matches(":focus-visible");
    } catch {
      keyboard = false;
    }
    if (keyboard) show();
  };

  return (
    <span
      className="ip"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") show();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" && !pinned.current) close();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="ip-btn"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-describedby={open ? panelId : undefined}
        onPointerDown={(e) => {
          lastPointer.current = e.pointerType;
        }}
        onKeyDown={() => {
          lastPointer.current = "key";
        }}
        onClick={onClick}
        onFocus={onFocus}
        onBlur={close}
      >
        <FiInfo aria-hidden="true" focusable="false" />
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="tooltip"
            className="ip-panel"
            onMouseDown={(e) => e.preventDefault()}
          >
            {title && <strong className="ip-title">{title}</strong>}
            {children}
          </div>,
          document.body
        )}
    </span>
  );
}

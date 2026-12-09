import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useModalA11y } from "../hooks/useModalA11y";
import "../styles/bottomSheet.css";

// While the sheet is open everything else on the page is inert (not reachable by keyboard, pointer or screen
// reader). The sheet itself, and any layer opened from it (`layers`), live in the portal.
function useInertBackground(portalRef) {
  useLayoutEffect(() => {
    const keep = portalRef.current;
    const changed = Array.from(document.body.children).filter((el) => el !== keep && !el.hasAttribute("inert"));
    changed.forEach((el) => el.setAttribute("inert", ""));
    return () => changed.forEach((el) => el.removeAttribute("inert"));
  }, [portalRef]);
}

// The browser back gesture closes the sheet. Opening adds one history entry, closing any other way removes it
// again, so Back never has to be pressed twice.
function useBackClosesSheet(onClose) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const marker = { ...(window.history.state || {}), bottomSheet: true };
    window.history.pushState(marker, "");
    let popped = false;
    const onPop = () => {
      popped = true;
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!popped && window.history.state?.bottomSheet) window.history.back();
    };
  }, []);
}

// The one modal bottom sheet for phones. Mount it to open it, unmount it to close it.
//   dimmed backdrop; slide-up; 20px top radius; up to 92vh; sticky header (handle, title, 44px close);
//   scrolling body; optional sticky footer (safe-area padding).
//   Esc, the backdrop and the close button call onClose; Tab is trapped; focus starts on the title and returns
//   to the trigger; body scroll is locked; the page behind is inert; the docked bars and floating buttons hide
//   (bottomSheet.css, plus the aria-modal check of the tab bars).
//   subtitle: shown under the title (a chip, for example)    layers: extra layers opened from the sheet
export default function BottomSheet({ title, subtitle = null, onClose, closeLabel = "Close", children, footer = null, layers = null, className = "", bodyClassName = "", titleClassName = "" }) {
  const titleId = useId();
  const portalRef = useRef(null);
  const dialogRef = useRef(null);
  const titleRef = useRef(null);

  useInertBackground(portalRef);
  useBackClosesSheet(onClose);
  useModalA11y(true, onClose, dialogRef);

  // Focus starts on the title, a quiet landing spot before the first field.
  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return createPortal(
    <div className={`bs ${className}`.trim()} ref={portalRef}>
      <button type="button" className="bs__backdrop" tabIndex={-1} aria-label={closeLabel} onClick={onClose} />
      <div className="bs__sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialogRef}>
        <div className="bs__header">
          <span className="bs__handle" aria-hidden="true" />
          <div className="bs__titlebar">
            <div className="bs__titles">
              <h2 className={`bs__title ${titleClassName}`.trim()} id={titleId} tabIndex={-1} ref={titleRef}>{title}</h2>
              {subtitle}
            </div>
            <button type="button" className="bs__close" aria-label={closeLabel} onClick={onClose}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </div>
        <div className={`bs__body ${bodyClassName}`.trim()}>{children}</div>
        {footer ? <div className="bs__footer">{footer}</div> : null}
      </div>
      {layers}
    </div>,
    document.body
  );
}

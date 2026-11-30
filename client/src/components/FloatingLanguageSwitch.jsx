import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "../styles/floating-language-switch.css";

// The two UI languages that exist in src/i18n (resources "en" and "fil").
// Option labels are each language's own name, so they read the same in both UIs.
const LANGUAGES = [
  { code: "en", badge: "EN", labelKey: "languageSwitch.english" },
  { code: "fil", badge: "FIL", labelKey: "languageSwitch.filipino" },
];

const currentCode = (lng) => (String(lng || "").startsWith("fil") ? "fil" : "en");

// Floating globe button that sits directly above the PESO Help launcher
// (rendered inside .cb-root by ChatWidget, so it shares the launcher's
// position, visibility rules and safe-area offsets). Opens a small menu.
// Persistence and <html lang> are handled by the languageChanged listener
// in src/i18n/index.js, so this only calls i18n.changeLanguage.
export default function FloatingLanguageSwitch() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const itemRefs = useRef([]);
  const menuId = useId();
  const titleId = useId();

  const active = currentCode(i18n.language);
  const activeLang = LANGUAGES.find((l) => l.code === active) || LANGUAGES[0];

  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus && triggerRef.current) triggerRef.current.focus();
  };

  // Focus the active option when the menu opens.
  useEffect(() => {
    if (!open) return;
    const index = Math.max(0, LANGUAGES.findIndex((l) => l.code === active));
    itemRefs.current[index]?.focus();
    // Only on open; moving focus later is the keyboard handler's job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Outside click closes without stealing focus from whatever was clicked.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const choose = (code) => {
    if (code !== active) i18n.changeLanguage(code);
    close(true);
  };

  const onMenuKeyDown = (event) => {
    const items = itemRefs.current.filter(Boolean);
    const index = items.indexOf(document.activeElement);
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      items[event.key === "Home" ? 0 : items.length - 1]?.focus();
    } else if (event.key === "Tab") {
      // Leaving the menu with Tab closes it; focus moves on naturally.
      setOpen(false);
    }
  };

  const onTriggerKeyDown = (event) => {
    if (open && event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setOpen(true);
    }
  };

  return (
    <div className="fls" ref={rootRef}>
      {open ? (
        <div className="fls-menu">
          <p id={titleId} className="fls-menu__title">
            {t("languageSwitch.title")}
          </p>
          <div id={menuId} role="menu" aria-labelledby={titleId} className="fls-menu__list" onKeyDown={onMenuKeyDown}>
          {LANGUAGES.map((lang, i) => {
            const checked = lang.code === active;
            return (
              <button
                key={lang.code}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                lang={lang.code}
                className={`fls-option${checked ? " is-active" : ""}`}
                onClick={() => choose(lang.code)}
              >
                <span className="fls-option__label">{t(lang.labelKey)}</span>
                <span className="fls-option__check" aria-hidden="true">
                  {checked ? (
                    <svg viewBox="0 0 24 24" width="18" height="18" focusable="false">
                      <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : null}
                </span>
              </button>
            );
          })}
          </div>
        </div>
      ) : null}
      <button
        ref={triggerRef}
        type="button"
        className="fls-trigger"
        aria-label={t("languageSwitch.triggerCurrent", { name: t(activeLang.labelKey) })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onTriggerKeyDown}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M2.8 12h18.4M12 2.8c2.6 2.7 3.9 5.8 3.9 9.2s-1.3 6.5-3.9 9.2c-2.6-2.7-3.9-5.8-3.9-9.2S9.4 5.5 12 2.8z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
        <span className="fls-trigger__badge" aria-hidden="true">
          {activeLang.badge}
        </span>
      </button>
    </div>
  );
}

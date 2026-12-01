import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import "../styles/user-manual.css";

// Click-to-zoom for manual screenshots. Esc, the close button or a click on the
// backdrop closes it, and focus goes back to the button that opened it.
export default function ManualLightbox({ image, onClose }) {
  const { t } = useTranslation();
  const closeRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    if (!image) return undefined;
    openerRef.current = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Tab") {
        // Only one control inside: keep focus on it.
        e.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      openerRef.current?.focus?.();
    };
  }, [image, onClose]);

  if (!image) return null;
  return (
    <div className="umn-lightbox" role="dialog" aria-modal="true" aria-label={image.alt} onClick={onClose}>
      <button ref={closeRef} type="button" className="umn-lightbox__close" onClick={onClose} aria-label={t("userManual.closeImage")}>
        &times;
      </button>
      <img src={image.src} alt={image.alt} onClick={(e) => e.stopPropagation()} />
    </div>
  );
}

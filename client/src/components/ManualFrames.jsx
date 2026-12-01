import { useState } from "react";
import { useTranslation } from "react-i18next";
import "../styles/user-manual.css";

export const MANUAL_IMG_BASE = "/manual/";

// Image inside a device frame, or a neutral placeholder when the file is
// missing (404) so a screenshot that has not been captured yet never breaks
// the page. `onZoom(src, alt)` is only offered for an image that loaded.
function Screen({ src, alt, width, height, path, onZoom, eager = false }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="umn-shot umn-shot--empty" role="img" aria-label={`${path || ""} - ${t("userManual.comingSoon")}`} style={{ aspectRatio: `${width} / ${height}` }}>
        <span className="umn-shot__path">{path}</span>
        <span className="umn-shot__soon">{t("userManual.comingSoon")}</span>
      </div>
    );
  }
  const img = (
    <img
      className="umn-shot"
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
  if (!onZoom) return img;
  return (
    <button type="button" className="umn-shot__zoom" onClick={() => onZoom(src, alt)} aria-label={t("userManual.enlarge", { alt })}>
      {img}
    </button>
  );
}

// Phone: rounded bezel + notch. Bezel and notch are decorative; the image
// keeps its own alt text.
export function PhoneFrame({ src, alt, caption, path, onZoom, eager, width = 390, height = 844 }) {
  return (
    <figure className="umn-device umn-device--phone">
      <div className="umn-phone">
        <span className="umn-phone__notch" aria-hidden="true" />
        <div className="umn-phone__screen">
          <Screen src={src} alt={alt} width={width} height={height} path={path} onZoom={onZoom} eager={eager} />
        </div>
      </div>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

// Desktop: browser bar with three dots and the page path.
export function DesktopFrame({ src, alt, caption, path, onZoom, eager, width = 1440, height = 900 }) {
  return (
    <figure className="umn-device umn-device--desktop">
      <div className="umn-desk">
        <div className="umn-desk__bar" aria-hidden="true">
          <span className="umn-desk__dots"><i /><i /><i /></span>
          <span className="umn-desk__url">{path}</span>
        </div>
        <div className="umn-desk__screen">
          <Screen src={src} alt={alt} width={width} height={height} path={path} onZoom={onZoom} eager={eager} />
        </div>
      </div>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

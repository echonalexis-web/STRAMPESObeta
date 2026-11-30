import { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { useTranslation } from "react-i18next";
import { Download } from "lucide-react";
import { useSecureFileUrl } from "../hooks/useSecureFileUrl";
import { previewKind } from "../utils/spesPreview";
import SecureFileLink from "./SecureFileLink";

// In-page preview of one uploaded SPES requirement, for staff reviewing documents.
// Images and PDFs show inline; any other file type, or a file that fails to load,
// falls back to a download link. The file is fetched through the same signed-URL
// service as every other upload: staff may open any SPES file, an applicant only
// their own (enforced by the server, see controllers/fileController.js).
export default function SpesDocumentPreview({ doc, name }) {
  const { t } = useTranslation();
  const { url, loading, error, resolve } = useSecureFileUrl(doc.fileUrl);
  const kind = previewKind(doc);
  const resolveRef = useRef(resolve);
  // Keeps the latest resolver for the effect below (declared first, so it runs first).
  useEffect(() => {
    resolveRef.current = resolve;
  });

  // Fetch the signed URL once when the preview opens (or the file changes).
  useEffect(() => {
    if (kind !== "other") resolveRef.current();
  }, [doc.fileUrl, kind]);

  const download = (
    <SecureFileLink className="spes-viewer__download" value={doc.fileUrl}>
      <Download size={14} aria-hidden="true" /> {t("spes.admin.viewer.download")}
    </SecureFileLink>
  );

  let body;
  if (kind === "other") {
    body = <p className="spes-note">{t("spes.admin.viewer.noPreview")}</p>;
  } else if (error) {
    body = (
      <p className="spes-viewer__problem" role="alert">
        {t("spes.admin.viewer.unavailable")}{" "}
        <button type="button" className="spes-btn spes-btn--small spes-btn--ghost" onClick={() => resolveRef.current()}>
          {t("spes.admin.viewer.retry")}
        </button>
      </p>
    );
  } else if (!url || loading) {
    body = <p className="spes-note" role="status">{t("spes.admin.viewer.loading")}</p>;
  } else if (kind === "image") {
    body = <img className="spes-viewer__image" src={url} alt={t("spes.admin.viewer.imageAlt", { name })} />;
  } else {
    body = <iframe className="spes-viewer__frame" src={url} title={t("spes.admin.viewer.frameTitle", { name })} />;
  }

  return (
    <div className="spes-viewer">
      <div className="spes-viewer__stage">{body}</div>
      <div className="spes-viewer__bar">{download}</div>
    </div>
  );
}

SpesDocumentPreview.propTypes = {
  doc: PropTypes.shape({
    fileUrl: PropTypes.string,
    mimeType: PropTypes.string,
    label: PropTypes.string,
  }).isRequired,
  name: PropTypes.string,
};

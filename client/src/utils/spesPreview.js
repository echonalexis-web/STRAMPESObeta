// How an uploaded SPES requirement can be shown in the admin viewer. SPES uploads are
// PDF, JPG or PNG only (see utils/spesUploadLimits.js), so anything else falls back to download.

const IMAGE_MIME = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"];
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
const PDF_EXT = /\.pdf$/i;

// "image", "pdf" or "other", from the stored mime type, else the file name.
export const previewKind = (doc) => {
  const mime = String(doc?.mimeType || "").toLowerCase();
  if (mime === "application/pdf") return "pdf";
  if (IMAGE_MIME.includes(mime)) return "image";
  const name = String(doc?.label || doc?.fileUrl || "");
  if (PDF_EXT.test(name)) return "pdf";
  if (IMAGE_EXT.test(name)) return "image";
  return "other";
};

// The admin-facing state of a document: the stored "needs_replacement" is shown as "rejected".
export const viewerState = (doc) => {
  const state = doc?.verification?.state;
  if (state === "verified") return "verified";
  if (state === "needs_replacement") return "rejected";
  return "pending";
};

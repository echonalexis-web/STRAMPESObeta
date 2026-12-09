import { useEffect, useId, useState } from "react";
import PropTypes from "prop-types";
import { FaChevronDown } from "react-icons/fa";
import { GovernmentIdReviewControl, GovernmentIdStatusBadge } from "./GovernmentIdStatus";
import { useGovernmentIdFile } from "../hooks/useGovernmentIdFile";
import { scoreTier } from "../utils/idReviewList";

// Plain-language names for the automated check flags (services/idVerification/checks.js).
export const FLAG_LABELS = {
  file_unreadable: "File could not be read",
  image_blank: "Image looks blank",
  image_low_resolution: "Low resolution",
  possible_screenshot: "Looks like a screenshot",
  pdf_no_image_checks: "PDF: image checks skipped",
  same_front_and_back: "Front and back are the same image",
  duplicate_upload: "Same image used by another account",
  number_missing: "No ID number",
  number_format_mismatch: "Number format looks unusual",
  type_not_auto_checked: "No automatic format check for this ID type",
  id_expired: "ID appears expired",
  duplicate_id_number: "ID number used by another account",
  ocr_unreadable: "Text could not be read",
  ocr_name_mismatch: "Name on ID differs from profile",
  ocr_number_mismatch: "Number on ID differs from entered number",
  ocr_type_mismatch: "Card looks like a different ID type",
};

function IdImage({ userId, side, label }) {
  const file = useGovernmentIdFile(side, { userId });
  if (file.loading) return <div className="idr-thumb idr-thumb--empty">Loading {label.toLowerCase()}…</div>;
  if (!file.url) return <div className="idr-thumb idr-thumb--empty">No {label.toLowerCase()}</div>;
  if (!/^image\//.test(file.type)) {
    return <a className="idr-thumb idr-thumb--doc" href={file.url} target="_blank" rel="noreferrer">Open {label.toLowerCase()} (PDF)</a>;
  }
  return (
    <a href={file.url} target="_blank" rel="noreferrer" className="idr-thumb" title="Open full size">
      <img src={file.url} alt={`${label} of the ID`} />
    </a>
  );
}
IdImage.propTypes = { userId: PropTypes.string.isRequired, side: PropTypes.string.isRequired, label: PropTypes.string.isRequired };

const idTypeText = (item) =>
  item.idType === "Other valid government-issued ID" && item.idTypeOther ? item.idTypeOther : item.idType || "Type not set";

/** One collapsed-by-default row. The whole header is one button; Approve / Reject live only in the panel. */
export function IdReviewRow({ item, open, onToggle, onReviewed }) {
  const panelId = useId();
  // The ID images are not requested until the row has been opened once.
  const [everOpened, setEverOpened] = useState(false);
  if (open && !everOpened) setEverOpened(true);

  const flags = item.autoCheck?.flags || [];
  const score = item.autoCheck?.score;
  const tier = scoreTier(score);
  const submitted = item.submittedAt ? new Date(item.submittedAt).toLocaleDateString("en-PH") : "";

  return (
    <li className={`idr-row${open ? " is-open" : ""}`}>
      <button type="button" className="idr-head" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <strong className="idr-head__name">{item.name || "Applicant"}</strong>
        <span className="idr-head__meta">
          {idTypeText(item)}
          {item.idNumberMasked ? ` · ${item.idNumberMasked}` : ""}
        </span>
        <span className="idr-head__date">{submitted ? `Submitted ${submitted}` : ""}</span>
        <span className="idr-head__chips">
          {tier !== "none" && <span className={`idr-chip idr-chip--${tier}`}>Score {score}</span>}
          {flags.length > 0 && <span className="idr-chip idr-chip--flag">{flags.length} {flags.length === 1 ? "flag" : "flags"}</span>}
          <GovernmentIdStatusBadge status={item.status} />
        </span>
        <FaChevronDown className="idr-head__chevron" aria-hidden="true" />
      </button>

      <div className="idr-panel" id={panelId} role="region" aria-label={`ID details for ${item.name || "applicant"}`}>
        <div className="idr-panel__inner">
          {everOpened && (
            <div className="idr-panel__body">
              <div className="idr-row__images">
                <IdImage userId={item.userId} side="front" label="Front" />
                {item.hasBack && <IdImage userId={item.userId} side="back" label="Back" />}
              </div>
              <div className="idr-row__checks">
                <span className="idr-score">Automated check score: {score ?? "—"}</span>
                {flags.length ? (
                  <ul className="idr-flags">
                    {flags.map((flag) => <li key={flag}>{FLAG_LABELS[flag] || flag}</li>)}
                  </ul>
                ) : (
                  <span className="idr-flags--none">No automated flags</span>
                )}
                <p className="idr-note">Automated checks are advice only; your decision sets the status.</p>
              </div>
              {item.status === "rejected" && item.rejectionReason && <p className="idr-reason">Rejected: {item.rejectionReason}</p>}
              <GovernmentIdReviewControl userId={item.userId} onReviewed={onReviewed} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
IdReviewRow.propTypes = {
  item: PropTypes.object.isRequired,
  open: PropTypes.bool.isRequired,
  onToggle: PropTypes.func.isRequired,
  onReviewed: PropTypes.func.isRequired,
};

/** The rows of one page. Only one row is open at a time; a new `resetKey` (tab or page) closes them all. */
export default function IdReviewList({ items, onReviewed, resetKey = "" }) {
  const [state, setState] = useState({ openId: null, key: resetKey });
  // Adjusted while rendering: a new resetKey closes the open row.
  if (state.key !== resetKey) setState({ openId: null, key: resetKey });
  const openId = state.key === resetKey ? state.openId : null;

  // A row that left the list can no longer be the open one.
  useEffect(() => {
    if (openId && !items.some((item) => item.userId === openId)) setState((prev) => ({ ...prev, openId: null }));
  }, [items, openId]);

  return (
    <ul className="idr-list">
      {items.map((item) => (
        <IdReviewRow
          key={item.userId}
          item={item}
          open={openId === item.userId}
          onToggle={() => setState((prev) => ({ ...prev, openId: prev.openId === item.userId ? null : item.userId }))}
          onReviewed={onReviewed}
        />
      ))}
    </ul>
  );
}
IdReviewList.propTypes = { items: PropTypes.array.isRequired, onReviewed: PropTypes.func.isRequired, resetKey: PropTypes.string };

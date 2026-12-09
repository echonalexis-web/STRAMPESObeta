import { useState } from "react";
import PropTypes from "prop-types";
import { governmentIdAPI } from "../services/api";
import { GOVERNMENT_ID_STATUS_LABELS, effectiveGovernmentIdStatus } from "../constants/governmentIdStatus";
import "../styles/government-id-status.css";

const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });
};

/** Status pill: Not submitted / Pending review / Verified / Rejected. */
export function GovernmentIdStatusBadge({ status }) {
  return <span className={`gidstatus__pill gidstatus__pill--${status}`}>{GOVERNMENT_ID_STATUS_LABELS[status] || status}</span>;
}
GovernmentIdStatusBadge.propTypes = { status: PropTypes.string.isRequired };

/**
 * Read-only summary: status, date submitted, and the reason when rejected.
 * `source` is a user ({ validIdFile, governmentIdVerificationStatus, governmentIdRejectionReason })
 * or /profile/government-id metadata ({ hasFront, status, rejectionReason, submittedAt }).
 */
export function GovernmentIdStatusSummary({ source, showEmpty = false }) {
  const status = effectiveGovernmentIdStatus(source);
  if (status === "not_submitted" && !showEmpty) return null;
  const submitted = formatDate(source?.submittedAt || source?.governmentIdSubmittedAt);
  const reason = source?.rejectionReason || source?.governmentIdRejectionReason;
  return (
    <div className="gidstatus" role="status">
      <GovernmentIdStatusBadge status={status} />
      {submitted && <span className="gidstatus__date">Submitted {submitted}</span>}
      {status === "rejected" && reason && <p className="gidstatus__note">Reason: {reason}</p>}
    </div>
  );
}
GovernmentIdStatusSummary.propTypes = { source: PropTypes.object, showEmpty: PropTypes.bool };

/** Admin: approve, or reject with a reason (at least 5 characters). */
export function GovernmentIdReviewControl({ userId, onReviewed }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const decide = async (decision) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await governmentIdAPI.adminReview(userId, decision === "reject" ? { decision, reason: reason.trim() } : { decision });
      setRejecting(false);
      setReason("");
      if (onReviewed) onReviewed(data);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not save the decision.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gidstatus__form">
      {rejecting && (
        <input
          type="text"
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (the applicant will see this)"
          aria-label="Reason for rejecting"
          disabled={busy}
        />
      )}
      {error && <p className="gidstatus__error" role="alert">{error}</p>}
      <div className="gidstatus__actions">
        {!rejecting ? (
          <>
            <button type="button" onClick={() => decide("approve")} disabled={busy}>Approve</button>
            <button type="button" className="gidstatus__btn--danger" onClick={() => setRejecting(true)} disabled={busy}>Reject</button>
          </>
        ) : (
          <>
            <button type="button" className="gidstatus__btn--danger" onClick={() => decide("reject")} disabled={busy || reason.trim().length < 5}>
              Confirm rejection
            </button>
            <button type="button" className="gidstatus__btn--ghost" onClick={() => setRejecting(false)} disabled={busy}>Cancel</button>
          </>
        )}
      </div>
    </div>
  );
}
GovernmentIdReviewControl.propTypes = { userId: PropTypes.string.isRequired, onReviewed: PropTypes.func };

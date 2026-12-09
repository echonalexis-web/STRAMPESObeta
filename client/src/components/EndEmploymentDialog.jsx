import { useId, useState } from "react";
import AppModal from "./AppModal";
import { END_REASONS } from "../constants/employmentEnd";
import "../styles/endEmployment.css";

const today = () => new Date().toISOString().slice(0, 10);

// Asks why a hire's employment ended and since when. Used by the employer ("End employment") and by the
// applicant ("I'm no longer employed here"); the caller says who is asking through `title` and `intro`.
//   onConfirm({ reason, endedAt, note })  -> a promise; a rejected one shows its message under the form.
export default function EndEmploymentDialog({ title, intro, confirmLabel = "End employment", onConfirm, onClose }) {
  const ids = { reason: useId(), date: useId(), note: useId() };
  const [reason, setReason] = useState("");
  const [endedAt, setEndedAt] = useState(today());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (!reason) return setError("Choose why the employment ended.");
    setBusy(true);
    setError("");
    try {
      await onConfirm({ reason, endedAt, note: note.trim() });
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Could not end the employment. Try again.");
      setBusy(false);
    }
  };

  return (
    <AppModal isOpen onClose={busy ? () => {} : onClose} title={title} closeLabel="Close">
      <form className="end-employment" onSubmit={submit}>
        <p className="end-employment__intro">{intro}</p>

        <label className="end-employment__field" htmlFor={ids.reason}>
          <span>Reason</span>
          <select id={ids.reason} value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy} required>
            <option value="">Choose a reason</option>
            {END_REASONS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>

        <label className="end-employment__field" htmlFor={ids.date}>
          <span>Last day</span>
          <input id={ids.date} type="date" value={endedAt} max={today()} onChange={(event) => setEndedAt(event.target.value)} disabled={busy} />
        </label>

        <label className="end-employment__field" htmlFor={ids.note}>
          <span>Note (optional)</span>
          <textarea id={ids.note} rows={3} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} disabled={busy} />
        </label>

        {error ? <p className="end-employment__error" role="alert">{error}</p> : null}

        <div className="end-employment__actions">
          <button type="button" className="ds-btn ds-btn--secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="ds-btn ds-btn--primary end-employment__confirm" disabled={busy}>
            {busy ? "Saving…" : confirmLabel}
          </button>
        </div>
      </form>
    </AppModal>
  );
}

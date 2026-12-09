import { useEffect, useState } from "react";
import { FaSlidersH } from "react-icons/fa";
import MatchWeightsEditor from "./MatchWeightsEditor";
import { jobAPI } from "../services/api";
import { CODE_FALLBACK_WEIGHTS } from "../utils/qualifications";
import "../styles/job-match-weights-section.css";

/**
 * The matching weights of one existing job, shown where the job is edited. Same behaviour as the
 * "Matching weights" step of the posting form: a job uses the employer's default weights unless
 * "Use custom matching weights" is on, and the custom weights are saved to the job at once through
 * its own endpoint (PUT /jobs/:id/match-weights), separately from the job details form.
 */
export default function JobMatchWeightsSection({ jobId, disabled = false, onNotice }) {
  const [override, setOverride] = useState(null); // null = no custom weights saved
  const [employerDefault, setEmployerDefault] = useState(null);
  const [bounds, setBounds] = useState(null);
  const [useCustom, setUseCustom] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoaded(false);
    setError("");
    jobAPI.getMatchWeights(jobId)
      .then((res) => {
        if (cancelled) return;
        setOverride(res.data?.weights || null);
        setEmployerDefault(res.data?.employerDefault || null);
        setBounds(res.data?.bounds || null);
        setUseCustom(Boolean(res.data?.isCustom));
        setLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.response?.data?.message || "Failed to load this job's matching weights.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [jobId]);

  const save = async (weights) => {
    setSaving(true);
    setError("");
    try {
      const res = await jobAPI.updateMatchWeights(jobId, { weights });
      setOverride(res.data?.weights || weights);
      onNotice?.("Custom matching weights saved for this job");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save this job's matching weights.");
    } finally {
      setSaving(false);
    }
  };

  const removeOverride = async () => {
    setSaving(true);
    setError("");
    try {
      await jobAPI.resetMatchWeights(jobId);
      setOverride(null);
      setUseCustom(false);
      onNotice?.("Reverted to your default matching weights");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to remove this job's custom weights.");
    } finally {
      setSaving(false);
    }
  };

  // Turning the checkbox off removes a saved override (the box only flips once the server confirms);
  // with nothing saved yet it is only a local switch.
  const toggle = async (checked) => {
    if (checked) { setUseCustom(true); return; }
    if (!override) { setUseCustom(false); setError(""); return; }
    await removeOverride();
  };

  const busy = disabled || loading || saving;

  return (
    <div className="jmw">
      <label className="jmw-toggle">
        <input type="checkbox" checked={useCustom} disabled={busy || !loaded} onChange={(event) => toggle(event.target.checked)} />
        <span>Use custom matching weights for this job</span>
      </label>

      {loading ? (
        <p className="jmw-hint">Loading matching weights…</p>
      ) : error && !loaded ? (
        <p className="jmw-error" role="alert">{error}</p>
      ) : !useCustom ? (
        <p className="jmw-hint">
          <FaSlidersH aria-hidden="true" /> This job uses your default matching weights (set under Matching Preferences on your dashboard).
        </p>
      ) : (
        <>
          {error ? <p className="jmw-error" role="alert">{error}</p> : null}
          <MatchWeightsEditor
            initialWeights={override || employerDefault || CODE_FALLBACK_WEIGHTS}
            bounds={bounds}
            onSave={save}
            onReset={override ? removeOverride : undefined}
            resetLabel="Remove override (use my default)"
            busy={busy}
          />
          <p className="jmw-hint">Weights are saved to the job right away, not with "Update Job". The total must be 100%.</p>
        </>
      )}
    </div>
  );
}

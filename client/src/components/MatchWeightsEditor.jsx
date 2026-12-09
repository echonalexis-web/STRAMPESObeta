import { useEffect, useState } from "react";
import {
  DIMENSION_ORDER,
  DIMENSION_LABELS,
  CODE_FALLBACK_WEIGHTS,
  PESO_RECOMMENDED_PRESET,
} from "../utils/qualifications";
import "../styles/match-weights-editor.css";

// Clamped view of a draft against the (possibly still-loading) bounds — see
// the note inside the component for why clamping is display-side only.
const clampWeights = (draft, bounds) => {
  const out = {};
  DIMENSION_ORDER.forEach((key) => {
    const b = bounds?.[key] || { min: 0, max: 100 };
    out[key] = Math.min(b.max, Math.max(b.min, Number(draft[key]) || 0));
  });
  return out;
};

// One criterion row: slider + exact-value number input. The input keeps its
// own text buffer while focused so typing "10" isn't clamped to a bound's
// minimum after the first keystroke; the buffer clears on blur/slider drag
// and the row falls back to the (clamped) draft value.
function WeightRow({ dimKey, bound, bounded, value, busy, onChange }) {
  const [text, setText] = useState(null);
  const label = DIMENSION_LABELS[dimKey];

  const handleText = (e) => {
    const raw = e.target.value;
    setText(raw);
    if (raw === "") return;
    const n = Number(raw);
    if (Number.isFinite(n)) onChange(Math.min(100, Math.max(0, Math.round(n))));
  };

  return (
    <div className="mwe-row">
      <span className="mwe-label">{label}</span>
      <input
        type="range"
        className="mwe-slider"
        min={bound.min}
        max={bound.max}
        value={value}
        disabled={busy}
        onChange={(e) => {
          setText(null);
          onChange(Number(e.target.value));
        }}
        aria-label={`${label} weight`}
        title={bounded ? `Allowed range: ${bound.min}%–${bound.max}%` : undefined}
      />
      <span className="mwe-value">
        <input
          type="number"
          className="mwe-number"
          inputMode="numeric"
          min={bound.min}
          max={bound.max}
          step={1}
          value={text ?? value}
          disabled={busy}
          onChange={handleText}
          onBlur={() => setText(null)}
          aria-label={`${label} weight percent`}
        />
        <span className="mwe-pct" aria-hidden="true">%</span>
      </span>
    </div>
  );
}

/**
 * Shared ten-slider job-matching weight editor (§C.1) — used by the
 * employer's "Matching Preferences" tab, the per-vacancy override panel on
 * the job posting form, and the admin platform-default panel. Each surface
 * owns its own fetch/save; this component is purely the editing UI plus the
 * sum-to-100 validation every surface needs identically.
 *
 * NOTE: the server endpoints this calls out to (via each surface's onSave/
 * onReset) do not exist yet as of this component's authoring — see
 * markdowns/MATCH_WEIGHTS_BACKEND_HANDOFF.md for the exact contract this UI
 * was built against. Until that ships, Save/Reset will surface a network
 * error from the parent's onSave/onReset handler; the editing UI itself
 * (sliders, running total, presets) works fully offline.
 *
 * props:
 *   initialWeights  WeightsMap (10 keys, integers 0-100) to start the draft
 *                   from — e.g. the employer's saved profile, or the
 *                   platform default when they have none yet.
 *   bounds          BoundsMap (10 keys, {min,max}) clamping each slider, or
 *                   null while still loading (sliders fall back to 0-100).
 *   onSave          async (weights) => void. Only called when the draft
 *                   sums to exactly 100.
 *   onReset         async () => void, or omit to hide the reset button
 *                   entirely (the platform-default panel has nothing to
 *                   reset to).
 *   resetLabel      text for the reset button.
 *   busy            disables every control while a save/reset is in flight.
 *   showPreset      hide the "PESO recommended" preset button where it
 *                   doesn't make sense (e.g. the bounds editor, which isn't
 *                   a weights editor at all and doesn't use this component).
 *   onDraftChange   optional (weights) => void, called with the clamped
 *                   draft whenever it changes (purely for live previews).
 *   hideSave        hide the Save button — for a parent that saves the draft
 *                   itself (e.g. a not-yet-posted job whose weights are
 *                   saved right after the job is created, via onDraftChange).
 */
export default function MatchWeightsEditor({
  initialWeights,
  bounds,
  onSave,
  onReset,
  resetLabel = "Reset to platform default",
  busy = false,
  showPreset = true,
  onDraftChange,
  hideSave = false,
}) {
  const [draft, setDraft] = useState(() => ({ ...CODE_FALLBACK_WEIGHTS, ...initialWeights }));

  // A new initialWeights reference (the fetch resolving, or the parent
  // switching which job's override is being edited) means a fresh edit
  // session — the draft is reseeded outright, not merged with whatever was
  // on screen before. Done during render (React's documented pattern for
  // "adjusting state when a prop changes"), not in an effect: an effect
  // here would commit the stale draft for one extra paint before correcting
  // itself on the next render.
  const [seededFrom, setSeededFrom] = useState(initialWeights);
  if (initialWeights !== seededFrom) {
    setSeededFrom(initialWeights);
    setDraft({ ...CODE_FALLBACK_WEIGHTS, ...initialWeights });
  }

  const setValue = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }));
  const applyPreset = () => setDraft({ ...PESO_RECOMMENDED_PRESET });

  // Bounds can load (or tighten) after a value was already set — clamp for
  // *display* (and for what Save actually sends) rather than writing the
  // correction back into `draft` via a second state update. Everything
  // downstream (the total, each slider, the saved payload) reads from this
  // single clamped view, so what the user sees is always what gets summed
  // and saved. Self-corrects the moment the user touches that slider either
  // way, and the server re-validates bounds independently regardless.
  const displayWeights = clampWeights(draft, bounds);
  const total = DIMENSION_ORDER.reduce((sum, key) => sum + displayWeights[key], 0);
  const isValid = total === 100;

  // Optional live mirror of the clamped draft for a parent-side preview
  // (the employer's "Your ideal candidate" card). Read-only: the parent never
  // writes back, and callers that omit the prop are unaffected.
  useEffect(() => {
    if (onDraftChange) onDraftChange(clampWeights(draft, bounds));
  }, [draft, bounds, onDraftChange]);

  return (
    <div className="match-weights-editor">
      <div className="mwe-rows">
        {DIMENSION_ORDER.map((key) => {
          const b = bounds?.[key] || { min: 0, max: 100 };
          return (
            <WeightRow
              key={key}
              dimKey={key}
              bound={b}
              bounded={Boolean(bounds)}
              value={displayWeights[key]}
              busy={busy}
              onChange={(v) => setValue(key, v)}
            />
          );
        })}
      </div>

      <div className={`mwe-total ${isValid ? "is-valid" : "is-invalid"}`}>
        Total: {total}%{" "}
        {isValid
          ? "✓"
          : total < 100
            ? `— ${100 - total}% left to assign (must equal 100%)`
            : `— ${total - 100}% over (must equal 100%)`}
      </div>

      <div className="mwe-actions">
        {showPreset && (
          <button
            type="button"
            className="mwe-btn mwe-btn--ghost"
            onClick={applyPreset}
            disabled={busy}
            title="Skills 35% · Education 20% · Experience 20% · Location 15% · Certifications 10% — the other five dimensions are set to 0%"
          >
            Load PESO-recommended preset
          </button>
        )}
        {onReset && (
          <button
            type="button"
            className="mwe-btn mwe-btn--ghost"
            onClick={onReset}
            disabled={busy}
          >
            {resetLabel}
          </button>
        )}
        {!hideSave && (
          <button
            type="button"
            className="mwe-btn mwe-btn--primary"
            onClick={() => onSave(displayWeights)}
            disabled={!isValid || busy}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        )}
      </div>
    </div>
  );
}

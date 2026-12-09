import { useMemo, useState } from "react";
import BottomSheet from "./BottomSheet";
import { alphabetize } from "../utils/alphabetize";
import "../styles/skillPickerSheet.css";

const MAX_SHOWN = 100;
const keyOf = (value) => String(value || "").trim().toLowerCase();

// Pick several items from a long list on a phone, in a bottom sheet. Reusable for any section of the
// qualifications form (skills now; TESDA and clearances can adopt it).
//   items:   [{ type, value, hint? }]  the list to pick from (hint = its category, used for group headings)
//   current: [{ type, value }]          what the form already holds in this section (pre-checked)
//   max:     the most items the section can hold (unchecked rows lock once it is reached)
//   customType: the type a typed-in item gets
//   onApply({ toAdd, toRemove })       called by Done; closing any other way applies nothing
export default function SkillPickerSheet({ title, items, current, max = Infinity, customType = "skill", searchLabel = "Search skills", noun = "skill", onApply, onClose }) {
  const [query, setQuery] = useState("");
  // The draft: value key -> item. Starts from what the form already holds.
  const [draft, setDraft] = useState(() => new Map(current.map((item) => [keyOf(item.value), item])));

  const text = query.trim();
  const lowered = text.toLowerCase();

  // The master list, plus items the form holds that are not in it (earlier custom entries), so they can be unchecked.
  const all = useMemo(() => {
    const known = new Set(items.map((item) => keyOf(item.value)));
    const extras = current.filter((item) => !known.has(keyOf(item.value))).map((item) => ({ ...item, hint: "Your own" }));
    const customs = [...draft.values()].filter((item) => !known.has(keyOf(item.value)) && !extras.some((e) => keyOf(e.value) === keyOf(item.value))).map((item) => ({ ...item, hint: "Your own" }));
    return [...items, ...extras, ...customs];
  }, [items, current, draft]);

  const matches = useMemo(() => {
    const found = lowered ? all.filter((item) => item.value.toLowerCase().includes(lowered)) : all;
    return alphabetize(found, (item) => item.value);
  }, [all, lowered]);
  const shown = matches.slice(0, MAX_SHOWN);

  // Group headings, in the order the categories first appear.
  const groups = useMemo(() => {
    const order = [];
    const byHint = new Map();
    shown.forEach((item) => {
      const hint = item.hint || "";
      if (!byHint.has(hint)) {
        byHint.set(hint, []);
        order.push(hint);
      }
      byHint.get(hint).push(item);
    });
    return order.map((hint) => ({ hint, rows: byHint.get(hint) }));
  }, [shown]);

  const exact = text && all.some((item) => keyOf(item.value) === lowered);
  const canAddCustom = Boolean(text) && !exact;
  const atMax = draft.size >= max;

  const toggle = (item) =>
    setDraft((prev) => {
      const next = new Map(prev);
      const key = keyOf(item.value);
      if (next.has(key)) next.delete(key);
      else next.set(key, item);
      return next;
    });
  const addCustom = () => {
    if (!canAddCustom || atMax) return;
    setDraft((prev) => new Map(prev).set(lowered, { type: customType, value: text }));
    setQuery("");
  };

  // Enter: text that is not in the list becomes a custom item (its row is the first one shown); otherwise it
  // ticks or unticks the top match.
  const onSearchKeyDown = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (canAddCustom) return addCustom();
    const top = matches[0];
    if (top && (draft.has(keyOf(top.value)) || !atMax)) toggle(top);
  };

  const done = () => {
    const held = new Set(current.map((item) => keyOf(item.value)));
    const toAdd = [...draft.values()].filter((item) => !held.has(keyOf(item.value)));
    const toRemove = current.filter((item) => !draft.has(keyOf(item.value)));
    onApply({ toAdd, toRemove });
    onClose();
  };

  return (
    <BottomSheet
      title={title}
      closeLabel="Close"
      onClose={onClose}
      className="sps"
      bodyClassName="sps__body"
      footer={
        <div className="sps__footer">
          <span className="sps__count" aria-live="polite">{draft.size} selected</span>
          <button type="button" className="sps__done" onClick={done}>Done</button>
        </div>
      }
    >
      <div className="sps__search">
        <input
          type="search"
          className="sps__input"
          value={query}
          placeholder={searchLabel}
          aria-label={searchLabel}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onSearchKeyDown}
        />
      </div>

      <div className="sps__list">
        {canAddCustom ? (
          <button type="button" className="sps__custom" onClick={addCustom} disabled={atMax}>
            + Add &ldquo;{text}&rdquo; as a custom {noun}
          </button>
        ) : null}

        {groups.length === 0 ? <p className="sps__empty">No matching {noun}s</p> : null}

        {groups.map(({ hint, rows }) => (
          <div key={hint || "all"} role="group" aria-label={hint || undefined}>
            {hint ? <h3 className="sps__group">{hint}</h3> : null}
            {rows.map((item) => {
              const checked = draft.has(keyOf(item.value));
              return (
                <label key={`${hint}-${item.value}`} className="sps__row">
                  <input type="checkbox" checked={checked} disabled={!checked && atMax} onChange={() => toggle(item)} />
                  <span>{item.value}</span>
                </label>
              );
            })}
          </div>
        ))}

        {matches.length > MAX_SHOWN ? <p className="sps__hint">Showing the first {MAX_SHOWN}. Type to narrow down.</p> : null}
        {atMax ? <p className="sps__hint">You have reached the limit of {max}.</p> : null}
      </div>
    </BottomSheet>
  );
}

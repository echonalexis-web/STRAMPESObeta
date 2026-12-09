import { useEffect, useId, useMemo, useRef, useState } from "react";
import { alphabetize } from "../utils/alphabetize";
import PropTypes from "prop-types";
import { FaChevronDown, FaPlus } from "react-icons/fa";

const MAX_SHOWN = 40;
const ADD_ID = "__add__";

/**
 * Search-and-pick box for one qualification section. Type to filter the list, tick the items
 * you want (the list stays open while you pick), or press Enter on text that is not in the
 * list to add it as your own. Controlled: the parent says which items are already chosen.
 *
 * items: [{ type, value, hint? }]   chosen(item) -> boolean   blocked(item) -> boolean
 * onToggle(item): add or remove a listed item     onAddCustom(text): add typed text
 */
export default function QualificationPicker({
  items,
  chosen,
  blocked = () => false,
  onToggle,
  onAddCustom,
  placeholder,
  ariaLabel,
  disabled = false,
}) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const text = query.trim();
  const lowered = text.toLowerCase();
  const matches = useMemo(
    () => {
      const sorted = alphabetize(items, (item) => item.value);
      return lowered ? sorted.filter((item) => item.value.toLowerCase().includes(lowered)) : sorted;
    },
    [items, lowered]
  );
  const shown = matches.slice(0, MAX_SHOWN);
  const exact = text && items.some((item) => item.value.toLowerCase() === lowered);
  const canAddCustom = Boolean(text) && !exact;
  // The "Add ..." row comes first when the typed text is not already in the list.
  const rows = canAddCustom ? [{ id: ADD_ID, custom: true, value: text }, ...shown] : shown;
  const optionId = (index) => `${baseId}-opt-${index}`;

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("touchstart", outside);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("touchstart", outside);
    };
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  const pick = (row) => {
    if (!row) return;
    if (row.custom) {
      onAddCustom(row.value);
      setQuery("");
      setActive(0);
      return;
    }
    if (blocked(row) && !chosen(row)) return;
    onToggle(row);
  };

  const onKeyDown = (event) => {
    if (disabled) return;
    const last = rows.length - 1;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(last, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.max(0, i - 1));
    } else if (event.key === "Home" && open && rows.length) {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End" && open && rows.length) {
      event.preventDefault();
      setActive(last);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (open && rows[active]) pick(rows[active]);
      else if (canAddCustom) pick({ custom: true, value: text });
      else setOpen(true);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="qp" ref={rootRef}>
      <div className={`qp__field ${open ? "is-open" : ""}`}>
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          className="qp__input"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && rows.length ? optionId(active) : undefined}
          autoComplete="off"
          value={query}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className="qp__toggle"
          tabIndex={-1}
          aria-label={open ? "Close the list" : "Open the list"}
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setOpen((value) => !value);
            inputRef.current?.focus();
          }}
        >
          <FaChevronDown aria-hidden="true" />
        </button>
      </div>

      {open && (
        <ul id={listId} ref={listRef} role="listbox" aria-multiselectable="true" aria-label={ariaLabel} className="qp__menu">
          {rows.length === 0 && <li className="qp__empty" role="presentation">Nothing matches. Keep typing to add your own.</li>}
          {rows.map((row, index) => {
            const isCustom = Boolean(row.custom);
            const isChosen = !isCustom && chosen(row);
            const isBlocked = !isCustom && !isChosen && blocked(row);
            return (
              <li
                key={isCustom ? ADD_ID : `${row.type}-${row.value}`}
                id={optionId(index)}
                role="option"
                aria-selected={isChosen}
                aria-disabled={isBlocked || undefined}
                data-index={index}
                className={`qp__option ${index === active ? "is-active" : ""} ${isChosen ? "is-chosen" : ""} ${isBlocked ? "is-blocked" : ""} ${isCustom ? "is-custom" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(row)}
              >
                {isCustom ? (
                  <>
                    <FaPlus className="qp__plus" aria-hidden="true" />
                    <span>Add &ldquo;{row.value}&rdquo;</span>
                  </>
                ) : (
                  <>
                    <span className="qp__check" aria-hidden="true">{isChosen ? "✓" : ""}</span>
                    <span className="qp__label">{row.value}</span>
                    {row.hint && <span className="qp__hint">{row.hint}</span>}
                  </>
                )}
              </li>
            );
          })}
          {matches.length > shown.length && (
            <li className="qp__more" role="presentation">Showing {shown.length} of {matches.length}. Type to narrow the list.</li>
          )}
        </ul>
      )}
    </div>
  );
}

QualificationPicker.propTypes = {
  items: PropTypes.arrayOf(PropTypes.shape({ type: PropTypes.string, value: PropTypes.string.isRequired, hint: PropTypes.string })).isRequired,
  chosen: PropTypes.func.isRequired,
  blocked: PropTypes.func,
  onToggle: PropTypes.func.isRequired,
  onAddCustom: PropTypes.func.isRequired,
  placeholder: PropTypes.string,
  ariaLabel: PropTypes.string.isRequired,
  disabled: PropTypes.bool,
};

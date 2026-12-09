import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { FaChevronDown } from "react-icons/fa";
import "../styles/multi-select-dropdown.css";

const ROW_HEIGHT = 44;
const MENU_MAX_HEIGHT = 240;

/**
 * Multi-select dropdown. The trigger shows the placeholder, the one chosen name,
 * or "N selected". The menu stays open while picking; Esc or a click outside closes it.
 * Controlled: `selected` is an array of option values and `onToggle(value)` flips one.
 *
 * `variant` ("profile" | "onboarding" | "pj" for the Post Job form) only picks which form's input look the trigger copies.
 */
export default function MultiSelectDropdown({
  id,
  options,
  selected,
  onToggle,
  placeholder = "Select",
  ariaLabel,
  labelledBy,
  disabled = false,
  variant = "profile",
}) {
  const autoId = useId();
  const baseId = id || `msd-${autoId}`;
  const listId = `${baseId}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [flipUp, setFlipUp] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const listRef = useRef(null);

  const chosen = useMemo(() => options.filter((option) => selected.includes(option.value)), [options, selected]);
  const summary = chosen.length === 0 ? placeholder : chosen.length === 1 ? chosen[0].label : `${chosen.length} selected`;

  const close = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  // Close on a click or tap outside.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  // Keep the highlighted row in view.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  const openMenu = (index = 0) => {
    // Flip the menu above the trigger when it would run off the bottom of the viewport.
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const needed = Math.min(options.length * ROW_HEIGHT + 8, MENU_MAX_HEIGHT);
      const below = window.innerHeight - rect.bottom;
      setFlipUp(below < needed && rect.top > below);
    }
    setActive(Math.max(0, Math.min(options.length - 1, index)));
    setOpen(true);
  };

  const onKeyDown = (event) => {
    if (disabled) return;
    const last = options.length - 1;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) openMenu(chosen.length ? options.findIndex((o) => o.value === chosen[0].value) : 0);
        else setActive((i) => Math.min(last, i + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (!open) openMenu(last);
        else setActive((i) => Math.max(0, i - 1));
        break;
      case "Home":
        if (open) { event.preventDefault(); setActive(0); }
        break;
      case "End":
        if (open) { event.preventDefault(); setActive(last); }
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (!open) openMenu(0);
        else if (options[active]) onToggle(options[active].value);
        break;
      case "Escape":
        if (open) { event.preventDefault(); event.stopPropagation(); close(true); }
        break;
      case "Tab":
        if (open) setOpen(false);
        break;
      default:
    }
  };

  const optionId = (index) => `${baseId}-opt-${index}`;

  return (
    <div className={`msd msd--${variant} ${open ? "is-open" : ""}`} ref={rootRef}>
      <button
        type="button"
        id={baseId}
        ref={triggerRef}
        className={`msd__trigger ${chosen.length ? "" : "is-empty"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu(0))}
        onKeyDown={onKeyDown}
      >
        <span className="msd__summary">{summary}</span>
        <FaChevronDown className="msd__chevron" aria-hidden="true" />
      </button>
      {open && (
        <ul
          id={listId}
          ref={listRef}
          role="listbox"
          aria-multiselectable="true"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabel ? undefined : labelledBy}
          className={`msd__menu ${flipUp ? "is-up" : ""}`}
          style={{ maxHeight: MENU_MAX_HEIGHT }}
        >
          {options.map((option, index) => {
            const isSelected = selected.includes(option.value);
            return (
              <li
                key={option.value}
                id={optionId(index)}
                role="option"
                aria-selected={isSelected}
                data-index={index}
                className={`msd__option ${index === active ? "is-active" : ""} ${isSelected ? "is-selected" : ""}`}
                style={{ minHeight: ROW_HEIGHT }}
                // mouse down keeps focus on the trigger so the keyboard keeps working
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => onToggle(option.value)}
              >
                <span className="msd__check" aria-hidden="true">{isSelected ? "✓" : ""}</span>
                <span>{option.label}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

MultiSelectDropdown.propTypes = {
  id: PropTypes.string,
  options: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string.isRequired, label: PropTypes.string.isRequired })).isRequired,
  selected: PropTypes.arrayOf(PropTypes.string).isRequired,
  onToggle: PropTypes.func.isRequired,
  placeholder: PropTypes.string,
  ariaLabel: PropTypes.string,
  labelledBy: PropTypes.string,
  disabled: PropTypes.bool,
  variant: PropTypes.oneOf(["profile", "onboarding", "pj"]),
};

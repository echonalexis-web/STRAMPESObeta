import "../styles/preference-pills.css";

// A multi-select group of toggle pills (job types, work setup) inside a
// fieldset with a legend. Shared by onboarding and Edit profile so both show
// the same options and behave the same. The host page keeps its own pill
// styles through the class props.
//
// @param {string[]} props.options   values, in display order
// @param {string[]} props.selected  currently chosen values
// @param {(value: string) => void} props.onToggle
// @param {(value: string) => string} [props.labelFor] display text for a value
export default function PreferencePills({
  legend,
  options,
  selected,
  onToggle,
  labelFor = (v) => v,
  disabled = false,
  className = "",
  legendClassName = "",
  rowClassName = "pill-row",
  pillClassName = "pill-btn",
}) {
  return (
    <fieldset className={`pp ${className}`.trim()}>
      <legend className={legendClassName}>{legend}</legend>
      <div className={rowClassName}>
        {options.map((value) => {
          const on = selected.includes(value);
          return (
            <button
              key={value}
              type="button"
              className={`${pillClassName} pp-pill${on ? " active" : ""}`}
              aria-pressed={on}
              onClick={() => onToggle(value)}
              disabled={disabled}
            >
              {labelFor(value)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

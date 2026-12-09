import { useState } from "react";
import PropTypes from "prop-types";
import DurationField from "../forms/DurationField";
import { parseDuration, serializeDuration } from "../../utils/duration";
import { NsrpFieldset, NsrpTextField } from "./shared";
import { useNsrpT } from "./helpers";

// Yes / No radios. `value` is true, false, or null/undefined while unanswered.
function YesNo({ name, legend, value, onChange, error, disabled, t }) {
  return (
    <NsrpFieldset id={name} legend={legend} error={error} className="nsrp-yesno">
      <div className="nsrp-options nsrp-options--inline">
        {[
          [true, t("nsrp.yes")],
          [false, t("nsrp.no")],
        ].map(([answer, label]) => (
          <label key={label} className="nsrp-check">
            <input
              type="radio"
              name={name}
              id={`${name}-${answer ? "yes" : "no"}`}
              checked={value === answer}
              disabled={disabled}
              onChange={() => onChange(answer)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </NsrpFieldset>
  );
}

YesNo.propTypes = {
  name: PropTypes.string.isRequired,
  legend: PropTypes.node,
  value: PropTypes.bool,
  onChange: PropTypes.func.isRequired,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  disabled: PropTypes.bool,
  t: PropTypes.func.isRequired,
};

const NO_DURATION = { value: "", unit: "months" };

// Rev 3: "Are you actively looking for work? (how long)" and "Are you willing to
// work immediately? (if no, when)". The two questions sit side by side. Under them:
//   actively looking = Yes  -> "How long have you been looking?" (number + Days / Months / Years)
//   willing immediately = No -> "When will you be available?" (text)
// Each follow-up is cleared when its answer changes away from the one that needs it.
//
// lookingDuration stays a STRING in the form and on the server ("3 months"). The field shows it
// through parseDuration and writes it back with serializeDuration. An old free-text value that
// cannot be read leaves the number empty, is shown as a hint, and is kept until a number is typed.
//
// value: { activelyLookingForWork: boolean|null, lookingDuration: string,
//          willingToWorkImmediately: boolean|null, availableWhen: string }
export default function ActivelyLookingFields({ value, onChange, errors, t: tProp, disabled = false }) {
  const t = useNsrpT(tProp);
  const current = {
    activelyLookingForWork: typeof value?.activelyLookingForWork === "boolean" ? value.activelyLookingForWork : null,
    lookingDuration: value?.lookingDuration || "",
    willingToWorkImmediately: typeof value?.willingToWorkImmediately === "boolean" ? value.willingToWorkImmediately : null,
    availableWhen: value?.availableWhen || "",
  };
  const patch = (changes) => onChange({ ...current, ...changes });

  // The number box and the unit are kept here so a unit picked before a number is not lost
  // (an empty number serializes to ""). A new string from outside (draft, reset) is re-read.
  const [duration, setDuration] = useState(() => parseDuration(current.lookingDuration) || NO_DURATION);
  const [seenText, setSeenText] = useState(current.lookingDuration);
  if (current.lookingDuration !== seenText) {
    setSeenText(current.lookingDuration);
    if (serializeDuration(duration) !== current.lookingDuration) {
      const parsed = parseDuration(current.lookingDuration);
      if (parsed) setDuration(parsed);
      else if (!current.lookingDuration) setDuration({ value: "", unit: duration.unit });
    }
  }

  const legacyText = current.lookingDuration && !parseDuration(current.lookingDuration) ? current.lookingDuration : "";

  const changeDuration = (next) => {
    setDuration(next);
    const text = serializeDuration(next);
    // A legacy text is only replaced once there is a number to replace it with.
    if (text || !legacyText) patch({ lookingDuration: text });
  };

  const answerActive = (answer) => {
    if (!answer) setDuration(NO_DURATION);
    patch({ activelyLookingForWork: answer, ...(answer ? {} : { lookingDuration: "" }) });
  };

  return (
    <div className="nsrp-looking">
      <div className="nsrp-looking__row">
        <YesNo
          name="activelyLookingForWork"
          legend={t("nsrp.looking.activeLegend")}
          value={current.activelyLookingForWork}
          onChange={answerActive}
          error={errors?.activelyLookingForWork}
          disabled={disabled}
          t={t}
        />
        <YesNo
          name="willingToWorkImmediately"
          legend={t("nsrp.looking.immediateLegend")}
          value={current.willingToWorkImmediately}
          onChange={(answer) => patch({ willingToWorkImmediately: answer, ...(answer ? { availableWhen: "" } : {}) })}
          error={errors?.willingToWorkImmediately}
          disabled={disabled}
          t={t}
        />
      </div>
      {current.activelyLookingForWork === true || current.willingToWorkImmediately === false ? (
        <div className="nsrp-looking__followups">
          {current.activelyLookingForWork === true ? (
            <DurationField
              id="lookingDuration"
              label={t("nsrp.looking.durationLabel")}
              value={duration}
              onChange={changeDuration}
              error={errors?.lookingDuration}
              legacyText={legacyText}
              required
              disabled={disabled}
            />
          ) : null}
          {current.willingToWorkImmediately === false ? (
            <NsrpTextField
              name="availableWhen"
              label={t("nsrp.looking.availableWhen")}
              value={current.availableWhen}
              onChange={(text) => patch({ availableWhen: text })}
              error={errors?.availableWhen}
              disabled={disabled}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

ActivelyLookingFields.propTypes = {
  value: PropTypes.shape({
    activelyLookingForWork: PropTypes.bool,
    lookingDuration: PropTypes.string,
    willingToWorkImmediately: PropTypes.bool,
    availableWhen: PropTypes.string,
  }),
  onChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
  t: PropTypes.func,
  disabled: PropTypes.bool,
};

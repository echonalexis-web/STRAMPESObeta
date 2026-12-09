import PropTypes from "prop-types";
import { DIALECTS } from "../../constants/nsrpOptions";
import { hasOthers, listOf, toggleIn, useNsrpT } from "./helpers";
import { NsrpCheckboxList, NsrpFieldset, NsrpTextField } from "./shared";

// Rev 3 V. Dialects spoken. "Others" opens a text box; unticking it clears the text.
//
// value: { dialects: string[], dialectOther: string }
export default function DialectsSpoken({ value, onChange, errors, t: tProp, disabled = false }) {
  const t = useNsrpT(tProp);
  const dialects = listOf(value?.dialects);
  const other = value?.dialectOther || "";

  const toggle = (option) => {
    const next = toggleIn(dialects, option);
    onChange({ dialects: next, dialectOther: hasOthers(next) ? other : "" });
  };

  return (
    <NsrpFieldset id="dialects" legend={t("nsrp.dialects.legend")} error={errors?.dialects}>
      <NsrpCheckboxList
        name="dialects"
        options={DIALECTS}
        selected={dialects}
        onToggle={toggle}
        isDisabled={() => disabled}
      />
      {hasOthers(dialects) ? (
        <NsrpTextField
          name="dialectOther"
          label={t("nsrp.dialects.otherLabel")}
          value={other}
          onChange={(text) => onChange({ dialects, dialectOther: text })}
          error={errors?.dialectOther}
          disabled={disabled}
        />
      ) : null}
    </NsrpFieldset>
  );
}

DialectsSpoken.propTypes = {
  value: PropTypes.shape({
    dialects: PropTypes.arrayOf(PropTypes.string),
    dialectOther: PropTypes.string,
  }),
  onChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
  t: PropTypes.func,
  disabled: PropTypes.bool,
};

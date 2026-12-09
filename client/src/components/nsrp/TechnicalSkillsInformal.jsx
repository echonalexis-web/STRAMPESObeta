import { useState } from "react";
import PropTypes from "prop-types";
import { OTHERS } from "../../constants/nsrpOptions";
import { nsrpOptionsFor } from "../../utils/skillCatalog";
import { makeError } from "../../utils/formErrors";
import ChipSelect from "../forms/ChipSelect";
import { hasOthers, listOf, useNsrpT } from "./helpers";
import { NsrpTextField } from "./shared";

// Rev 3 IX. Technical skills acquired without formal training. A foldable ChipSelect with no
// limit: folded by default, open when something is already saved. "Others" opens a text box
// under the pills (it stays visible while the section is folded); unticking "Others" clears its
// text. The text is required while "Others" is chosen: it is checked when the box loses focus
// and again by the page on Next.
//
// value: { technicalSkillsInformal: string[], technicalSkillsOther: string }
// The options come from the shared skills catalog; "Others" stays the form's own last option. The saved value is
// the form's wording; the pill shows the catalog label (see TwentyFirstCenturySkills).
const CATALOG_OPTIONS = nsrpOptionsFor("technicalInformal");
const OPTION_VALUES = [...CATALOG_OPTIONS.map((option) => option.value), OTHERS];
const LABELS = Object.fromEntries(CATALOG_OPTIONS.map((option) => [option.value, option.label]));
const labelFor = (value) => LABELS[value] || value;

export default function TechnicalSkillsInformal({ value, onChange, errors, t: tProp, disabled = false }) {
  const t = useNsrpT(tProp);
  const skills = listOf(value?.technicalSkillsInformal);
  const other = value?.technicalSkillsOther || "";
  const showOther = hasOthers(skills);
  const [otherTouched, setOtherTouched] = useState(false);
  // `pinned` is null until the person does something here. Until then the section follows what is saved
  // (Edit profile loads the profile after the first render): open when something is chosen, folded when not.
  const [pinned, setPinned] = useState(null);
  const expanded = pinned ?? skills.length > 0;

  const change = (next) => {
    setPinned((current) => current ?? expanded);
    if (!hasOthers(next)) setOtherTouched(false);
    onChange({
      technicalSkillsInformal: next,
      technicalSkillsOther: hasOthers(next) ? other : "",
    });
  };

  const otherError =
    errors?.technicalSkillsOther || (otherTouched && showOther && !other.trim() ? makeError("wizardErrors.technicalSkillsOther") : undefined);

  return (
    <ChipSelect
      id="technicalSkillsInformal"
      title={t("nsrp.technical.legend")}
      helperText={t("nsrp.technical.helper")}
      options={OPTION_VALUES}
      labelFor={labelFor}
      selected={skills}
      onChange={change}
      badgeFormat="selected"
      disabled={disabled}
      expanded={expanded}
      onExpandedChange={setPinned}
      error={errors?.technicalSkillsInformal}
    >
      {showOther ? (
        <NsrpTextField
          name="technicalSkillsOther"
          label={t("nsrp.technical.otherLabel", { option: OTHERS })}
          value={other}
          onChange={(text) => {
            setOtherTouched(false);
            onChange({ technicalSkillsInformal: skills, technicalSkillsOther: text });
          }}
          onBlur={() => setOtherTouched(true)}
          error={otherError}
          disabled={disabled}
          required
        />
      ) : null}
    </ChipSelect>
  );
}

TechnicalSkillsInformal.propTypes = {
  value: PropTypes.shape({
    technicalSkillsInformal: PropTypes.arrayOf(PropTypes.string),
    technicalSkillsOther: PropTypes.string,
  }),
  onChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
  t: PropTypes.func,
  disabled: PropTypes.bool,
};

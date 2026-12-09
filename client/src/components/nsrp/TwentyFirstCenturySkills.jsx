import { useState } from "react";
import PropTypes from "prop-types";
import { TWENTY_FIRST_CENTURY_SKILLS_REQUIRED } from "../../constants/nsrpOptions";
import { nsrpOptionsFor } from "../../utils/skillCatalog";
import ChipSelect from "../forms/ChipSelect";
import { listOf, useNsrpT } from "./helpers";

// Rev 3 VII. 21st Century Skills: the person picks exactly five. The section is a
// foldable ChipSelect: open (all options as pills) until five are chosen, then it folds
// once into removable chips unless the person already used the header. At five the other
// pills are disabled; deselecting one frees them again.
//
// value: string[]  (values of TWENTY_FIRST_CENTURY_SKILLS, in the order picked; any saved
//   value that is no longer an option still shows as a chip and can be removed)
// `required` only adds the marker: the page decides whether none is acceptable (Edit profile).
// The options come from the shared skills catalog (the same skills the employer picks from). The saved value is
// still the form's own wording (what the server accepts and the PDF prints); the pill shows the catalog label.
const OPTIONS = nsrpOptionsFor("twentyFirstCentury");
const OPTION_VALUES = OPTIONS.map((option) => option.value);
const LABELS = Object.fromEntries(OPTIONS.map((option) => [option.value, option.label]));
const labelFor = (value) => LABELS[value] || value;

export default function TwentyFirstCenturySkills({ value, onChange, errors, t: tProp, disabled = false, required = false }) {
  const t = useNsrpT(tProp);
  const chosen = listOf(value);
  const error = errors?.twentyFirstCenturySkills;
  // `pinned` is null until the person does something here. Until then the section follows what is saved
  // (Edit profile loads the profile after the first render): open while fewer than five, folded at five.
  const [pinned, setPinned] = useState(null);
  const expanded = pinned ?? chosen.length < TWENTY_FIRST_CENTURY_SKILLS_REQUIRED;

  // A new error (Next pressed with fewer than five) opens a folded section so the pills are in reach.
  const [seenError, setSeenError] = useState(error);
  if (error !== seenError) {
    setSeenError(error);
    if (error) setPinned(true);
  }

  return (
    <ChipSelect
      id="twentyFirstCenturySkills"
      title={t("nsrp.skills21.legend")}
      helperText={t("nsrp.skills21.helper", { count: TWENTY_FIRST_CENTURY_SKILLS_REQUIRED })}
      options={OPTION_VALUES}
      labelFor={labelFor}
      selected={chosen}
      onChange={(next) => {
        setPinned((current) => current ?? expanded);
        onChange(next);
      }}
      max={TWENTY_FIRST_CENTURY_SKILLS_REQUIRED}
      min={TWENTY_FIRST_CENTURY_SKILLS_REQUIRED}
      badgeFormat="of"
      required={required}
      disabled={disabled}
      autoCollapseWhenMet
      expanded={expanded}
      onExpandedChange={setPinned}
      maxReachedHint={t("nsrp.skills21.maxHint", { count: TWENTY_FIRST_CENTURY_SKILLS_REQUIRED })}
      error={error}
    />
  );
}

TwentyFirstCenturySkills.propTypes = {
  value: PropTypes.arrayOf(PropTypes.string),
  onChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
  t: PropTypes.func,
  disabled: PropTypes.bool,
  required: PropTypes.bool,
};

import PropTypes from "prop-types";
import { LANGUAGE_TESTS } from "../../constants/nsrpOptions";
import { hasOthers, listOf, toggleIn, useNsrpT } from "./helpers";
import { NsrpCheckboxList, NsrpFieldset, NsrpTextField } from "./shared";
import DateField from "../forms/DateField";

// Rev 3 V. Language test certificates (IELTS, TOEFL, ...) with their validity date. "Others" opens a
// label box; unticking it clears the label. The validity date is only shown while at least one test is
// ticked, and it is cleared when the last test is unticked (no validity is saved without a test).
// Spoken languages and dialects are not asked here: Work Background is the one place for them.
//
// value: { tests: string[], othersLabel: string, validityDate: string }  (validityDate is YYYY-MM-DD)
export default function LanguageCertifications({ value, onChange, errors, t: tProp, disabled = false }) {
  const t = useNsrpT(tProp);
  const tests = listOf(value?.tests);
  const othersLabel = value?.othersLabel || "";
  const validityDate = value?.validityDate || "";

  const toggle = (option) => {
    const next = toggleIn(tests, option);
    onChange({ tests: next, othersLabel: hasOthers(next) ? othersLabel : "", validityDate: next.length > 0 ? validityDate : "" });
  };

  return (
    <NsrpFieldset id="languageCertifications" legend={t("nsrp.language.legend")} hint={t("nsrp.language.hint")} error={errors?.languageCertifications}>
      <NsrpCheckboxList
        name="languageTests"
        options={LANGUAGE_TESTS}
        selected={tests}
        onToggle={toggle}
        isDisabled={() => disabled}
      />
      {hasOthers(tests) ? (
        <NsrpTextField
          name="languageOthersLabel"
          label={t("nsrp.language.othersLabel")}
          value={othersLabel}
          onChange={(text) => onChange({ tests, othersLabel: text, validityDate })}
          error={errors?.languageOthersLabel}
          disabled={disabled}
        />
      ) : null}
      {tests.length > 0 ? (
        <DateField
          id="languageValidityDate"
          name="languageValidityDate"
          label={t("nsrp.language.validityLabel")}
          value={validityDate}
          onChange={(iso) => onChange({ tests, othersLabel, validityDate: iso })}
          error={errors?.languageValidityDate}
          disabled={disabled}
        />
      ) : null}
    </NsrpFieldset>
  );
}

LanguageCertifications.propTypes = {
  value: PropTypes.shape({
    tests: PropTypes.arrayOf(PropTypes.string),
    othersLabel: PropTypes.string,
    validityDate: PropTypes.string,
  }),
  onChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
  t: PropTypes.func,
  disabled: PropTypes.bool,
};

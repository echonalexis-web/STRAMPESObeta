import PropTypes from "prop-types";
import { FieldError } from "../FormField";
import { ariaFor } from "../../utils/formErrors";
import { useNsrpT } from "./helpers";
import "../../styles/nsrp-fields.css";

// Rev 3 certification and authorization. The person must tick it to finish
// onboarding; the server stamps nsrpConsentAt / nsrpConsentVersion on save.
//
// value: boolean
export default function NsrpConsent({ value, onChange, errors, t: tProp, disabled = false }) {
  const t = useNsrpT(tProp);
  return (
    <div className={`nsrp-consent${errors?.nsrpConsent ? " nsrp-consent--invalid" : ""}`}>
      <p className="nsrp-consent__title">{t("nsrp.consent.title")}</p>
      <label className="nsrp-check nsrp-consent__label">
        <input
          type="checkbox"
          name="nsrpConsent"
          {...ariaFor(errors, "nsrpConsent")}
          checked={value === true}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{t("nsrp.consent.text")}</span>
      </label>
      <FieldError id="nsrpConsent" error={errors?.nsrpConsent} />
    </div>
  );
}

NsrpConsent.propTypes = {
  value: PropTypes.bool,
  onChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
  t: PropTypes.func,
  disabled: PropTypes.bool,
};

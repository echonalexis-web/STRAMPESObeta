import { useState } from "react";
import PropTypes from "prop-types";
import { CSE_EXAM_DATES } from "../constants/cseExamDates";
import { examDateMode, isListedExamDate } from "../utils/eligibilityFields";
import DateField from "./forms/DateField";

const OTHER_DATE = "__other__";

/**
 * "Date of Examination" for one Eligibility row. A CSE eligibility picks from the
 * past Civil Service exam dates; "Other date..." (or any eligibility that is not a
 * CSE) uses the shared DateField. The saved value stays an ISO "YYYY-MM-DD" string.
 * The component draws its own visible label (`label`), for the dropdown and for the date box alike.
 */
export default function EligibilityExamDate({ entry, onChange, id, label = "Date of Examination", disabled = false }) {
  const [forcedOther, setForcedOther] = useState(false);
  const value = entry?.examDate || "";
  const mode = examDateMode(entry, forcedOther);

  if (mode === "list") {
    return (
      <div className="eligibility-exam-date">
        <label htmlFor={id}>{label}</label>
        <select
          id={id}
          value={isListedExamDate(value) ? value : ""}
          disabled={disabled}
          onChange={(event) => {
            if (event.target.value === OTHER_DATE) {
              setForcedOther(true);
              return;
            }
            onChange(event.target.value);
          }}
        >
          <option value="">Select exam date</option>
          {CSE_EXAM_DATES.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
          <option value={OTHER_DATE}>Other date...</option>
        </select>
      </div>
    );
  }

  const isCse = examDateMode({ ...entry, examDate: "" }) === "list";
  return (
    <div className="eligibility-exam-date">
      <DateField id={id} label={label} value={value} onChange={onChange} disabled={disabled} />
      {isCse && (
        <button
          type="button"
          className="eligibility-date-back"
          onClick={() => {
            setForcedOther(false);
            if (!isListedExamDate(value)) onChange("");
          }}
        >
          Choose from the list
        </button>
      )}
    </div>
  );
}

EligibilityExamDate.propTypes = {
  entry: PropTypes.shape({ name: PropTypes.string, examDate: PropTypes.string }).isRequired,
  onChange: PropTypes.func.isRequired,
  id: PropTypes.string,
  label: PropTypes.node,
  disabled: PropTypes.bool,
};

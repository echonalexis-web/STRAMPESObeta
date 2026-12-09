import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { FaCloudUploadAlt, FaFilePdf, FaSyncAlt, FaTimes } from "react-icons/fa";
import { authAPI } from "../services/api";
import { FieldError } from "./FormField";
import { GovernmentIdStatusSummary } from "./GovernmentIdStatus";
import { useGovernmentIdFile } from "../hooks/useGovernmentIdFile";
import { GOVERNMENT_ID_TYPE_OTHER } from "../constants/governmentIdTypes";
import {
  ID_FILE_ACCEPT,
  checkIdFile,
  hasBackSide,
  idNumberLabel,
  formatIdNumber,
  PCN_ID_TYPE,
  normalizeGovernmentId,
  numberLooksWrong,
} from "../utils/governmentIdForm";
import "../styles/government-id-section.css";

const ariaFor = (errors, field, id) => ({
  id,
  "aria-invalid": errors?.[field] ? "true" : undefined,
  "aria-describedby": errors?.[field] ? `${id}-error` : undefined,
});

// One side of the ID: drop zone with a preview, Replace and Remove.
function IdDropzone({ id, label, required, file, stored, onSelect, onRemove, error, disabled, reattachName }) {
  const inputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState("");
  const preview = useMemo(() => (file && /^image\//.test(file.type) ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = (picked) => {
    if (!picked) return;
    const problem = checkIdFile(picked);
    setLocalError(problem);
    if (!problem) onSelect(picked);
  };
  const open = () => { if (!disabled) inputRef.current?.click(); };
  const imageUrl = preview || (!file && stored?.url && /^image\//.test(stored.type) ? stored.url : null);
  const isPdf = file ? file.type === "application/pdf" : stored?.type === "application/pdf";
  const hasSomething = Boolean(file || stored?.url);
  const errorId = `${id}-error`;

  return (
    <div className="gid-upload">
      <span className="gid-label" id={`${id}-label`}>
        {label}
        {required ? <span className="gid-required" aria-hidden="true">*</span> : <span className="gid-optional"> (optional)</span>}
      </span>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={ID_FILE_ACCEPT}
        className="gid-file-input"
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-invalid={error || localError ? "true" : undefined}
        aria-describedby={error || localError ? errorId : undefined}
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {!hasSomething ? (
        <button
          type="button"
          className={`gid-drop ${dragActive ? "is-active" : ""} ${error ? "is-invalid" : ""}`}
          onClick={open}
          onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => { e.preventDefault(); setDragActive(false); if (!disabled) pick(e.dataTransfer.files?.[0]); }}
          disabled={disabled}
          aria-labelledby={`${id}-label`}
        >
          <FaCloudUploadAlt className="gid-drop__icon" aria-hidden="true" />
          <span className="gid-drop__title">Drag a photo here, or click to choose</span>
          <span className="gid-drop__hint">JPG, PNG, WEBP or PDF, up to 5 MB</span>
          {reattachName && <span className="gid-drop__reattach">Please attach “{reattachName}” again — files are not kept in your saved draft.</span>}
        </button>
      ) : (
        <div className="gid-preview">
          {imageUrl ? (
            <img src={imageUrl} alt={`${label} preview`} className="gid-preview__img" />
          ) : (
            <span className="gid-preview__doc">{isPdf ? <FaFilePdf aria-hidden="true" /> : null}{file ? file.name : "Saved file"}</span>
          )}
          <div className="gid-preview__actions">
            <button type="button" className="gid-btn" onClick={open} disabled={disabled}><FaSyncAlt aria-hidden="true" /> Replace</button>
            {file && (
              <button type="button" className="gid-btn gid-btn--remove" onClick={() => { setLocalError(""); onRemove(); }} disabled={disabled}>
                <FaTimes aria-hidden="true" /> Remove
              </button>
            )}
          </div>
        </div>
      )}
      {localError ? (
        <p className="ds-field__error" id={errorId}><span>{localError}</span></p>
      ) : (
        <FieldError id={id} error={error} />
      )}
    </div>
  );
}
IdDropzone.propTypes = {
  id: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  required: PropTypes.bool,
  file: PropTypes.object,
  stored: PropTypes.object,
  onSelect: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  disabled: PropTypes.bool,
  reattachName: PropTypes.string,
};

/**
 * Government ID form, shared by the onboarding step and Edit Profile.
 * Controlled: the parent owns `value` (text fields), `files` and the saved `existing` metadata.
 */
export default function GovernmentIdSection({
  value,
  onChange,
  files = {},
  onFileChange,
  existing = null,
  errors = {},
  typeOptions = [],
  disabled = false,
  fileVersion = 0,
}) {
  const v = normalizeGovernmentId(value);
  const [formats, setFormats] = useState({});
  useEffect(() => {
    let alive = true;
    authAPI.getIdFormats?.().then(({ data }) => { if (alive) setFormats(data?.formats || {}); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const storedFront = useGovernmentIdFile("front", { enabled: Boolean(existing?.hasFront), version: fileVersion });
  const storedBack = useGovernmentIdFile("back", { enabled: Boolean(existing?.hasBack), version: fileVersion });
  const showBack = hasBackSide(v.idType);
  const typeChosen = Boolean(v.idType);
  const format = formats[v.idType];

  return (
    <div className="gid">
      <section className="gid-card">
        <h3 className="gid-card__title"><span className="gid-card__num" aria-hidden="true">1</span>Government ID Type</h3>
        <label className="gid-label" htmlFor="gid-idType">ID type</label>
        <select
          {...ariaFor(errors, "idType", "gid-idType")}
          value={v.idType}
          onChange={(e) => onChange({ idType: e.target.value, ...(e.target.value === GOVERNMENT_ID_TYPE_OTHER ? {} : { idTypeOther: "" }) })}
          disabled={disabled}
        >
          <option value="">Select an ID type</option>
          {typeOptions.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
        <FieldError id="gid-idType" error={errors.idType} />
        {v.idType === GOVERNMENT_ID_TYPE_OTHER && (
          <>
            <label className="gid-label" htmlFor="gid-idTypeOther">Specify ID type<span className="gid-required" aria-hidden="true">*</span></label>
            <input
              type="text"
              maxLength={80}
              {...ariaFor(errors, "idTypeOther", "gid-idTypeOther")}
              value={v.idTypeOther}
              onChange={(e) => onChange({ idTypeOther: e.target.value })}
              disabled={disabled}
              required
            />
            <FieldError id="gid-idTypeOther" error={errors.idTypeOther} />
          </>
        )}
      </section>

      {typeChosen && (
        <>
          <section className="gid-card">
            <h3 className="gid-card__title"><span className="gid-card__num" aria-hidden="true">2</span>{idNumberLabel(v.idType)}</h3>
            <label className="gid-label" htmlFor="gid-idNumber">
              {idNumberLabel(v.idType)}
              {!existing?.idNumberMasked && <span className="gid-required" aria-hidden="true">*</span>}
            </label>
            <input
              type="text"
              maxLength={v.idType === PCN_ID_TYPE ? 19 : 80}
              inputMode={v.idType === PCN_ID_TYPE ? "numeric" : undefined}
              autoComplete="off"
              {...ariaFor(errors, "idNumber", "gid-idNumber")}
              value={v.idNumber}
              placeholder={format?.hint || ""}
              onChange={(e) => onChange({ idNumber: formatIdNumber(v.idType, e.target.value) })}
              disabled={disabled}
            />
            {existing?.idNumberMasked && !v.idNumber && (
              <p className="gid-hint">On file: {existing.idNumberMasked}. Leave blank to keep it.</p>
            )}
            {format && <p className="gid-hint">Format: {format.hint}</p>}
            {numberLooksWrong(formats, v.idType, v.idNumber) && (
              <p className="gid-hint gid-hint--warn" role="status">This doesn’t match the usual format. Check it, or continue if it is right.</p>
            )}
            <FieldError id="gid-idNumber" error={errors.idNumber} />
          </section>

          <section className="gid-card">
            <h3 className="gid-card__title"><span className="gid-card__num" aria-hidden="true">3</span>Upload your ID</h3>
            <div className={`gid-uploads ${showBack ? "" : "gid-uploads--single"}`}>
              <IdDropzone
                id="gid-front"
                label="Front of ID"
                required
                file={files.front || null}
                stored={files.front ? null : storedFront}
                onSelect={(file) => onFileChange("front", file)}
                onRemove={() => onFileChange("front", null)}
                error={errors.front}
                disabled={disabled}
                reattachName={!files.front && !existing?.hasFront ? v.frontName : ""}
              />
              {showBack && (
                <IdDropzone
                  id="gid-back"
                  label="Back of ID"
                  file={files.back || null}
                  stored={files.back ? null : storedBack}
                  onSelect={(file) => onFileChange("back", file)}
                  onRemove={() => onFileChange("back", null)}
                  disabled={disabled}
                  reattachName={!files.back && !existing?.hasBack ? v.backName : ""}
                />
              )}
            </div>
            <p className="gid-privacy">Your ID is used only for identity verification by PESO and is stored securely.</p>
            <label className="gid-consent" htmlFor="gid-consent">
              <input
                type="checkbox"
                {...ariaFor(errors, "consent", "gid-consent")}
                checked={v.consent}
                onChange={(e) => onChange({ consent: e.target.checked })}
                disabled={disabled}
              />
              <span>
                I agree that PESO may collect and process my government ID to verify my identity, in line with the Data
                Privacy Act of 2012 (RA 10173).<span className="gid-required" aria-hidden="true">*</span>
              </span>
            </label>
            <FieldError id="gid-consent" error={errors.consent} />
          </section>
        </>
      )}

      <section className="gid-card">
        <h3 className="gid-card__title"><span className="gid-card__num" aria-hidden="true">{typeChosen ? 4 : 2}</span>Verification status</h3>
        <GovernmentIdStatusSummary source={existing || {}} showEmpty />
        {existing?.status === "pending_review" && (
          <p className="gid-hint">A PESO officer will review your ID. Changing the type, number or photo sends it for review again.</p>
        )}
      </section>
    </div>
  );
}

GovernmentIdSection.propTypes = {
  value: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  files: PropTypes.shape({ front: PropTypes.object, back: PropTypes.object }),
  onFileChange: PropTypes.func.isRequired,
  existing: PropTypes.object,
  errors: PropTypes.object,
  typeOptions: PropTypes.arrayOf(PropTypes.string),
  disabled: PropTypes.bool,
  fileVersion: PropTypes.number,
};

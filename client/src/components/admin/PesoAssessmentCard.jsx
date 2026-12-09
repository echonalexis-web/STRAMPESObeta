import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FaClipboardCheck } from "react-icons/fa";
import { PESO_PROGRAMS, OTHERS } from "../../constants/nsrpOptions";
import { translateErrorCode } from "../../utils/apiErrors";

const MAX_OTHERS_LABEL = 80;
const MAX_ASSESSOR = 120;

const formatDate = (value, language) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(language === "fil" ? "fil-PH" : "en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Manila" });
};

// NSRP Form 1 Rev 3 "For use of PESO only", shown to staff on the admin user page for a
// jobseeker. Controlled by props: `assessment` is the saved pesoAssessment (or null) and
// `onSave(payload)` returns a promise; it rejects with the API error when the save fails.
// The server stamps assessedAt and checks every value again.
export default function PesoAssessmentCard({ assessment, onSave }) {
  const { t, i18n } = useTranslation();
  const [eligibleFor, setEligibleFor] = useState(() => (Array.isArray(assessment?.eligibleFor) ? assessment.eligibleFor : []));
  const [othersLabel, setOthersLabel] = useState(assessment?.othersLabel || "");
  const [assessedBy, setAssessedBy] = useState(assessment?.assessedBy || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const assessedOn = formatDate(assessment?.assessedAt, i18n.language);

  const toggle = (program) => {
    setMessage("");
    setError("");
    setEligibleFor((prev) => (prev.includes(program) ? prev.filter((p) => p !== program) : [...prev, program]));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setMessage("");
    const name = assessedBy.trim();
    const label = othersLabel.trim();
    if (eligibleFor.includes(OTHERS) && !label) return setError(translateErrorCode("OTHER_REQUIRED", t("admin.peso.othersRequired")));
    if (eligibleFor.length > 0 && !name) return setError(translateErrorCode("ASSESSOR_REQUIRED", t("admin.peso.assessorRequired")));
    setError("");
    setBusy(true);
    try {
      await onSave({ eligibleFor, othersLabel: eligibleFor.includes(OTHERS) ? label : "", assessedBy: name });
      setMessage(t("admin.peso.saved"));
    } catch (err) {
      setError(translateErrorCode(err?.response?.data?.code, "") || err?.response?.data?.message || t("admin.peso.saveError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="aup-card aup-card--wide aup-peso" aria-labelledby="aup-peso-title">
      <div className="aup-card__head">
        <span className="aup-card__icon"><FaClipboardCheck aria-hidden="true" /></span>
        <h2 id="aup-peso-title">{t("admin.peso.title")}</h2>
      </div>
      <form className="aup-peso__form" onSubmit={submit} noValidate>
        <fieldset className="aup-peso__group" disabled={busy}>
          <legend className="aup-peso__legend">{t("admin.peso.eligibleQuestion")}</legend>
          <div className="aup-peso__options">
            {PESO_PROGRAMS.map((program) => (
              <label key={program} className="aup-peso__option">
                <input type="checkbox" checked={eligibleFor.includes(program)} onChange={() => toggle(program)} />
                <span>{program}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {eligibleFor.includes(OTHERS) ? (
          <div className="aup-peso__field">
            <label htmlFor="aup-peso-others">{t("admin.peso.othersLabel")}</label>
            <input
              id="aup-peso-others"
              className="aup-peso__input"
              type="text"
              maxLength={MAX_OTHERS_LABEL}
              value={othersLabel}
              onChange={(e) => { setOthersLabel(e.target.value); setMessage(""); setError(""); }}
              disabled={busy}
            />
          </div>
        ) : null}

        <div className="aup-peso__field">
          <label htmlFor="aup-peso-assessor">{t("admin.peso.assessedBy")}</label>
          <input
            id="aup-peso-assessor"
            className="aup-peso__input"
            type="text"
            maxLength={MAX_ASSESSOR}
            value={assessedBy}
            onChange={(e) => { setAssessedBy(e.target.value); setMessage(""); setError(""); }}
            disabled={busy}
          />
        </div>

        <p className={`aup-peso__date${assessedOn ? "" : " is-empty"}`}>
          {assessedOn ? t("admin.peso.assessedOn", { date: assessedOn }) : t("admin.peso.notAssessed")}
        </p>

        {error ? <p className="aup-peso__error" role="alert">{error}</p> : null}
        {message ? <p className="aup-peso__ok" role="status">{message}</p> : null}

        <button type="submit" className="ds-btn ds-btn--primary aup-peso__save" disabled={busy}>
          {busy ? t("admin.peso.saving") : t("admin.peso.save")}
        </button>
      </form>
    </section>
  );
}

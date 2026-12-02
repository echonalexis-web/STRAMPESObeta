import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileDown } from "lucide-react";
import { adminAPI } from "../services/api";
import { downloadBlob } from "../utils/exportUtils";
import { filenameFromDisposition } from "../utils/reportBuilderState";

// "Download summary report (PDF)": the Analytics page as one document, for the period and municipality in
// the filter bar. The server re-runs the same aggregation from the filter; nothing numeric is sent from here.
export default function SummaryPdfButton({ params, disabled = false }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  // A ref as well as state: two quick clicks cannot both pass before the re-render.
  const running = useRef(false);

  const download = async () => {
    if (running.current || disabled) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    setDone(false);
    try {
      const lang = i18n.language && i18n.language.startsWith("fil") ? "fil" : "en";
      const response = await adminAPI.downloadAnalyticsSummaryPdf(params, lang);
      downloadBlob(filenameFromDisposition(response.headers?.["content-disposition"], "STRAMPESO_Analytics.pdf"), response.data);
      setDone(true);
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="an__card" aria-labelledby="an-summary-pdf-title">
      <h2 id="an-summary-pdf-title" className="an__h2">{t("adminAnalytics.summaryPdf.button")}</h2>
      <p className="an__sub">{t("adminAnalytics.summaryPdf.hint")}</p>
      <button
        type="button"
        className="an__btn an__btn--primary"
        onClick={download}
        disabled={disabled}
        aria-disabled={busy || disabled}
        aria-busy={busy}
      >
        <FileDown size={16} aria-hidden="true" />
        <span>{busy ? t("adminAnalytics.summaryPdf.busy") : t("adminAnalytics.summaryPdf.button")}</span>
      </button>
      {done ? <p className="an__sub" role="status">{t("adminAnalytics.summaryPdf.done")}</p> : null}
      {failed ? (
        <p className="an__empty" role="alert">{t("adminAnalytics.summaryPdf.error")}</p>
      ) : null}
    </section>
  );
}

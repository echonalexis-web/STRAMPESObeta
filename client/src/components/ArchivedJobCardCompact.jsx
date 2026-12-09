import { useState } from "react";
import { useTranslation } from "react-i18next";
import StatusChip from "./ArchivedStatusChip";
import ArchivedReportSheet from "./ArchivedReportSheet";
import { shortDateRange, shortLocation } from "../utils/archivedJobs";
import "../styles/archivedJobCompact.css";

// One archived posting on a phone: a card of about 90px. The whole card opens the report in a bottom sheet
// (the title is the real button, stretched over the card; the chevron is the affordance). Everything else
// (address, qualified and shortlisted numbers, hired people) is in the report.
export default function ArchivedJobCardCompact({ item, onViewApplicants }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const range = shortDateRange(item.postedAt, item.closedAt, new Date(), i18n.language === "fil" ? "fil-PH" : "en-US");
  const where = [shortLocation(item.location), range].filter(Boolean).join(" · ");
  const applicants = Number(item.funnel?.applicants) || 0;
  const stats = [
    item.vacancies > 0 ? t("employerDashboard.archived.compact.filled", { filled: item.filled ?? 0, vacancies: item.vacancies }) : null,
    t("employerDashboard.archived.compact.applicants", { count: applicants }),
    t("employerDashboard.archived.compact.hired", { count: Number(item.funnel?.hired) || 0 }),
  ].filter(Boolean).join(" · ");

  return (
    <li className="arc">
      <div className="arc__main">
        <div className="arc__top">
          <h3 className="arc__title">
            <button type="button" className="arc__open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
              {item.title}
            </button>
          </h3>
          <StatusChip status={item.status} />
        </div>
        <p className="arc__where">{where}</p>
        <p className="arc__stats">{stats}</p>
      </div>
      <span className="arc__chev" aria-hidden="true">›</span>
      {open ? <ArchivedReportSheet item={item} onClose={() => setOpen(false)} onViewApplicants={onViewApplicants} /> : null}
    </li>
  );
}

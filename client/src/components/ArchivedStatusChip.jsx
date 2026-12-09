import { useTranslation } from "react-i18next";
import { statusKey, statusTone } from "../utils/archivedJobs";

// The reason chip of an archived posting (Filled, Closed manually, Expired, ...). Text always, tone as an aid.
export default function ArchivedStatusChip({ status }) {
  const { t } = useTranslation();
  return <span className={`ed-arch-chip ed-arch-chip--${statusTone(status)}`}>{t(`employerDashboard.archived.status.${statusKey(status)}`)}</span>;
}

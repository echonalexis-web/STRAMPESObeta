import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import BottomSheet from "./BottomSheet";
import Avatar from "./Avatar";
import StatusChip from "./ArchivedStatusChip";
import { candidateLink, durationParts, hasApplicants, percentOf } from "../utils/archivedJobs";

const FUNNEL = ["applicants", "qualified", "shortlisted", "hired"];

// The report of one archived posting, in a bottom sheet (phones). The numbers all come from the server's row.
export default function ArchivedReportSheet({ item, onClose, onViewApplicants }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "fil" ? "fil-PH" : "en-US";
  const fmt = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" }) : "—";
  };
  const applied = hasApplicants(item);
  const total = item.funnel.applicants;
  const days = durationParts(item.durationDays);
  const period = `${fmt(item.postedAt)} → ${fmt(item.closedAt)}${days ? ` · ${days.key === "lessThanDay" ? t("employerDashboard.archived.lessThanDay") : t("employerDashboard.archived.daysOpen", { count: days.count })}` : ""}`;

  const rows = [
    [t("employerDashboard.archived.closeReason"), t(`employerDashboard.archived.reason.${item.closeReason || "unknown"}`)],
    [t("employerDashboard.archived.closedOnLabel"), fmt(item.closedAt)],
    [t("employerDashboard.archived.closedByLabel"), item.closedBy ? t(`employerDashboard.archived.closedBy.${item.closedBy}`) : "—"],
  ];

  const footer = onViewApplicants && applied ? (
    <button type="button" className="ds-btn ds-btn--secondary arc-sheet__action" onClick={() => onViewApplicants(item._id)}>
      {t("employerDashboard.archived.viewApplicants")}
    </button>
  ) : null;

  return (
    <BottomSheet
      title={item.title}
      titleClassName="arc-sheet__title"
      subtitle={<StatusChip status={item.status} />}
      closeLabel={t("employerDashboard.archived.compact.closeReport")}
      onClose={onClose}
      footer={footer}
      className="arc-sheet"
      bodyClassName="arc-sheet__body"
    >
      <section aria-labelledby="arc-outcome">
        <h3 id="arc-outcome" className="arc-sheet__label">{t("employerDashboard.archived.outcome")}</h3>
        <dl className="arc-sheet__rows">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="arc-sheet__note">{item.location}</p>
        <p className="arc-sheet__note">
          {period}
          {item.vacancies > 0 && applied ? ` · ${t("employerDashboard.archived.compact.filledOf", { filled: item.filled ?? 0, vacancies: item.vacancies })}` : ""}
        </p>
      </section>

      {applied ? (
        <section aria-labelledby="arc-funnel">
          <h3 id="arc-funnel" className="arc-sheet__label">{t("employerDashboard.archived.funnelTitle")}</h3>
          <ul className="arc-sheet__funnel">
            {FUNNEL.map((key) => {
              const count = item.funnel[key];
              const pct = key === "applicants" ? null : percentOf(count, total);
              return (
                <li key={key}>
                  <strong>{count}</strong>
                  <span>{t(`employerDashboard.archived.funnel.${key}`)}</span>
                  <small>{pct !== null ? t("employerDashboard.archived.funnelPct", { count, total, pct }) : " "}</small>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="arc-hired">
        <h3 id="arc-hired" className="arc-sheet__label">{t("employerDashboard.archived.hiredCandidates")}</h3>
        {!applied || item.hiredCandidates.length === 0 ? (
          <p className="arc-sheet__muted">{t("employerDashboard.archived.noneHired")}</p>
        ) : (
          <ul className="arc-sheet__hired">
            {item.hiredCandidates.map((person) => {
              const to = candidateLink(person);
              const name = person.former ? t("employerDashboard.archived.formerUser") : person.name || t("employerDashboard.archived.formerUser");
              const inner = (
                <>
                  <Avatar size={32} name={name} photo={person.avatar} />
                  <span>{name}</span>
                </>
              );
              return <li key={person.id}>{to ? <Link to={to}>{inner}</Link> : <span className="is-static">{inner}</span>}</li>;
            })}
          </ul>
        )}
      </section>
    </BottomSheet>
  );
}

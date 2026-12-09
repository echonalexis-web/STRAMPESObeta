import { useTranslation } from "react-i18next";
import "./bottomTabBar.css";

const Chevron = ({ dir }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={dir === "left" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
  </svg>
);

// Phone pagination: a card at the end of the active tab's list. Prev on the left, "Page X of Y" and
// "Showing a-b of N" in the middle, Next on the right. Not rendered for a single page.
export default function MobilePager({ page, totalPages, total, pageSize, label, busy = false, onPage }) {
  const { t } = useTranslation();
  if (totalPages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <nav className="mpg" aria-label={label}>
      <button type="button" className="mpg__btn mpg__btn--prev" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)}>
        <Chevron dir="left" />
        {t("jobBoard.pager.prev")}
      </button>
      <div className="mpg__info" aria-live="polite">
        <strong>{t("jobBoard.pageOf", { page, total: totalPages })}</strong>
        <span>{t("jobBoard.pager.showing", { from, to, total })}</span>
      </div>
      <button type="button" className="mpg__btn mpg__btn--next" disabled={page >= totalPages || busy} onClick={() => onPage(page + 1)}>
        {t("jobBoard.pager.next")}
        <Chevron dir="right" />
      </button>
    </nav>
  );
}

import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FaBook } from "react-icons/fa";
import "../styles/user-manual.css";

// Floating book button for the public landing page. Rendered by ChatWidget
// inside .cb-root, above the language switch, so it inherits the launcher's
// position and every hide rule (cookie banner, modals, open help panel).
export default function FloatingManualLink() {
  const { t } = useTranslation();
  return (
    <div className="fum">
      <Link to="/user-manual" className="fum-trigger" aria-label={t("userManual.open")} title={t("userManual.open")}>
        <FaBook size={20} aria-hidden="true" focusable="false" />
      </Link>
    </div>
  );
}

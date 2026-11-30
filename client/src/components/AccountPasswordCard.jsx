import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import AddPasswordModal from "./AddPasswordModal";
import { setToken } from "../utils/authStorage";

// Google-only accounts (no local password yet) have exactly one way in —
// "Continue with Google". If the owner ever loses access to that Google
// account itself (its own 2FA challenge, no phone on hand, etc.), there is
// no recovery path. This card lets them add a password proactively, before
// that happens. The card is only a button: AddPasswordModal runs the two
// steps (verify with Google, then set the password) and the server requires
// the fresh verification — see authController.verifyAddPassword/setPassword.
export default function AccountSecurity({ user, toast, onPasswordAdded }) {
  const { t } = useTranslation();
  const isGoogleLinked = Boolean(user?.googleId);
  // `hasPassword` only exists once /auth/profile has hydrated the user
  // object (see AuthContext). Default to "has one" so an ordinary,
  // non-Google account never flashes this card while that's still loading.
  const hasPassword = user?.hasPassword !== false;
  const [modalOpen, setModalOpen] = useState(false);

  if (hasPassword) {
    return (
      <div className="set-subrow">
        <div>
          <span className="set-subrow__title">{t("settings.account.security.passwordTitle")}</span>
          <span className="set-subrow__hint">{t("settings.account.security.passwordHint")}</span>
        </div>
        <Link to="/change-password" className="set-btn set-btn--ghost">
          {t("settings.account.security.changePassword")}
        </Link>
      </div>
    );
  }

  // Schema-wise this shouldn't happen (User.password is required unless
  // googleId is set) — but if it ever did, there's nothing useful to offer
  // here, so render nothing rather than a dead-end card.
  if (!isGoogleLinked) return null;

  const handleAdded = (data) => {
    if (data?.token) setToken(data.token);
    setModalOpen(false);
    toast.success(t("settings.account.security.addModal.success"));
    onPasswordAdded?.();
  };

  return (
    <div className="set-subrow">
      <div>
        <span className="set-subrow__title">{t("settings.account.security.addPasswordTitle")}</span>
        <span className="set-subrow__hint">{t("settings.account.security.addPasswordHint")}</span>
      </div>
      <button
        type="button"
        className="set-btn set-btn--ghost"
        onClick={() => setModalOpen(true)}
        aria-haspopup="dialog"
      >
        {t("settings.account.security.addPasswordTitle")}
      </button>
      {/* Mounted only while open, so closing discards everything typed. */}
      {modalOpen && (
        <AddPasswordModal user={user} onClose={() => setModalOpen(false)} onAdded={handleAdded} />
      )}
    </div>
  );
}

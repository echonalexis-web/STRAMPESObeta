import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FaPen, FaTrashAlt } from "react-icons/fa";
import EmployerAvatar from "./EmployerAvatar";
import "../styles/applicationCardCompact.css";

// The "..." menu of a card: only the actions that are allowed for the application's status.
// Closes on outside click, Esc, Tab and after a choice; focus goes back to the trigger.
// Up / Down / Home / End move between the items.
function ActionMenu({ title, canEdit, canWithdraw, canEnd, onEdit, onWithdraw, onEnd }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const items = () => Array.from(menuRef.current?.querySelectorAll('[role="menuitem"]') || []);
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    items()[0]?.focus();
    const onDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const onMenuKeyDown = (event) => {
    const list = items();
    const index = list.indexOf(document.activeElement);
    const target = { ArrowDown: (index + 1) % list.length, ArrowUp: (index - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[event.key];
    if (event.key === "Tab") close(false);
    if (target === undefined) return;
    event.preventDefault();
    list[target]?.focus();
  };

  const choose = (action) => () => {
    close();
    action();
  };

  return (
    <div className="acc__menu" ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="acc__menu-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${title}`}
        onClick={() => setOpen((value) => !value)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div className="acc__menu-list" role="menu" ref={menuRef} onKeyDown={onMenuKeyDown}>
          {canEdit && (
            <button type="button" role="menuitem" className="acc__menu-item" onClick={choose(onEdit)}>
              <FaPen aria-hidden="true" /> Edit
            </button>
          )}
          {canEnd && (
            <button type="button" role="menuitem" className="acc__menu-item acc__menu-item--danger" onClick={choose(onEnd)}>
              <FaTrashAlt aria-hidden="true" /> End employment
            </button>
          )}
          {canWithdraw && (
            <button type="button" role="menuitem" className="acc__menu-item acc__menu-item--danger" onClick={choose(onWithdraw)}>
              <FaTrashAlt aria-hidden="true" /> Withdraw
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// One application on a phone: a compact card of about 100px. The whole card opens the job (the title is the
// real link, stretched over the card); Edit and Withdraw sit in the "..." menu. The résumé file name and other
// detail stay on the detail screens.
//   meta: { label, tone } status chip; extra: optional note under the company line (interview, reason).
export default function ApplicationCardCompact({ application, meta, title, company, location, appliedLabel, unavailableLabel, canEdit, canWithdraw, canEnd = false, onEdit, onWithdraw, onEnd, children }) {
  const job = application.vacancy || {};
  const jobId = job._id;
  const linkable = Boolean(jobId) && !job.employerUnavailable;
  const hasMenu = canEdit || canWithdraw || canEnd;

  return (
    <article className={`acc${hasMenu ? " acc--menu" : ""}`}>
      <EmployerAvatar employer={job.employer || {}} className="acc__logo" />
      <div className="acc__main">
        <h3 className="acc__title">
          {linkable ? (
            <Link to={`/jobs/${jobId}`} className="acc__link">{title}</Link>
          ) : (
            <span>{title}</span>
          )}
        </h3>
        <p className="acc__status">
          <span className={`status-pill tone-${meta.tone} acc__chip`}>{meta.label}</span>
          {job.employerUnavailable && unavailableLabel ? <span className="status-pill tone-withdrawn acc__chip">{unavailableLabel}</span> : null}
          <span className="acc__date">{appliedLabel}</span>
        </p>
        <p className="acc__sub">{company} · {location}</p>
      </div>
      {hasMenu && (
        <ActionMenu title={title} canEdit={canEdit} canWithdraw={canWithdraw} canEnd={canEnd} onEdit={onEdit} onWithdraw={onWithdraw} onEnd={onEnd} />
      )}
      {children ? <div className="acc__extra">{children}</div> : null}
    </article>
  );
}

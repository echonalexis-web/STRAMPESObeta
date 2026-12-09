import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import TabIcon from "./TabIcon";
import { useOverlayOpen, useTabKeys } from "./navHooks";
import "./bottomTabBar.css";

// Read by floating-messenger.css and chatbot.css on phones.
export const OFFSET_VAR = "--bottom-nav-offset";
// Bar height (68px) + the safe area + a 12px gap: where the floating help / chat / language buttons sit.
const OFFSET_VALUE = "calc(68px + env(safe-area-inset-bottom, 0px) + 12px)";

// The Browse Jobs tab switcher on phones: a bar docked to the bottom edge (icon over label, three equal
// columns). Same tabs, keys and selection as the desktop pill. While it is mounted and visible it tells
// the floating buttons how high to sit (--bottom-nav-offset); a modal hides it and clears the offset.
//   tabs: [{ key: "preferred" | "close" | "other", tabId, label, count }]
export default function BottomTabBar({ tabs, activeKey, onSelect, panelId }) {
  const { t } = useTranslation();
  const overlayOpen = useOverlayOpen();
  const keys = useTabKeys(tabs, onSelect);

  useEffect(() => {
    if (overlayOpen) return undefined;
    const root = document.documentElement;
    root.style.setProperty(OFFSET_VAR, OFFSET_VALUE);
    return () => root.style.removeProperty(OFFSET_VAR);
  }, [overlayOpen]);

  if (overlayOpen) return null;

  return (
    <div className="btb">
      <div className="btb__bar" role="tablist" aria-label={t("jobBoard.nav.label")}>
        {tabs.map((tab, i) => {
          const selected = tab.key === activeKey;
          return (
            <button
              key={tab.key}
              ref={keys.setRef(tab.key)}
              type="button"
              role="tab"
              id={tab.tabId}
              aria-selected={selected}
              aria-controls={panelId}
              aria-label={t("jobBoard.nav.tabLabel", { label: tab.label, count: tab.count })}
              tabIndex={selected ? 0 : -1}
              className={`btb__tab${selected ? " is-active" : ""}${tab.count === 0 ? " is-empty" : ""}`}
              onClick={() => onSelect(tab.key)}
              onKeyDown={keys.onKeyDown(i)}
            >
              <span className="btb__icon">
                <TabIcon kind={tab.key} size={20} />
                <span className="btb__badge" aria-hidden="true">{tab.count}</span>
              </span>
              <span className="btb__label" aria-hidden="true">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

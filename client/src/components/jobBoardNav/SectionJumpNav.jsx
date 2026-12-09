import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import TabIcon from "./TabIcon";
import { useOverlayOpen, useTabKeys } from "./navHooks";
import "./jobBoardNav.css";

const ChevronIcon = ({ dir }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={dir === "left" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
  </svg>
);

// Slightly faded while scrolling down; back to full on scroll up or after a short pause.
function useDimWhileScrollingDown() {
  const [dim, setDim] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let timer;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > last + 4) setDim(true);
      else if (y < last - 4) setDim(false);
      last = y;
      clearTimeout(timer);
      timer = setTimeout(() => setDim(false), 600);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
    };
  }, []);
  return dim;
}

// The Browse Jobs tab switcher on tablets and desktops: a floating pill with one tab per section.
// All tabs are always shown (a tab with no jobs is dimmed, still selectable). Arrow keys, Home and End
// move between tabs; only the selected tab is in the tab order. On phones BottomTabBar is used instead.
// `pager` ({ page, totalPages, label, busy, onPage }) adds the page controls of the active tab to the
// pill (Previous, "1 / 2", Next).
//   tabs: [{ key: "preferred" | "close" | "other", tabId, label, count }]
export default function SectionJumpNav({ tabs, activeKey, onSelect, panelId, pager = null }) {
  const { t } = useTranslation();
  const overlayOpen = useOverlayOpen();
  const dim = useDimWhileScrollingDown();
  const keys = useTabKeys(tabs, onSelect);

  if (overlayOpen) return null;

  const index = Math.max(0, tabs.findIndex((tab) => tab.key === activeKey));
  return (
    <div className={`sjn${dim ? " is-dim" : ""}`}>
      <div className={`sjn__pill${pager ? " has-pager" : ""}`}>
        <div className="sjn__tabs" role="tablist" aria-label={t("jobBoard.nav.label")} style={{ "--sjn-n": tabs.length, "--sjn-i": index }}>
          <span className="sjn__indicator" aria-hidden="true" />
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
                tabIndex={selected ? 0 : -1}
                className={`sjn__seg${selected ? " is-active" : ""}${tab.count === 0 ? " is-empty" : ""}`}
                onClick={() => onSelect(tab.key)}
                onKeyDown={keys.onKeyDown(i)}
              >
                <TabIcon kind={tab.key} />
                <span className="sjn__label">{tab.label}</span>
                <span className="sjn__count">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {pager && (
          <div className="sjn__pager" role="group" aria-label={pager.label}>
            <button
              type="button"
              className="sjn__page-btn"
              aria-label={t("jobBoard.previous")}
              disabled={pager.page <= 1 || pager.busy}
              onClick={() => pager.onPage(pager.page - 1)}
            >
              <ChevronIcon dir="left" />
            </button>
            <span className="sjn__page-info" aria-live="polite" aria-label={t("jobBoard.pageOf", { page: pager.page, total: pager.totalPages })}>
              {pager.page} / {pager.totalPages}
            </span>
            <button
              type="button"
              className="sjn__page-btn"
              aria-label={t("jobBoard.next")}
              disabled={pager.page >= pager.totalPages || pager.busy}
              onClick={() => pager.onPage(pager.page + 1)}
            >
              <ChevronIcon dir="right" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

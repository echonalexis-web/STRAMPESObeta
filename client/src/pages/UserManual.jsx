import { Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FaArrowLeft,
  FaArrowUp,
  FaBook,
  FaBuilding,
  FaCogs,
  FaComments,
  FaExclamationTriangle,
  FaEye,
  FaInfoCircle,
  FaLightbulb,
  FaQuestionCircle,
  FaRocket,
  FaSearch,
  FaUser,
  FaUserShield,
} from "react-icons/fa";
import { AuthContext } from "../context/AuthContext";
import manualSource from "../content/userManual.md?raw";
import screens from "../content/manual-screens.json";
import { calloutOf, parseManual } from "../utils/manualMarkdown";
import { DesktopFrame, MANUAL_IMG_BASE, PhoneFrame } from "../components/ManualFrames";
import ManualLightbox from "../components/ManualLightbox";
import "../styles/settings.css";
import "../styles/user-manual.css";

const MANUAL = parseManual(manualSource);

// Audience chips, in reading order. "all" shows every Part.
const AUDIENCES = ["all", "public", "jobseeker", "employer", "admin", "superadmin"];

const PART_ICON = {
  1: FaRocket,
  2: FaEye,
  3: FaUser,
  4: FaBuilding,
  5: FaUserShield,
  6: FaCogs,
  7: FaComments,
  8: FaQuestionCircle,
};

const CALLOUT_ICON = {
  tip: FaLightbulb,
  important: FaExclamationTriangle,
  warning: FaExclamationTriangle,
  note: FaInfoCircle,
};

function normalizeAudience(role) {
  if (role === "employee" || role === "resident") return "jobseeker";
  return ["jobseeker", "employer", "admin", "superadmin"].includes(role) ? role : "public";
}

function partMatchesAudience(part, audience) {
  return audience === "all" || part.audience.includes("all") || part.audience.includes(audience);
}

function Inline({ nodes, onAnchor }) {
  return nodes.map((node, i) => {
    switch (node.type) {
      case "strong":
        return <strong key={i}><Inline nodes={node.children} onAnchor={onAnchor} /></strong>;
      case "em":
        return <em key={i}><Inline nodes={node.children} onAnchor={onAnchor} /></em>;
      case "code":
        return <code key={i}>{node.value}</code>;
      case "link":
        if (node.href.startsWith("#")) {
          return (
            <a key={i} href={node.href} onClick={(e) => onAnchor(e, node.href.slice(1))}>
              <Inline nodes={node.children} onAnchor={onAnchor} />
            </a>
          );
        }
        return (
          <a key={i} href={node.href} target="_blank" rel="noopener noreferrer">
            <Inline nodes={node.children} onAnchor={onAnchor} />
          </a>
        );
      default:
        return <Fragment key={i}>{node.value}</Fragment>;
    }
  });
}

function List({ list, onAnchor }) {
  const Tag = list.ordered ? "ol" : "ul";
  return (
    <Tag className={list.ordered ? "umn-steps" : "umn-list"}>
      {list.items.map((item, i) => (
        <li key={i}>
          <span><Inline nodes={item.inline} onAnchor={onAnchor} /></span>
          {item.children ? <List list={item.children} onAnchor={onAnchor} /> : null}
        </li>
      ))}
    </Tag>
  );
}

function Callout({ kind, label, children }) {
  const Icon = CALLOUT_ICON[kind] || FaInfoCircle;
  return (
    <div className={`umn-callout umn-callout--${kind}`}>
      <span className="umn-callout__icon" aria-hidden="true"><Icon /></span>
      <div className="umn-callout__body">
        {label ? <strong className="umn-callout__label">{label}</strong> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}

// Body blocks only (headings are rendered by the Part / section wrappers).
function Block({ block, onAnchor }) {
  const { t } = useTranslation();
  switch (block.type) {
    case "paragraph": {
      const callout = calloutOf(block);
      if (callout) {
        return (
          <Callout kind={callout.kind} label={t(`userManual.callout.${callout.kind}`)}>
            <Inline nodes={callout.rest} onAnchor={onAnchor} />
          </Callout>
        );
      }
      return <p className="umn-p"><Inline nodes={block.inline} onAnchor={onAnchor} /></p>;
    }
    case "quote":
      return (
        <Callout kind="note" label={t("userManual.callout.note")}>
          <Inline nodes={block.inline} onAnchor={onAnchor} />
        </Callout>
      );
    case "list":
      return <List list={block} onAnchor={onAnchor} />;
    case "table":
      return (
        <div className="umn-tablewrap">
          <table className="umn-table">
            <thead>
              <tr>
                {block.head.map((cell, i) => (
                  <th key={i} scope="col"><Inline nodes={cell} onAnchor={onAnchor} /></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    // data-label lets the narrow-screen card layout show the column name.
                    <td key={c} data-label={block.headText[c]}>
                      <Inline nodes={cell} onAnchor={onAnchor} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return null;
  }
}

// Phone and/or desktop frames for one section, from the manifest.
function Media({ screensForSection, onZoom }) {
  const { t } = useTranslation();
  const both = new Set(screensForSection.map((s) => s.device)).size > 1;
  return (
    <div className={`umn-media${both ? " umn-media--both" : ""}`}>
      {screensForSection.map((s) => {
        const Frame = s.device === "phone" ? PhoneFrame : DesktopFrame;
        const dims = screens.sizes[s.device];
        return (
          <Frame
            key={s.file}
            src={`${MANUAL_IMG_BASE}${s.file}`}
            alt={s.alt}
            path={s.path}
            width={dims.width}
            height={dims.height}
            caption={both ? t(s.device === "phone" ? "userManual.phone" : "userManual.desktop") : null}
            onZoom={onZoom}
          />
        );
      })}
    </div>
  );
}

// The STRAM-PESO User Manual. `embedded` renders it as a Settings sub-page
// (signed-in, Settings header and back link); otherwise it is a standalone
// public page with a hero, reachable by anyone from the landing page.
export default function UserManual({ embedded = false }) {
  const { t } = useTranslation();
  const { user } = useContext(AuthContext);
  const own = normalizeAudience(user?.role);
  const [audience, setAudience] = useState(own === "public" ? "all" : own);
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState("");
  const [showTop, setShowTop] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [zoomed, setZoomed] = useState(null);
  const contentRef = useRef(null);

  const needle = query.trim().toLowerCase();
  const visibleParts = useMemo(
    () =>
      MANUAL.parts.filter(
        (part) => partMatchesAudience(part, audience) && (!needle || part.text.includes(needle))
      ),
    [audience, needle]
  );

  const openZoom = useCallback((src, alt) => setZoomed({ src, alt }), []);
  const closeZoom = useCallback(() => setZoomed(null), []);

  // Scroll-spy: highlight the Part whose heading last crossed the top of the page.
  useEffect(() => {
    const nodes = visibleParts.map((p) => document.getElementById(p.id)).filter(Boolean);
    if (!nodes.length || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (seen[0]) setActiveId(seen[0].target.id);
      },
      { rootMargin: "-90px 0px -65% 0px" }
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [visibleParts]);

  // Short fade/slide on scroll. Skipped entirely for reduced motion.
  useEffect(() => {
    const els = [...document.querySelectorAll(".umn-reveal")];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof IntersectionObserver === "undefined") {
      els.forEach((el) => el.classList.add("is-in"));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-in");
            observer.unobserve(e.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px" }
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [visibleParts]);

  // Opened with a #section link: the browser scrolls before the manual has
  // rendered, so land on the target once it exists.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ block: "start" });
  }, []);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 600);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // In-page jump. If the target Part is filtered out, widen the filter first.
  const jump = (event, id) => {
    event.preventDefault();
    const go = () => {
      const el = document.getElementById(id);
      if (!el) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
      try {
        window.history.replaceState(null, "", `#${id}`);
      } catch {
        /* history unavailable: the scroll still worked */
      }
    };
    if (document.getElementById(id)) {
      go();
      return;
    }
    setQuery("");
    setAudience("all");
    window.setTimeout(go, 60);
  };

  const tools = (
    <div className="umn-tools">
      <label className="umn-search">
        <FaSearch aria-hidden="true" />
        <span className="umn-sr">{t("userManual.searchLabel")}</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("userManual.searchPlaceholder")}
          autoComplete="off"
        />
      </label>
      <div className="umn-chips" role="group" aria-label={t("userManual.audienceLabel")}>
        {AUDIENCES.map((key) => (
          <button
            key={key}
            type="button"
            className={`umn-chip${audience === key ? " umn-chip--on" : ""}`}
            aria-pressed={audience === key}
            onClick={() => setAudience(key)}
          >
            {t(`userManual.audience.${key}`)}
          </button>
        ))}
      </div>
      <p className="umn-lang" lang="en">{t("userManual.englishOnly")}</p>
    </div>
  );

  const hero = screens.hero;
  const renderPart = (part) => {
    const Icon = PART_ICON[part.num] || FaBook;
    const who = part.audience.includes("all")
      ? t("userManual.audience.all")
      : part.audience.length > 1
        ? t("userManual.audience.signedIn")
        : t(`userManual.audience.${part.audience[0]}`);
    return (
      <section key={part.id} className="umn-part" aria-labelledby={part.id}>
        <header className="umn-parthead umn-reveal">
          <span className="umn-parthead__icon" aria-hidden="true"><Icon /></span>
          <div className="umn-parthead__text">
            <h2 id={part.id} className="umn-h2">{part.title}</h2>
            <p className="umn-parthead__meta">
              <span className="umn-pill">{t("userManual.forWho", { who })}</span>
              {part.stepCount ? (
                <span className="umn-pill umn-pill--plain">{t("userManual.stepCount", { count: part.stepCount })}</span>
              ) : null}
            </p>
          </div>
        </header>
        {part.lead.map((block, i) => <Block key={i} block={block} onAnchor={jump} />)}
        {part.sections.map((sec) => {
          const entry = screens.sections[sec.id];
          const text = (
            <div className="umn-step__text">
              <h3 id={sec.id} className="umn-h3">
                {sec.title}
                <a
                  className="umn-anchor"
                  href={`#${sec.id}`}
                  aria-label={t("userManual.linkToSection", { title: sec.title })}
                  onClick={(e) => jump(e, sec.id)}
                >
                  #
                </a>
              </h3>
              {sec.blocks.map((block, i) => <Block key={i} block={block} onAnchor={jump} />)}
            </div>
          );
          return entry ? (
            <div key={sec.id} className="umn-step umn-reveal">
              {text}
              <Media screensForSection={entry.screens} onZoom={openZoom} />
            </div>
          ) : (
            <div key={sec.id} className="umn-sec umn-reveal">{text}</div>
          );
        })}
      </section>
    );
  };

  return (
    <div className={embedded ? "set umn umn--embedded" : "umn"}>
      {embedded ? null : (
        <header className="umn-hero">
          <div className="umn-hero__inner">
            <div className="umn-hero__text">
              <span className="umn-hero__kicker"><FaBook aria-hidden="true" /> {t("userManual.kicker")}</span>
              <h1>
                {t("userManual.heroLead")} <span className="umn-hero__key">{t("userManual.heroKey")}</span>
              </h1>
              <p>{t("userManual.subtitle")}</p>
              {tools}
            </div>
            <div className="umn-hero__devices">
              <div className="umn-hero__desk">
                <DesktopFrame
                  src={`${MANUAL_IMG_BASE}${hero.desktop.file}`}
                  alt={hero.desktop.alt}
                  path={hero.desktop.path}
                  width={screens.sizes.desktop.width}
                  height={screens.sizes.desktop.height}
                  eager
                />
              </div>
              <div className="umn-hero__phone">
                <PhoneFrame
                  src={`${MANUAL_IMG_BASE}${hero.phone.file}`}
                  alt={hero.phone.alt}
                  path={hero.phone.path}
                  width={screens.sizes.phone.width}
                  height={screens.sizes.phone.height}
                  eager
                />
              </div>
            </div>
          </div>
        </header>
      )}

      <div className="umn__col">
        {embedded ? (
          <>
            <header className="set__pagehead">
              <span className="set__pagehead-icon" aria-hidden="true"><FaBook /></span>
              <div className="umn__headtext">
                <h1>{t("userManual.title")}</h1>
                <p>{t("userManual.subtitle")}</p>
              </div>
              <Link className="umn__back" to="/settings">
                <FaArrowLeft aria-hidden="true" /> {t("userManual.back")}
              </Link>
            </header>
            {tools}
          </>
        ) : null}

        <div className="umn-layout">
          <nav className="umn-toc" aria-label={t("userManual.onThisPage")}>
            <button
              type="button"
              className="umn-toc__toggle"
              aria-expanded={tocOpen}
              aria-controls="umn-toc-list"
              onClick={() => setTocOpen((o) => !o)}
            >
              {t("userManual.onThisPage")}
            </button>
            <div className={`umn-toc__box${tocOpen ? " is-open" : ""}`} id="umn-toc-list">
              <ol>
                {visibleParts.map((part) => (
                  <li key={part.id}>
                    <a
                      href={`#${part.id}`}
                      aria-current={activeId === part.id ? "true" : undefined}
                      onClick={(e) => { setTocOpen(false); jump(e, part.id); }}
                    >
                      {part.title}
                    </a>
                    {part.sections.length ? (
                      <ul>
                        {part.sections.map((s) => (
                          <li key={s.id}>
                            <a href={`#${s.id}`} onClick={(e) => { setTocOpen(false); jump(e, s.id); }}>{s.title}</a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          </nav>

          <div className="umn-content" ref={contentRef} id="user-manual-content">
            {!needle && audience === "all" && MANUAL.intro.length ? (
              <div className="umn-intro umn-reveal">
                {MANUAL.intro.map((block, i) => <Block key={i} block={block} onAnchor={jump} />)}
              </div>
            ) : null}
            {visibleParts.length ? (
              visibleParts.map(renderPart)
            ) : (
              <p className="umn-empty" role="status">
                {t("userManual.noResults", { query: query.trim() })}
              </p>
            )}
          </div>
        </div>
      </div>

      {showTop ? (
        <button
          type="button"
          className="umn-top"
          aria-label={t("userManual.backToTop")}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <FaArrowUp aria-hidden="true" />
        </button>
      ) : null}
      <ManualLightbox image={zoomed} onClose={closeZoom} />
    </div>
  );
}

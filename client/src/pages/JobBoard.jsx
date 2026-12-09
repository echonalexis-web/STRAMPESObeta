import { useEffect, useMemo, useRef, useState, useContext } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { jobAPI } from "../services/api";
import "../styles/jobboard.css";
import VacancyCard from "../components/VacancyCard";
import JobSearchFilters from "../components/JobSearchFilters";
import ApplyModal from "../components/ApplyModal";
import useReopenApply from "../hooks/useReopenApply";
import { isJobVacancyEligibleAge } from "../utils/age";
import { ALREADY_HIRED_MESSAGE, hasHiredApplication } from "../constants/applicationTransitions";
import StateBlock from "../components/StateBlock";
import SectionJumpNav from "../components/jobBoardNav/SectionJumpNav";
import BottomTabBar from "../components/jobBoardNav/BottomTabBar";
import MobilePager from "../components/jobBoardNav/MobilePager";
import useMediaQuery from "../hooks/useMediaQuery";
import { AuthContext } from "../context/AuthContext";
import phLocationsRaw from "../data/philippine_provinces_cities_municipalities_and_barangays_2019v2.json";
import { useTranslation } from "react-i18next";
import { Star } from "lucide-react";
import { isSalaryRangeInvalid } from "../utils/salaryRange";
import {
  TYPED_DEBOUNCE_MS,
  createDebouncer,
  createRequestGate,
  parseFilters,
  parseSectionPages,
  SECTION_TABS,
  serializeFilters,
} from "../utils/liveSearch";
import { getToken } from "../utils/authStorage";

// The board is three sections, each paged on its own. The server decides which section a job
// belongs to before paging (preferred, then close, then other) and returns each with its own page.
const SECTION_ORDER = ["preferred", "close", "other"];
// The URL names the third section "all" (?tab=all); the data calls it "other".
const TAB_PARAM = { preferred: "preferred", close: "close", other: "all" };
const TAB_FROM_PARAM = { preferred: "preferred", close: "close", all: "other" };
const EMPTY_SECTION = { items: [], total: 0, page: 1, totalPages: 1 };
const EMPTY_SECTIONS = { preferred: EMPTY_SECTION, close: EMPTY_SECTION, other: EMPTY_SECTION };
const FIRST_PAGES = { preferred: 1, close: 1, other: 1 };
const normalizeSection = (section) => ({
  items: Array.isArray(section?.items) ? section.items : [],
  total: Number(section?.total) || 0,
  page: Math.max(1, Number(section?.page) || 1),
  totalPages: Math.max(1, Number(section?.totalPages) || 1),
});

// Phones get the docked bottom tab bar and a pager card at the end of the list; larger screens keep the pill.
const PHONE_QUERY = "(max-width: 767px)";

export default function JobBoard() {
  const navigate = useNavigate();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const { t } = useTranslation();
  const { user, login } = useContext(AuthContext);
  // 15-17 accounts browse jobs read-only; applying is for 18+ (server-enforced).
  const [applications, setApplications] = useState([]);
  // A hired applicant has a job and cannot apply to others (the server refuses it too).
  const alreadyHired = hasHiredApplication(applications);
  const canApplyJobs = isJobVacancyEligibleAge(user?.dateOfBirth) && !alreadyHired;
  const preferredIndustries = user?.preferredIndustries || [];

  const [sections, setSections] = useState(EMPTY_SECTIONS);
  const sectionsRef = useRef(EMPTY_SECTIONS);
  // The section whose pager was just used: only that one shows skeletons while it loads.
  const [pagingSection, setPagingSection] = useState(null);
  const sectionHeadRefs = useRef({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasSkills, setHasSkills] = useState(true);
  // How many jobs the "only show jobs I fully qualify for" toggle is
  // currently hiding — §A.4: a filter that empties the board should say so,
  // not just show zero results. 0 whenever the toggle is off (server
  // reports `unfilteredTotal === total` in that case).
  const [hiddenByMustHaves, setHiddenByMustHaves] = useState(0);
  const [totalJobs, setTotalJobs] = useState(0);
  const [jobsPerPage] = useState(9);
  // Filters live in the URL too (replace, never push, so Back does not step
  // through every keystroke) and are restored from it on reload.
  const [searchParams, setSearchParams] = useSearchParams();
  const initialUrlState = useRef(null);
  if (initialUrlState.current === null) {
    const urlPages = parseSectionPages(searchParams);
    initialUrlState.current = {
      ...parseFilters(searchParams),
      pages: { preferred: urlPages.prefPage, close: urlPages.closePage, other: urlPages.page },
    };
  }
  const [activeFilters, setActiveFilters] = useState(initialUrlState.current.filters);
  // The tab the URL (or a click) asked for; null means "pick by what has jobs".
  const [explicitTab, setExplicitTab] = useState(() => TAB_FROM_PARAM[parseSectionPages(searchParams).tab] || null);
  // Pages already fetched for the current filters, as "section:page" -> section data. One response
  // carries every section's page, so revisiting a tab or page costs no request. Any other filter set clears it.
  const pageCache = useRef({ filtersKey: null, pages: new Map(), filters: {} });
  const filtersRef = useRef(activeFilters);
  // Back from the Studio: reopen the Apply modal for that job with the new documents picked.
  const reopenApply = useReopenApply();
  const [applyModalJobId, setApplyModalJobId] = useState(reopenApply?.jobId || null);
  // Phone compact cards: only one card's match and apply area is open at a time.
  const [openJobId, setOpenJobId] = useState(null);
  const toggleJob = (jobId) => setOpenJobId((current) => (current === jobId ? null : jobId));
  // One request at a time: starting a new search aborts the previous one, and
  // a superseded (slower) response can never overwrite newer results.
  const requestGate = useRef(createRequestGate());
  const typedDebouncer = useRef(createDebouncer(TYPED_DEBOUNCE_MS));
  const hasLoadedOnce = useRef(false);
  const applicationsLoaded = useRef(false);
  // After the first load, a new search keeps the current cards on screen and
  // only dims them (no blank flash, no layout jump).
  const [refreshing, setRefreshing] = useState(false);

  // Filters, every tab's page and the chosen tab, written to the URL together (replace, so Back is not spammed).
  const explicitTabRef = useRef(explicitTab);
  const syncUrl = (filters, secs, tab) => {
    setSearchParams(
      serializeFilters(filters, secs.other.page, { prefPage: secs.preferred.page, closePage: secs.close.page, tab: tab ? TAB_PARAM[tab] : null }),
      { replace: true }
    );
  };

  // `pages` = { preferred, close, other }. `only` (a section key) means that section's pager was
  // used: the other sections keep what they show. Resolves true when the response was applied.
  const fetchJobs = async (filters = filtersRef.current, pages = FIRST_PAGES, { refreshApplications = false, only = null } = {}) => {
    const request = requestGate.current.begin();

    if (only) setPagingSection(only);
    else if (hasLoadedOnce.current) setRefreshing(true);
    else setLoading(true);
    setError("");
    setOpenJobId(null);
    try {
      const sanitizedFilters = { ...filters };
      Object.keys(sanitizedFilters).forEach((key) => {
        const value = sanitizedFilters[key];
        if (value === '' || value === null || value === undefined || (Array.isArray(value) && value.length === 0)) {
          delete sanitizedFilters[key];
        }
      });

      const params = {
        ...sanitizedFilters,
        sections: "true",
        page: pages.other,
        prefPage: pages.preferred,
        closePage: pages.close,
        limit: jobsPerPage
      };

      // The applications list does not depend on the filters: load it once
      // (and again after applying) instead of on every keystroke.
      const needApplications = refreshApplications || !applicationsLoaded.current;
      const [jobsResponse, applicationsResponse] = await Promise.all([
        jobAPI.searchJobsWithSemantic(params, { signal: request.signal }),
        needApplications ? jobAPI.getMyApplications({}, { signal: request.signal }) : Promise.resolve(null),
      ]);

      // A newer search already started after this one: its own response (or its
      // own catch/finally) owns state from here on.
      if (!request.isCurrent()) return false;

      const incoming = jobsResponse.data.sections || {};
      const nextSections = {};
      SECTION_ORDER.forEach((key) => {
        nextSections[key] = only && key !== only ? sectionsRef.current[key] : normalizeSection(incoming[key]);
      });
      sectionsRef.current = nextSections;
      setSections(nextSections);
      setTotalJobs(Number(jobsResponse.data.total ?? 0));
      const filtersKey = serializeFilters(filters).toString();
      if (pageCache.current.filtersKey !== filtersKey || refreshApplications) pageCache.current = { filtersKey, pages: new Map(), filters };
      SECTION_ORDER.forEach((key) => {
        const data = normalizeSection(incoming[key]);
        pageCache.current.pages.set(`${key}:${data.page}`, data);
      });

      setHasSkills(jobsResponse.data.hasSkills !== undefined ? jobsResponse.data.hasSkills : true);
      const unfilteredTotal = Number(jobsResponse.data.unfilteredTotal ?? jobsResponse.data.total ?? 0);
      const visibleTotal = Number(jobsResponse.data.total ?? 0);
      setHiddenByMustHaves(Math.max(0, unfilteredTotal - visibleTotal));
      if (applicationsResponse) {
        setApplications(applicationsResponse.data || []);
        applicationsLoaded.current = true;
      }
      hasLoadedOnce.current = true;
      syncUrl(filters, nextSections, explicitTabRef.current);

      // Sync preferredIndustries from backend to user context
      if (jobsResponse.data.preferredIndustries && Array.isArray(jobsResponse.data.preferredIndustries)) {
        const token = getToken();
        const updatedUser = { ...user, preferredIndustries: jobsResponse.data.preferredIndustries };
        if (token) {
          login(token, updatedUser);
        }
      }
      return true;
    } catch (err) {
      if (err.code === "ERR_CANCELED" || !request.isCurrent()) return false;
      console.error("Error fetching jobs:", err);
      setError(err.response?.data?.message || "Failed to load jobs");
      return false;
    } finally {
      if (request.isCurrent()) {
        setLoading(false);
        setRefreshing(false);
        setPagingSection(null);
      }
    }
  };

  const currentPages = () => ({
    preferred: sectionsRef.current.preferred.page,
    close: sectionsRef.current.close.page,
    other: sectionsRef.current.other.page,
  });

  // A section's pager: only that section reloads, and the view moves to its heading
  // (not the top of the page).
  const goToSectionPage = async (key, page) => {
    const cached = pageCache.current.pages.get(`${key}:${page}`);
    if (cached) {
      const next = { ...sectionsRef.current, [key]: cached };
      sectionsRef.current = next;
      setSections(next);
      syncUrl(pageCache.current.filters, next, explicitTabRef.current);
    } else {
      const ok = await fetchJobs(activeFilters, { ...currentPages(), [key]: page }, { only: key });
      if (!ok) return;
    }
    const head = sectionHeadRefs.current[key];
    document.getElementById(`jb-section-${key}`)?.focus({ preventScroll: true });
    if (head) {
      const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      head.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    }
  };

  useEffect(() => {
    fetchJobs(initialUrlState.current.filters, initialUrlState.current.pages);
    const debouncer = typedDebouncer.current;
    const gate = requestGate.current;
    return () => {
      debouncer.cancel();
      gate.abort();
    };
  }, []);

  // Typing (search text, location, salary boxes) waits 300ms after the last
  // keystroke; anything that commits (Search button, Enter, selects, chips,
  // modal Apply, Clear) goes through handleSearch and runs at once.
  const handleFilterChange = (newFilters) => {
    filtersRef.current = newFilters;
    setActiveFilters(newFilters);
    typedDebouncer.current.schedule(() => {
      // An inverted salary range never triggers a request; the previous
      // results stay and the red error under the salary boxes explains why.
      const current = filtersRef.current;
      if (isSalaryRangeInvalid(current.salaryMin, current.salaryMax)) return;
      fetchJobs(current, FIRST_PAGES);
    });
  };

  // Accepts an optional override so a caller that just changed a filter
  // (e.g. the must-haves toggle) can search with the fresh value immediately
  // instead of racing React's async state update to `activeFilters`.
  const handleSearch = (overrideFilters) => {
    typedDebouncer.current.cancel();
    const next = overrideFilters || filtersRef.current;
    if (isSalaryRangeInvalid(next.salaryMin, next.salaryMax)) return;
    filtersRef.current = next;
    setActiveFilters(next);
    fetchJobs(next, FIRST_PAGES);
  };

  const handleReset = () => {
    typedDebouncer.current.cancel();
    filtersRef.current = {};
    setActiveFilters({});
    fetchJobs({}, FIRST_PAGES);
  };

  const isJobAlreadyApplied = (jobId) => {
    return applications.some((app) => String(app.vacancy?._id) === String(jobId));
  };

  // Every job currently on screen (the Apply modal looks its job up here).
  const visibleJobs = useMemo(() => SECTION_ORDER.flatMap((key) => sections[key].items), [sections]);
  const sectionTitle = (key) => t(`jobBoard.sections.${key}.title`);

  // Each card sits in a .jb-cell so it can size its inner layout to the
  // width the fluid grid gives it (see jobboard.css).
  const renderCard = (job) => (
    <div key={job._id} className="jb-cell">
      <VacancyCard
        job={job}
        applied={isJobAlreadyApplied(job._id)}
        followed={Boolean(job.isFollowedEmployer)}
        preferred={job.boardSection === "preferred"}
        matchAvailable={hasSkills}
        onOpen={() => navigate(`/jobs/${job._id}`)}
        onApply={() => setApplyModalJobId(job._id)}
        canApply={canApplyJobs}
        compact
        expanded={openJobId === job._id}
        onToggle={() => toggleJob(job._id)}
      />
    </div>
  );

  // The tab on screen: the one asked for, else Preferred if it has jobs, else Close matches, else All.
  const defaultTab = sections.preferred.total > 0 ? "preferred" : sections.close.total > 0 ? "close" : "other";
  const activeTab = explicitTab || defaultTab;
  const tabs = SECTION_ORDER.map((key) => ({
    key,
    tabId: `jb-tab-${key}`,
    label: t(`jobBoard.nav.${key}.short`),
    count: sections[key].total,
  }));
  const showTabs = !loading && !error && totalJobs > 0;
  // The active tab's pages live in the pill itself, next to the tabs.
  const activeSection = sections[activeTab];
  const pagerProps = activeSection.totalPages > 1
    ? {
        page: activeSection.page,
        totalPages: activeSection.totalPages,
        label: t("jobBoard.sections.pagerLabel", { section: sectionTitle(activeTab) }),
        busy: loading || pagingSection === activeTab,
        onPage: (page) => goToSectionPage(activeTab, page),
      }
    : null;
  const pillPager = isPhone ? null : pagerProps;

  // After a tab switch: focus the panel heading and, only if the filters have scrolled away, bring the
  // results back under the header. Otherwise the scroll position stays.
  const toolbarRef = useRef(null);
  const switchedTab = useRef(false);
  const selectTab = (key) => {
    if (key === activeTab && explicitTab === key) return;
    switchedTab.current = true;
    explicitTabRef.current = key;
    setExplicitTab(key);
    setOpenJobId(null);
    syncUrl(pageCache.current.filters, sectionsRef.current, key);
  };
  useEffect(() => {
    if (!switchedTab.current) return;
    switchedTab.current = false;
    const heading = document.getElementById(`jb-section-${activeTab}`);
    if (!heading) return;
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const filtersOut = toolbarRef.current ? toolbarRef.current.getBoundingClientRect().bottom < 0 : false;
    heading.focus({ preventScroll: true });
    if (filtersOut || isPhone) heading.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  return (
    <div className={`jb${showTabs ? (isPhone ? " jb--has-docked-bar" : " jb--has-jumpnav") : ""}${showTabs && pillPager ? " jb--pill-pager" : ""}`}>
      <div className="jb-inner">
        {/* The top bar shows the page title as a plain paragraph, so the
            page's single h1 lives here, visible to assistive tech only. */}
        <h1 className="ds-sr-only">{t("shell.topbar.titles.browseJobs")}</h1>

        {/* From 1101px the filters become a sticky left rail beside the
            results (jobboard.css); below that they stay stacked above. */}
        <div className="jb-layout">
        <div className="jb-toolbar" ref={toolbarRef}>
          <JobSearchFilters
            filters={activeFilters}
            onChange={handleFilterChange}
            onSearch={handleSearch}
            phLocationsData={phLocationsRaw}
            preferredIndustries={preferredIndustries}
            mustHaveHiddenCount={hiddenByMustHaves}
          />
        </div>

        <div className="jb-main">
        <div className="jb-resultbar" role="status" aria-live="polite">
          {totalJobs > 0 ? t("jobBoard.resultCount", { count: totalJobs }) : t("jobBoard.noResults")}
        </div>

        {alreadyHired && (
          <div className="jb-note" role="status">
            <p>{ALREADY_HIRED_MESSAGE}</p>
          </div>
        )}

        {user && !hasSkills && totalJobs > 0 && (
          <div className="jb-note">
            <p>{t("jobBoard.noSkills")}</p>
            <button type="button" className="ds-btn ds-btn--secondary" onClick={() => navigate("/profile")}>{t("jobBoard.editProfile")}</button>
          </div>
        )}

        {loading ? (
          <div className="jb-list jb-loading" role="status" aria-live="polite">
            <span className="ds-sr-only">{t("jobBoard.loading")}</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="ds-card jb-sk-card" aria-hidden="true">
                <span className="ds-skeleton jb-sk-line jb-sk-line--sm" />
                <span className="ds-skeleton jb-sk-line jb-sk-line--lg" />
                <span className="ds-skeleton jb-sk-line" />
                <span className="ds-skeleton jb-sk-btn" />
              </div>
            ))}
          </div>
        ) : error ? (
          <StateBlock
            kind="error"
            title={t("jobBoard.errorTitle")}
            description={error}
            onRetry={() => fetchJobs(activeFilters, currentPages())}
          />
        ) : totalJobs === 0 ? (
          <StateBlock
            kind="empty"
            title={t("jobBoard.emptyTitle")}
            description={t("jobBoard.emptyBody")}
            action={
              Object.keys(activeFilters).length > 0 ? (
                <button type="button" className="ds-btn ds-btn--primary" onClick={handleReset}>
                  {t("jobBoard.clearFilters")}
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div role="tabpanel" id="jb-tabpanel" aria-labelledby={`jb-tab-${activeTab}`} className="jb-tabpanel">
              {(() => {
                const key = activeTab;
                const section = sections[key];
                const paging = pagingSection === key;
                const title = sectionTitle(key);
                return (
                  <section key={key} className={`jb-section jb-section--${key}`} aria-labelledby={`jb-section-${key}`}>
                    <header className="jb-section__head" ref={(node) => { sectionHeadRefs.current[key] = node; }}>
                      <h2 id={`jb-section-${key}`} className="jb-section__title" tabIndex={-1}>
                        {key === "preferred" && <Star size={18} aria-hidden="true" className="jb-section__star" />}
                        {title}
                      </h2>
                      <span className="jb-section__count">{t("jobBoard.sections.count", { count: section.total })}</span>
                      <p className="jb-section__subtitle">{t(`jobBoard.sections.${key}.subtitle`)}</p>
                    </header>

                    {section.total === 0 ? (
                      <StateBlock
                        kind="empty"
                        title={t(`jobBoard.tabs.empty.${key}.title`)}
                        description={t(`jobBoard.tabs.empty.${key}.body`)}
                      />
                    ) : (
                      <div className={`jb-list${refreshing || paging ? " is-refreshing" : ""}`} aria-busy={refreshing || paging}>
                        {section.items.map(renderCard)}
                      </div>
                    )}

                    {isPhone && pagerProps && (
                      <MobilePager
                        page={pagerProps.page}
                        totalPages={pagerProps.totalPages}
                        total={section.total}
                        pageSize={jobsPerPage}
                        label={pagerProps.label}
                        busy={pagerProps.busy}
                        onPage={pagerProps.onPage}
                      />
                    )}
                  </section>
                );
              })()}
            </div>

            {isPhone ? (
              <BottomTabBar tabs={tabs} activeKey={activeTab} onSelect={selectTab} panelId="jb-tabpanel" />
            ) : (
              <SectionJumpNav tabs={tabs} activeKey={activeTab} onSelect={selectTab} panelId="jb-tabpanel" pager={pillPager} />
            )}

            <ApplyModal
              isOpen={Boolean(applyModalJobId)}
              onClose={() => setApplyModalJobId(null)}
              jobId={applyModalJobId}
              preselect={reopenApply}
              job={visibleJobs.find((j) => j._id === applyModalJobId) || null}
              onSuccess={() => {
                setApplyModalJobId(null);
                fetchJobs(activeFilters, currentPages(), { refreshApplications: true });
              }}
            />
          </>
        )}
        </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState, useRef, useMemo, useId } from 'react';
import { useTranslation } from 'react-i18next';
import '../styles/jobSearchFilters.css';
import { FaSlidersH } from 'react-icons/fa';
import JobSearchBox from './JobSearchBox';
import FilterFields, { MustHavesField } from './FilterFields';
import MobileFiltersSheet from './MobileFiltersSheet';
import useMediaQuery from '../hooks/useMediaQuery';
import { useSystemOptions } from '../hooks/useSystemOptions';
import { JOB_TYPES as JOB_TYPES_FALLBACK } from '../constants/jobTypes';
import { VALID_INDUSTRIES as INDUSTRIES_FALLBACK } from '../constants/industries';
import IndustriesFilterModal from './IndustriesFilterModal';
import { normalizeIndustries } from '../utils/industrySelection';
import { flattenLocations } from '../utils/flattenLocations';
import { isSalaryRangeInvalid } from '../utils/salaryRange';
import { activeFilterKeys, clearedFilters } from '../utils/jobFilters';

// Phones: the refinements open in a bottom sheet instead of expanding in the page.
const PHONE_QUERY = '(max-width: 767px)';

/* ─── Component ─── */
// `visitor`: the signed-out public list. There is no match score to sort by and no
// qualification checklist to filter on, so those two controls are not shown.
const JobSearchFilters = ({ filters = {}, onChange, onSearch, phLocationsData, preferredIndustries = [], mustHaveHiddenCount = 0, visitor = false }) => {
  const { t } = useTranslation();
  const isPhone = useMediaQuery(PHONE_QUERY);
  // Admin-maintainable catalogs (item 11) — live from the server, with the
  // old hardcoded lists as a fallback for first paint / offline.
  const { options: JOB_TYPES } = useSystemOptions('jobType', { fallback: JOB_TYPES_FALLBACK, extra: ['Remote'] });
  const { options: INDUSTRIES } = useSystemOptions('industry', { fallback: INDUSTRIES_FALLBACK });

  const locations = useMemo(
    () => (phLocationsData ? flattenLocations(phLocationsData) : []),
    [phLocationsData]
  );

  const ids = {
    keyword: useId(),
    panel: useId(),
  };

  const minRef = useRef(null);
  // Narrow containers: everything except the keyword search lives in a
  // collapsible panel (always shown when wide, via CSS).
  const [panelOpen, setPanelOpen] = useState(false);
  const toggleRef = useRef(null);
  // Phones: the bottom sheet. Switching to a wide screen closes it and shows the inline panel again.
  const [sheetOpen, setSheetOpen] = useState(false);
  if (!isPhone && sheetOpen) setSheetOpen(false);

  /* ─── Helpers ─── */
  const updateFilter = (key, value) => {
    if (onChange) onChange({ ...filters, [key]: value });
  };

  const selectedIndustries = normalizeIndustries(filters.industry);
  const [industriesOpen, setIndustriesOpen] = useState(false);

  // Every search goes through here: an inverted salary range never reaches
  // the server (the error under the salary boxes explains why).
  const runSearch = (nextFilters, { focusOnInvalid = false } = {}) => {
    if (isSalaryRangeInvalid(nextFilters.salaryMin, nextFilters.salaryMax)) {
      // Only an explicit Search press moves focus to the salary boxes; a select
      // or chip change just leaves the error showing and the old results in place.
      if (focusOnInvalid) {
        setPanelOpen(true);
        minRef.current?.focus();
      }
      return;
    }
    if (onSearch) onSearch(nextFilters);
  };

  // A change that applies at once (selects, chips, checkbox, modal Apply,
  // suggestion pick): update the filters and search with the new values, no
  // waiting for the typing debounce.
  const commit = (nextFilters) => {
    if (onChange) onChange(nextFilters);
    runSearch(nextFilters);
  };

  // Apply takes effect straight away (like the must-haves switch), so the
  // chosen industries are never left half-applied behind a closed dialog.
  const applyIndustries = (next) => {
    setIndustriesOpen(false);
    commit({ ...filters, industry: next });
  };

  // "Show results" in the phone sheet: apply the draft in one go and close. An inverted salary range
  // keeps the sheet open (the error under the salary boxes explains why).
  const applyFromSheet = (draft) => {
    if (isSalaryRangeInvalid(draft.salaryMin, draft.salaryMax)) return false;
    commit(draft);
    setSheetOpen(false);
    return true;
  };

  /* ─── Submit / Clear ─── */
  // Return focus to the toggle after collapsing, but only when the toggle is
  // actually on screen (it is display:none when the container is wide).
  const closePanel = () => {
    setPanelOpen(false);
    const toggle = toggleRef.current;
    if (toggle && toggle.offsetParent !== null) toggle.focus();
  };

  // The Search button and Enter in the keyword box commit at once: no debounce,
  // suggestions close, and the mobile keyboard is dismissed.
  const handleSubmit = (e) => {
    e.preventDefault();
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    if (panelOpen && !isSalaryRangeInvalid(filters.salaryMin, filters.salaryMax)) closePanel();
    runSearch(filters, { focusOnInvalid: true });
  };

  // Esc collapses the panel (the location suggestions take the first Esc themselves).
  const handleKeyDown = (e) => {
    if (e.key !== 'Escape') return;
    if (panelOpen) {
      e.stopPropagation();
      closePanel();
    }
  };

  const handleClear = () => {
    const next = clearedFilters(filters);
    if (onChange) onChange(next);
    if (onSearch) onSearch(next);
  };

  const mustHavesOn = filters.onlyMeetsRequired === true || filters.onlyMeetsRequired === 'true';
  // How many refinements are set (the badge on the narrow Filters button, and
  // whether Clear filters shows). The keyword and sort order are not filters.
  const activeCount = activeFilterKeys(filters).length;

  return (
    <>
    <form
      className={`job-search-filters${isPhone ? ' jsf--sheet' : ''}`}
      role="search"
      aria-label={t('jobBoard.filtersLabel')}
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      autoComplete="off"
    >
      <label htmlFor={ids.keyword} className="ds-sr-only">{t('jobBoard.filters.search')}</label>

      {/* Primary search — always visible, at every width */}
      <div className="jsf-bar">
        <JobSearchBox
          id={ids.keyword}
          value={filters.q || ''}
          placeholder={t('jobBoard.filters.keywordPlaceholder')}
          onChange={(q) => updateFilter('q', q)}
          onCommit={(q) => commit({ ...filters, q })}
        />

        <button type="submit" className="ds-btn ds-btn--primary filter-submit-btn">
          <span className="jsf-submit-long">{t('jobBoard.filters.search')}</span>
          <span className="jsf-submit-short">{t('jobBoard.filters.searchShort')}</span>
        </button>
      </div>

      <button
        type="button"
        ref={toggleRef}
        className="ds-btn ds-btn--secondary jsf-toggle"
        {...(isPhone
          ? { 'aria-haspopup': 'dialog', 'aria-expanded': sheetOpen }
          : { 'aria-expanded': panelOpen, 'aria-controls': ids.panel })}
        onClick={() => (isPhone ? setSheetOpen(true) : setPanelOpen((open) => !open))}
      >
        <FaSlidersH aria-hidden="true" />
        <span>{t('jobBoard.filters.filtersButton')}</span>
        {activeCount > 0 && (
          <span className="ds-badge ds-badge--gold jsf-count">
            {activeCount}
            <span className="ds-sr-only"> {t('jobBoard.filters.selectedSr')}</span>
          </span>
        )}
      </button>

      {/* Refinements — collapsible in narrow containers, static when wide. Phones have the sheet instead. */}
      {!isPhone && (
      <div id={ids.panel} className={`jsf-panel ${panelOpen ? 'is-open' : ''}`}>
        <FilterFields
          filters={filters}
          onChange={(next) => onChange && onChange(next)}
          onCommit={commit}
          locations={locations}
          jobTypes={JOB_TYPES}
          visitor={visitor}
          minRef={minRef}
          selectedIndustries={selectedIndustries}
          onOpenIndustries={() => setIndustriesOpen(true)}
        />

        <div className="jsf-footer">
          {!visitor && (
            <MustHavesField checked={mustHavesOn} onChange={(on) => commit({ ...filters, onlyMeetsRequired: on })} />
          )}
          {!visitor && mustHavesOn && mustHaveHiddenCount > 0 && (
            <span className="must-haves-hidden-count">
              {t('jobBoard.filters.hiddenCount', { count: mustHaveHiddenCount })}
            </span>
          )}
          {activeCount > 0 && (
            <button type="button" className="jsf-clear" onClick={handleClear}>
              {t('jobBoard.clearFilters')}
            </button>
          )}
          {/* Second submit for the collapsed layout, where the main Search
              button may have scrolled out of view. Hidden when wide. */}
          <button type="submit" className="ds-btn ds-btn--primary jsf-apply">
            {t('jobBoard.filters.showResults')}
          </button>
        </div>
      </div>
      )}
    </form>
    {isPhone ? (
      sheetOpen && (
        <MobileFiltersSheet
          filters={filters}
          onApply={applyFromSheet}
          onClose={() => setSheetOpen(false)}
          locations={locations}
          jobTypes={JOB_TYPES}
          industryOptions={INDUSTRIES}
          preferredIndustries={preferredIndustries}
          visitor={visitor}
          mustHaveHiddenCount={mustHaveHiddenCount}
        />
      )
    ) : (
      <IndustriesFilterModal
        isOpen={industriesOpen}
        onClose={() => setIndustriesOpen(false)}
        selected={selectedIndustries}
        preferred={preferredIndustries}
        options={INDUSTRIES}
        onApply={applyIndustries}
      />
    )}
    </>
  );
};

export default JobSearchFilters;

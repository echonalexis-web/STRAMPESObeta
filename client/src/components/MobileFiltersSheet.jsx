import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import FilterFields, { MustHavesField } from "./FilterFields";
import IndustriesFilterModal from "./IndustriesFilterModal";
import BottomSheet from "./BottomSheet";
import { normalizeIndustries } from "../utils/industrySelection";
import { clearedFilters } from "../utils/jobFilters";
import "../styles/mobileFiltersSheet.css";

// Job search filters as a bottom sheet (phones). Edits go into a draft that starts from the applied
// filters every time the sheet opens. "Show results" applies it; closing any other way throws it away.
//   onApply(draft) -> true when it was applied (false keeps the sheet open, e.g. an invalid salary range)
export default function MobileFiltersSheet({
  filters,
  onApply,
  onClose,
  locations,
  jobTypes,
  industryOptions,
  preferredIndustries,
  visitor = false,
  mustHaveHiddenCount = 0,
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(filters);
  const [industriesOpen, setIndustriesOpen] = useState(false);
  const minRef = useRef(null);

  const edit = (next) => setDraft(next);
  const industries = normalizeIndustries(draft.industry);
  const mustHavesOn = draft.onlyMeetsRequired === true || draft.onlyMeetsRequired === "true";

  const reset = () => setDraft({ ...clearedFilters(draft), sortBy: visitor ? "newest" : "" });
  const showResults = () => {
    if (onApply(draft)) return;
    minRef.current?.focus();
  };

  return (
    <BottomSheet
      title={t("jobBoard.filters.filtersButton")}
      closeLabel={t("jobBoard.filters.sheet.close")}
      onClose={onClose}
      className="mfs"
      bodyClassName="mfs__body"
      footer={
        <div className="mfs__footer">
          <button type="button" className="mfs__reset" onClick={reset}>{t("jobBoard.filters.sheet.reset")}</button>
          <button type="button" className="mfs__apply" onClick={showResults}>{t("jobBoard.filters.showResults")}</button>
        </div>
      }
      layers={
        // The industries picker opens as a layer above the sheet; its Apply only changes the draft.
        <IndustriesFilterModal
          isOpen={industriesOpen}
          onClose={() => setIndustriesOpen(false)}
          selected={industries}
          preferred={preferredIndustries}
          options={industryOptions}
          onApply={(next) => {
            setIndustriesOpen(false);
            edit({ ...draft, industry: next });
          }}
        />
      }
    >
      <FilterFields
        variant="sheet"
        filters={draft}
        onChange={edit}
        onCommit={edit}
        locations={locations}
        jobTypes={jobTypes}
        visitor={visitor}
        minRef={minRef}
        selectedIndustries={industries}
        onOpenIndustries={() => setIndustriesOpen(true)}
      />
      {!visitor && (
        <>
          <MustHavesField className="mfs__musthaves" checked={mustHavesOn} onChange={(on) => edit({ ...draft, onlyMeetsRequired: on })} />
          {mustHavesOn && mustHaveHiddenCount > 0 && (
            <span className="must-haves-hidden-count">{t("jobBoard.filters.hiddenCount", { count: mustHaveHiddenCount })}</span>
          )}
        </>
      )}
    </BottomSheet>
  );
}

import { useEffect, useMemo, useState } from "react";
import { alphabetize } from "../utils/alphabetize";
import { useTranslation } from "react-i18next";
import { FaChevronDown, FaExclamationTriangle, FaMagic, FaPlus, FaRegSave, FaTimes } from "react-icons/fa";
import "../styles/qualifications-editor.css";
import QualificationPicker from "./QualificationPicker";
import SkillPickerSheet from "./SkillPickerSheet";
import useMediaQuery from "../hooks/useMediaQuery";
import InfoPopover from "./InfoPopover";
import { catalogItemsFor } from "../utils/skillCatalog";
import {
  MAX_SKILL_QUALIFICATIONS,
  STATIC_TEMPLATES,
  countSkillQualifications,
  foldType,
  isSkillType,
  normalizeQualification,
  normalizeQualifications,
  suggestTemplateForTitle,
} from "../utils/qualifications";
import {
  STEP_IDS,
  canChooseRequired,
  countsByStep,
  groupActiveItems,
  newItemShape,
  requiredDocumentCount,
  withPersonalSkillsPreferred,
} from "../utils/qualificationSteps";

const GROUP_FOR_ITEM = { tesda: "tesda", clearances: "clearance" };

// The list each section's picker searches, read from the shared skills catalog (the same one the jobseeker
// Skills step uses). A skill shows its group as a small hint.
const SECTION_ITEMS = Object.fromEntries(STEP_IDS.map((id) => [id, catalogItemsFor(id)]));

// How many Required items before the strictness label warns that the bar
// may be too high for most candidates to clear.
const STRICTNESS_WARN_AT = 6;
const STRICTNESS_BALANCED_AT = 3;

const dedupeKey = (item) => `${foldType(item.type)}::${String(item.value).trim().toLowerCase()}`;

const sameItem = (item, value, type) =>
  foldType(item.type) === foldType(type) &&
  String(item.value).trim().toLowerCase() === String(value).trim().toLowerCase();

const strictnessTier = (requiredCount) => {
  if (requiredCount >= STRICTNESS_WARN_AT) return "Narrow";
  if (requiredCount >= STRICTNESS_BALANCED_AT) return "Balanced";
  return "Broad";
};

/**
 * Qualifications for a vacancy. One panel, three sections (Personal skills, TESDA &
 * Certifications, Government clearances), all visible at once. Each section has a search-and-pick
 * box; what you choose is listed right under it. Documents are Required or Preferred, personal
 * skills are always Preferred. The saved shape is unchanged: { type, value, optional, order, group? }.
 */
export default function QualificationsEditor({
  value,
  qualifications, // legacy prop name — tolerated so old callers still seed correctly
  onChange,
  disabled = false,
  label = "Qualifications",
  required = false,
  showTemplates = true,
  templates = null,
  jobTitleHint = "",
  onSaveTemplate = null,
}) {
  const incomingValue = Array.isArray(value)
    ? value
    : Array.isArray(qualifications)
    ? qualifications
    : [];
  // A personal skill is always Preferred: an old posting, draft or template opens with its
  // skills shown as Preferred and saves them that way on the next change.
  const safeValue = useMemo(() => withPersonalSkillsPreferred(normalizeQualifications(incomingValue)), [incomingValue]);

  const resolvedTemplates = useMemo(() => {
    if (Array.isArray(templates) && templates.length) return templates;
    return STATIC_TEMPLATES;
  }, [templates]);

  const { t } = useTranslation();
  // A section is open when it holds items; the person's own open/close choice wins over that.
  const [openChoice, setOpenChoice] = useState({});
  const [capNotice, setCapNotice] = useState("");
  const isPhone = useMediaQuery("(max-width: 767px)");
  const [skillsSheetOpen, setSkillsSheetOpen] = useState(false);
  const [showTemplateSave, setShowTemplateSave] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [saveError, setSaveError] = useState("");

  const suggestion = useMemo(() => {
    if (safeValue.length > 0) return null;
    return suggestTemplateForTitle(resolvedTemplates, jobTitleHint);
  }, [safeValue.length, resolvedTemplates, jobTitleHint]);

  const skillCount = countSkillQualifications(safeValue);
  const skillCapReached = skillCount >= MAX_SKILL_QUALIFICATIONS;

  useEffect(() => {
    if (!capNotice) return undefined;
    const timer = setTimeout(() => setCapNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [capNotice]);

  const hasItem = (itemValue, itemType) => safeValue.some((item) => sameItem(item, itemValue, itemType));

  // Single entry point for adding one or more items at once (a pick, a typed custom item, or a
  // whole template's worth). Applies instantly and enforces the skill cap along the way instead
  // of letting a bulk add silently blow past it.
  const addItems = (incoming, base = safeValue) => {
    const seen = new Set(base.map(dedupeKey));
    let runningSkillCount = countSkillQualifications(base);
    let skippedForCap = false;
    const toAdd = [];

    incoming.forEach((raw) => {
      // Picked from the catalog or typed: either way it is tied to its catalog id (or a custom entry).
      const ref = normalizeQualification({ type: raw.type, value: raw.value, group: raw.group, skillId: raw.skillId });
      const item = {
        type: foldType(raw.type),
        value: ref.value,
        optional: isSkillType(raw.type) ? true : Boolean(raw.optional),
        ...(raw.group ? { group: raw.group } : {}),
        ...(ref.skillId ? { skillId: ref.skillId } : {}),
        ...(ref.custom ? { custom: true } : {}),
      };
      if (!item.value) return;
      const key = dedupeKey(item);
      if (seen.has(key)) return;
      if (isSkillType(item.type)) {
        if (runningSkillCount >= MAX_SKILL_QUALIFICATIONS) {
          skippedForCap = true;
          return;
        }
        runningSkillCount += 1;
      }
      seen.add(key);
      toAdd.push(item);
    });

    if (skippedForCap) {
      setCapNotice(`Skill limit reached — you can add up to ${MAX_SKILL_QUALIFICATIONS} skills.`);
    }
    if (!toAdd.length) return;

    const next = [...base, ...toAdd].map((item, index) => ({ ...item, order: index }));
    onChange(next);
  };

  // Done in the skills picker sheet: drop the unticked skills and add the newly ticked ones in one change
  // (new skills get the same default as typed ones, and the skill cap still applies).
  const applySkillDraft = ({ toAdd, toRemove }) => {
    const kept = safeValue.filter((item) => !toRemove.some((gone) => sameItem(item, gone.value, gone.type)));
    if (toAdd.length) addItems(toAdd.map((item) => ({ ...newItemShape("skills"), ...item, optional: true })), kept);
    else onChange(kept.map((item, index) => ({ ...item, order: index })));
  };

  const removeItem = (index) => {
    onChange(safeValue.filter((_, i) => i !== index).map((item, i) => ({ ...item, order: i })));
  };

  const setLevel = (index, optional) => {
    // Personal skills have no Required control; only documents can change level.
    onChange(safeValue.map((item, i) => (i === index && !isSkillType(item.type) ? { ...item, optional } : item)));
  };

  // A listed item: tick adds it, tick again removes it. New documents start as Required.
  const toggleListed = (sectionId, item) => {
    if (hasItem(item.value, item.type)) {
      onChange(safeValue.filter((existing) => !sameItem(existing, item.value, item.type)).map((existing, index) => ({ ...existing, order: index })));
      return;
    }
    const group = GROUP_FOR_ITEM[sectionId];
    addItems([{ type: item.type, value: item.value, skillId: item.skillId, optional: !canChooseRequired(sectionId), ...(group ? { group } : {}) }]);
  };

  // Text that is not in the list becomes the section's own kind of item.
  const addCustom = (sectionId, text) => {
    addItems([{ ...newItemShape(sectionId), value: text, optional: !canChooseRequired(sectionId) }]);
  };

  const applySuggestion = () => {
    if (!suggestion) return;
    addItems(normalizeQualifications(suggestion.items));
  };

  const loadTemplate = (id) => {
    const template = resolvedTemplates.find((tpl) => String(tpl.id) === String(id));
    if (template) addItems(normalizeQualifications(template.items));
  };

  const handleSaveTemplate = async () => {
    if (!onSaveTemplate) return;
    const name = templateName.trim();
    if (!name) {
      setSaveError("Give the template a name");
      return;
    }
    if (!safeValue.length) {
      setSaveError("Add at least one requirement first");
      return;
    }
    setSavingTemplate(true);
    setSaveError("");
    try {
      await onSaveTemplate({ name, items: safeValue });
      setShowTemplateSave(false);
      setTemplateName("");
    } catch (err) {
      setSaveError(err?.response?.data?.message || "Could not save template");
    } finally {
      setSavingTemplate(false);
    }
  };

  const sectionCounts = countsByStep(safeValue);
  // Once a section holds something it stays open, even if the person later removes everything in it.
  const toOpen = STEP_IDS.filter((id) => sectionCounts[id] > 0 && openChoice[id] === undefined);
  if (toOpen.length) setOpenChoice((prev) => ({ ...prev, ...Object.fromEntries(toOpen.map((id) => [id, true])) }));
  const activeGroups = groupActiveItems(safeValue);
  // The Broad / Balanced / Narrow label counts required documents (personal skills are never required).
  const requiredCount = requiredDocumentCount(safeValue);
  const strictness = strictnessTier(requiredCount);

  return (
    <div className="qe">
      {label && (
        <div className="qe-label">
          {label}
          {required && <span className="qe-req-star"> *</span>}
        </div>
      )}

      {suggestion && (
        <button type="button" className="qe-suggestion" onClick={applySuggestion} disabled={disabled}>
          <FaMagic /> Use the <strong>{suggestion.name}</strong> template for &ldquo;{jobTitleHint}&rdquo;?
        </button>
      )}

      {showTemplates && resolvedTemplates.length > 0 && (
        <div className="qe-templates">
          <label htmlFor="qe-template-select">Start from a template</label>
          <select
            id="qe-template-select"
            value=""
            disabled={disabled}
            onChange={(event) => loadTemplate(event.target.value)}
          >
            <option value="">Choose a template to fill this in…</option>
            {alphabetize(resolvedTemplates, (tpl) => tpl.name).map((tpl) => (
              <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
            ))}
          </select>
        </div>
      )}

      <div className="qe-summary" role="status">
        <span>
          <strong>{safeValue.length}</strong> {safeValue.length === 1 ? "qualification" : "qualifications"} added
        </span>
        <span className={`qe-strictness qe-strictness--${strictness.toLowerCase()}`}>
          {strictness === "Narrow" && <FaExclamationTriangle aria-hidden="true" />}
          {strictness} ({requiredCount} required)
        </span>
      </div>
      <p className="qe-rule">Required items filter candidates out. Preferred items only help rank them.</p>
      {strictness === "Narrow" && (
        <p className="qe-strictness-warning">
          {requiredCount} required items may filter out otherwise-qualified candidates. Consider
          marking some as Preferred instead.
        </p>
      )}

      {STEP_IDS.map((id) => {
        const entries = activeGroups[id];
        const open = openChoice[id] ?? sectionCounts[id] > 0;
        const bodyId = `qe-sec-${id}`;
        const isSkills = id === "skills";
        return (
          <section key={id} className="qe-sec">
            <h4 className="qe-sec__title">
              <button
                type="button"
                className="qe-sec__head"
                aria-expanded={open}
                aria-controls={bodyId}
                onClick={() => setOpenChoice((prev) => ({ ...prev, [id]: !open }))}
              >
                <span className="qe-sec__name">{t(`qualSteps.steps.${id}`)}</span>
                <span className="qe-count">{sectionCounts[id]}</span>
                <FaChevronDown className="qe-sec__chevron" aria-hidden="true" />
              </button>
              <InfoPopover label={`About ${t(`qualSteps.steps.${id}`)}`}>
                <p>{t(`qualSteps.explain.${id}`)}</p>
              </InfoPopover>
            </h4>

            {open && (
              <div id={bodyId} className="qe-sec__body">
                {isSkills && isPhone ? (
                  <button type="button" className="qe-add-skills" onClick={() => setSkillsSheetOpen(true)} disabled={disabled} aria-haspopup="dialog">
                    <FaPlus aria-hidden="true" /> Add skills
                  </button>
                ) : (
                <QualificationPicker
                  items={SECTION_ITEMS[id]}
                  chosen={(item) => hasItem(item.value, item.type)}
                  blocked={(item) => isSkills && isSkillType(item.type) && skillCapReached}
                  onToggle={(item) => toggleListed(id, item)}
                  onAddCustom={(text) => addCustom(id, text)}
                  placeholder={isSkills ? "Search or type a skill, then press Enter…" : "Search or type a name, then press Enter…"}
                  ariaLabel={`Add ${t(`qualSteps.steps.${id}`)}`}
                  disabled={disabled}
                />
                )}

                {isSkills && capNotice && (
                  <div className="qe-cap-notice">
                    <FaExclamationTriangle aria-hidden="true" /> {capNotice}
                  </div>
                )}

                {entries.length === 0 ? (
                  <p className="qe-sec__empty">{t("qualSteps.noneAdded")}</p>
                ) : (
                  <ul className="qe-rows">
                    {entries.map(({ item, index }) => {
                      const preferred = Boolean(item.optional);
                      const fixed = isSkillType(item.type);
                      return (
                        <li key={`${item.type}-${item.value}-${index}`} className="qe-row">
                          <span className="qe-row__value">{item.value}</span>
                          {fixed ? (
                            <span className="qe-row__fixed">Preferred</span>
                          ) : (
                            <span className="qe-level" role="group" aria-label={`${item.value}: level`}>
                              <button
                                type="button"
                                className={`qe-level__btn ${!preferred ? "is-active" : ""}`}
                                aria-pressed={!preferred}
                                onClick={() => setLevel(index, false)}
                                disabled={disabled}
                              >
                                Required
                              </button>
                              <button
                                type="button"
                                className={`qe-level__btn ${preferred ? "is-active" : ""}`}
                                aria-pressed={preferred}
                                onClick={() => setLevel(index, true)}
                                disabled={disabled}
                              >
                                Preferred
                              </button>
                            </span>
                          )}
                          <button
                            type="button"
                            className="qe-row__remove"
                            onClick={() => removeItem(index)}
                            disabled={disabled}
                            aria-label={`Remove ${item.value}`}
                          >
                            <FaTimes aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </section>
        );
      })}

      {skillsSheetOpen && (
        <SkillPickerSheet
          title="Select personal skills"
          items={SECTION_ITEMS.skills}
          current={activeGroups.skills.map((entry) => entry.item)}
          max={MAX_SKILL_QUALIFICATIONS}
          onApply={applySkillDraft}
          onClose={() => setSkillsSheetOpen(false)}
        />
      )}

      {onSaveTemplate && (
        <div className="qe-save-template">
          {showTemplateSave ? (
            <div className="qe-save-template-form">
              <input
                type="text"
                value={templateName}
                placeholder="Template name, e.g. Kitchen Staff…"
                aria-label="Template name"
                onChange={(event) => setTemplateName(event.target.value)}
                disabled={savingTemplate}
              />
              <button
                type="button"
                className="qe-ghost-btn"
                onClick={handleSaveTemplate}
                disabled={savingTemplate || !templateName.trim()}
              >
                {savingTemplate ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                className="qe-ghost-btn"
                onClick={() => {
                  setShowTemplateSave(false);
                  setSaveError("");
                }}
                disabled={savingTemplate}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="qe-link-btn"
              onClick={() => {
                setShowTemplateSave(true);
                setTemplateName("");
                setSaveError("");
              }}
              disabled={safeValue.length === 0}
            >
              <FaRegSave /> Save these as a reusable template
            </button>
          )}
          {saveError && <div className="qe-save-template-error">{saveError}</div>}
        </div>
      )}
    </div>
  );
}

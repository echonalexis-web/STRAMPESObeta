// SPES grade-based criteria, by educational level: the one place that decides which
// grade an applicant gives, on which scale, and what counts as meeting the minimum.
// The level is never chosen by hand: it comes from the applicant's grade or year
// level (the `gradeLevel` they pick on the form, e.g. "Grade 11" or "2nd Year").
//
// The client mirrors this in client/src/utils/spesGrading.js; change both together.
//
// THRESHOLDS ARE THE USUAL PHILIPPINE PASSING MARKS, not a confirmed SPES rule: PESO
// should confirm them. Nothing here rejects an application: a grade below the mark is
// shown to staff as "below the usual passing mark, for staff review" and staff decide.
// Change them with the env vars named below, no code change needed.

const numberFromEnv = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
};

const LEVELS = Object.freeze({ HIGH_SCHOOL: "highschool", COLLEGE: "college" });

// Assumed minimums (to confirm).
// High school: general average of at least 75 (DepEd's passing grade).
const MIN_HS_GENERAL_AVERAGE_PERCENT = numberFromEnv("SPES_MIN_HS_GENERAL_AVERAGE", 75);
// College / TVET, percent scale: GWA of at least 75.
const MIN_COLLEGE_GWA_PERCENT = numberFromEnv("SPES_MIN_COLLEGE_GWA_PERCENT", 75);
// College / TVET, 1.0 to 5.0 scale (1.0 is highest): GWA of at most 3.0 (the usual passing mark).
const MAX_COLLEGE_GWA_ONE_TO_FIVE = numberFromEnv("SPES_MAX_COLLEGE_GWA_ONE_TO_FIVE", 3.0);

const SCALES = Object.freeze({
  percent: { min: 0, max: 100, higherIsBetter: true },
  one_to_five: { min: 1, max: 5, higherIsBetter: false },
});

// What each level is graded on. `basis` names the grade; the value is stored in the
// application's existing `gwa` / `gwaScale` fields. `minimum` is the pass mark per scale.
const CRITERIA = Object.freeze({
  [LEVELS.HIGH_SCHOOL]: {
    level: LEVELS.HIGH_SCHOOL,
    basis: "general_average",
    scales: ["percent"],
    defaultScale: "percent",
    minimum: { percent: MIN_HS_GENERAL_AVERAGE_PERCENT },
    invalidCode: "SPES_GENERAL_AVERAGE_INVALID",
    invalidMessage: "Enter a valid general average from 0 to 100.",
  },
  [LEVELS.COLLEGE]: {
    level: LEVELS.COLLEGE,
    basis: "gwa",
    scales: ["percent", "one_to_five"],
    defaultScale: "percent",
    minimum: { percent: MIN_COLLEGE_GWA_PERCENT, one_to_five: MAX_COLLEGE_GWA_ONE_TO_FIVE },
    invalidCode: "SPES_GWA_INVALID",
    invalidMessage: "Choose a GWA scale and enter a valid GWA.",
  },
});

const LEVEL_INVALID = {
  code: "SPES_LEVEL_INVALID",
  message: "Choose your grade level (Grade 9 to 12) or year level (1st to 5th year).",
};

// "Grade 9" to "Grade 12" is high school; "1st Year" to "5th Year" is college / TVET.
// Anything else (empty, free text from an older application) has no level.
// TVET courses are often counted in months or semesters, not years, so college / TVET
// applicants can pick this instead of a year. It is graded as college.
const TVET_OTHER_OPTION = "TVET / Other program";

const classifyLevel = (gradeLevel) => {
  const text = String(gradeLevel ?? "").trim();
  if (/^grade\s*(7|8|9|10|11|12)$/i.test(text)) return LEVELS.HIGH_SCHOOL;
  if (/^([1-6])(st|nd|rd|th)\s*year$/i.test(text)) return LEVELS.COLLEGE;
  if (text.toLowerCase() === TVET_OTHER_OPTION.toLowerCase()) return LEVELS.COLLEGE;
  return null;
};

const criteriaFor = (level) => CRITERIA[level] || null;

const hasValue = (value) => value !== undefined && value !== null && value !== "";

const withinScale = (value, scale) => {
  const range = SCALES[scale];
  return Boolean(range) && Number.isFinite(value) && value >= range.min && value <= range.max;
};

// Does this grade meet the minimum for its level and scale? null when it cannot be told.
const meetsMinimum = (criteria, value, scale) => {
  const min = criteria?.minimum?.[scale];
  if (!Number.isFinite(min) || !Number.isFinite(value)) return null;
  return SCALES[scale].higherIsBetter ? value >= min : value <= min;
};

// Checks the grade an applicant typed against the criteria for their level. Returns
// { ok: true, level, gwa, gwaScale } or { ok: false, code, message }. Never throws.
const validateGradeInput = ({ gradeLevel, gwa, gwaScale } = {}) => {
  const level = classifyLevel(gradeLevel);
  if (!level) return { ok: false, ...LEVEL_INVALID };
  const criteria = criteriaFor(level);
  const bad = { ok: false, code: criteria.invalidCode, message: criteria.invalidMessage };

  // High school has one scale. A client that sends none gets the default; any other
  // scale is not valid for that level.
  const scale = hasValue(gwaScale) ? String(gwaScale).trim() : criteria.defaultScale;
  if (!criteria.scales.includes(scale)) return bad;
  if (!hasValue(gwa)) return bad;
  const value = Number(gwa);
  if (!withinScale(value, scale)) return bad;
  return { ok: true, level, gwa: value, gwaScale: scale };
};

// What staff see for a saved application: the level, the grade it is judged on, and
// whether it meets the minimum. Safe on old or incomplete rows.
const evaluateGrade = (application) => {
  const level = classifyLevel(application?.gradeLevel);
  const criteria = criteriaFor(level);
  if (!criteria) {
    return { level: null, basis: null, value: null, scale: null, minimum: null, meetsMinimum: null, problem: "LEVEL_UNKNOWN" };
  }
  const value = hasValue(application.gwa) ? Number(application.gwa) : null;
  const scale = SCALES[application.gwaScale] ? application.gwaScale : criteria.scales.length === 1 ? criteria.defaultScale : null;
  const problem = value === null ? "GRADE_MISSING" : scale === null || !withinScale(value, scale) || !criteria.scales.includes(scale) ? "GRADE_INVALID" : null;
  return {
    level,
    basis: criteria.basis,
    value: problem ? null : value,
    scale: problem ? null : scale,
    minimum: scale && Number.isFinite(criteria.minimum[scale]) ? criteria.minimum[scale] : null,
    meetsMinimum: problem ? null : meetsMinimum(criteria, value, scale),
    problem,
  };
};

module.exports = {
  LEVELS,
  TVET_OTHER_OPTION,
  SCALES,
  CRITERIA,
  MIN_HS_GENERAL_AVERAGE_PERCENT,
  MIN_COLLEGE_GWA_PERCENT,
  MAX_COLLEGE_GWA_ONE_TO_FIVE,
  classifyLevel,
  criteriaFor,
  validateGradeInput,
  evaluateGrade,
};

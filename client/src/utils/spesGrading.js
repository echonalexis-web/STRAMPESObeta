// SPES grade criteria by educational level. Mirrors server/config/spesGrading.js; the
// server is the authority and re-validates everything. Change both together.
//
// The level is never picked by hand: it follows the grade or year level the applicant
// chooses ("Grade 9" to "Grade 12" is high school, "1st Year" to "5th Year" is college).

export const LEVELS = Object.freeze({ HIGH_SCHOOL: "highschool", COLLEGE: "college" });

export const GRADE_SCALES = Object.freeze({
  percent: { min: 0, max: 100, step: "0.01" },
  one_to_five: { min: 1, max: 5, step: "0.01" },
});

// What each level is graded on and which scales it may use.
const CRITERIA = Object.freeze({
  [LEVELS.HIGH_SCHOOL]: {
    level: LEVELS.HIGH_SCHOOL,
    basis: "general_average",
    scales: ["percent"],
    defaultScale: "percent",
    invalidCode: "SPES_GENERAL_AVERAGE_INVALID",
  },
  [LEVELS.COLLEGE]: {
    level: LEVELS.COLLEGE,
    basis: "gwa",
    scales: ["percent", "one_to_five"],
    defaultScale: "percent",
    invalidCode: "SPES_GWA_INVALID",
  },
});

// TVET courses are often counted in months or semesters, not years; this option stands
// in for the year. It is graded as college.
export const TVET_OTHER_OPTION = "TVET / Other program";

export const classifyLevel = (gradeLevel) => {
  const text = String(gradeLevel ?? "").trim();
  if (/^grade\s*(7|8|9|10|11|12)$/i.test(text)) return LEVELS.HIGH_SCHOOL;
  if (/^([1-6])(st|nd|rd|th)\s*year$/i.test(text)) return LEVELS.COLLEGE;
  if (text.toLowerCase() === TVET_OTHER_OPTION.toLowerCase()) return LEVELS.COLLEGE;
  return null;
};

export const gradeCriteriaFor = (level) => CRITERIA[level] || null;

// "" when the grade is acceptable, otherwise the error code the server would answer with.
export const gradeProblem = ({ gradeLevel, gwa, gwaScale }) => {
  const level = classifyLevel(gradeLevel);
  if (!level) return "SPES_LEVEL_INVALID";
  const criteria = CRITERIA[level];
  const scale = gwaScale || criteria.defaultScale;
  if (!criteria.scales.includes(scale)) return criteria.invalidCode;
  const range = GRADE_SCALES[scale];
  const n = Number(gwa);
  if (gwa === "" || gwa === undefined || gwa === null || !Number.isFinite(n) || n < range.min || n > range.max) {
    return criteria.invalidCode;
  }
  return "";
};

// The grade line staff and applicants read: "General average 88" or "GWA 1.75".
export const gradeLabelKey = (level) =>
  level === LEVELS.HIGH_SCHOOL ? "spes.apply.generalAverage" : "spes.apply.gwa";

export const scaleLabelKey = (scale) =>
  scale === "one_to_five" ? "spes.apply.scaleOneToFive" : "spes.apply.scalePercent";

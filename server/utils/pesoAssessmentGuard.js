// Validation for the staff-written "For use of PESO only" block of NSRP Form 1 Rev 3
// ("Eligible for public employment services?" and "Assessed by"). Used only by the
// admin route; the jobseeker save path never reads pesoAssessment.
//
//   eligibleFor   array of PESO_PROGRAMS, de-duplicated; [] is allowed (not eligible / cleared)
//   othersLabel   required when "Others" is ticked (max 80), cleared (null) when it is not
//   assessedBy    printed name of the assessor, typed by staff (max 120); required when
//                 eligibleFor is not empty. It is not taken from the caller's token.
//
// assessedAt is never read from the body: the route stamps it.
const { OTHERS, PESO_PROGRAMS } = require("../data/nsrpOptions");
const { tidyText } = require("./profileText");

const MAX_OTHERS_LABEL = 80;
const MAX_ASSESSOR = 120;

const bad = (field, code, message) => ({ ok: false, error: { code, message, field } });

/**
 * @returns {{ ok: true, value: { eligibleFor: string[], othersLabel: string|null, assessedBy: string|null } }
 *          | { ok: false, error: { code, message, field } }}
 */
const guardPesoAssessment = (body) => {
  const raw = body || {};

  const list = raw.eligibleFor;
  if (!Array.isArray(list) || list.some((v) => typeof v !== "string")) {
    return bad("eligibleFor", "ENUM_INVALID", "Choose programs from the list.");
  }
  const eligibleFor = [...new Set(list.map((v) => v.trim()).filter(Boolean))];
  if (!eligibleFor.every((v) => PESO_PROGRAMS.includes(v))) {
    return bad("eligibleFor", "ENUM_INVALID", "That program is not allowed.");
  }

  let othersLabel = null;
  if (eligibleFor.includes(OTHERS)) {
    if (raw.othersLabel !== undefined && raw.othersLabel !== null && typeof raw.othersLabel !== "string") {
      return bad("othersLabel", "OTHER_REQUIRED", "Please specify the other program.");
    }
    const label = tidyText(raw.othersLabel, 10000);
    if (!label) return bad("othersLabel", "OTHER_REQUIRED", "Please specify the other program.");
    if (label.length > MAX_OTHERS_LABEL) {
      return bad("othersLabel", "TEXT_TOO_LONG", `Keep it to ${MAX_OTHERS_LABEL} characters or fewer.`);
    }
    othersLabel = label;
  }

  let assessedBy = null;
  if (raw.assessedBy !== undefined && raw.assessedBy !== null && typeof raw.assessedBy !== "string") {
    return bad("assessedBy", "ASSESSOR_REQUIRED", "Enter the assessor's printed name.");
  }
  const assessor = tidyText(raw.assessedBy, 10000);
  if (assessor.length > MAX_ASSESSOR) {
    return bad("assessedBy", "TEXT_TOO_LONG", `Keep it to ${MAX_ASSESSOR} characters or fewer.`);
  }
  if (assessor) assessedBy = assessor;
  if (eligibleFor.length > 0 && !assessedBy) {
    return bad("assessedBy", "ASSESSOR_REQUIRED", "Enter the assessor's printed name.");
  }

  return { ok: true, value: { eligibleFor, othersLabel, assessedBy } };
};

module.exports = { guardPesoAssessment, MAX_OTHERS_LABEL, MAX_ASSESSOR };

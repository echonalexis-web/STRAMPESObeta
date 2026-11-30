// Typed document slots for a SPES application (RA 7323 as amended, DOLE DO 175-17).

const SPES_SLOTS = Object.freeze({
  FORM2: "form2", // SPES Form 2, duly accomplished, with recent 2x2 ID photos
  PROOF_OF_AGE: "proof_of_age", // PSA/LCR birth certificate or a government ID showing the date of birth
  PROOF_OF_FINANCIAL: "proof_of_financial_status", // parents' latest ITR OR certificate of tax exemption / low income / indigence
  PROOF_OF_ACADEMIC: "proof_of_academic_standing", // students: Form 138, class card or registrar's certification
  OSY_CERT: "osy_certification", // out-of-school youth: SWDO / Barangay certification
});

const ALL_SLOTS = Object.values(SPES_SLOTS);

const APPLICANT_TYPES = Object.freeze({ STUDENT: "student", OSY: "osy" });

// Slots every applicant must provide, by applicant type. The academic and OSY
// slots swap; the other three are common to both.
const defaultRequiredSlots = (applicantType) => [
  SPES_SLOTS.FORM2,
  SPES_SLOTS.PROOF_OF_AGE,
  SPES_SLOTS.PROOF_OF_FINANCIAL,
  applicantType === APPLICANT_TYPES.OSY ? SPES_SLOTS.OSY_CERT : SPES_SLOTS.PROOF_OF_ACADEMIC,
];

// Slots required for this applicant on this program. A program may narrow or
// reorder the list through spes.requiredSlots; unknown values are ignored and a
// slot that does not fit the applicant type is dropped.
// `program` is a posting (or a legacy announcement-shaped object with a `spes` subdocument).
const requiredSlotsFor = (program, applicantType) => {
  const raw = program?.requiredSlots ?? program?.spes?.requiredSlots;
  const configured = Array.isArray(raw) ? raw.filter((s) => ALL_SLOTS.includes(s)) : [];
  const base = configured.length > 0 ? configured : defaultRequiredSlots(applicantType);
  return base.filter((slot) => {
    if (slot === SPES_SLOTS.PROOF_OF_ACADEMIC) return applicantType !== APPLICANT_TYPES.OSY;
    if (slot === SPES_SLOTS.OSY_CERT) return applicantType === APPLICANT_TYPES.OSY;
    return true;
  });
};

// Where an application's requirements stand, for the admin record. Each required slot
// is "verified", "rejected" (staff said it needs replacing), "pending" (uploaded, not
// reviewed) or "missing". `overall` is "rejected" if any is rejected, else "incomplete"
// if any is missing, else "pending" if any is unreviewed, else "verified". An older
// application whose files have no slot is judged on the files it has.
const requirementsStatus = (application, program) => {
  const applicantType =
    application?.applicantType === APPLICANT_TYPES.OSY || application?.isOutOfSchoolYouth === true
      ? APPLICANT_TYPES.OSY
      : APPLICANT_TYPES.STUDENT;
  const docs = Array.isArray(application?.documents) ? application.documents : [];
  const stateOf = (doc) => {
    if (!doc) return "missing";
    const state = doc.verification?.state;
    if (state === "verified") return "verified";
    if (state === "needs_replacement") return "rejected";
    return "pending";
  };

  let states;
  if (docs.length > 0 && docs.every((d) => !d.slot)) {
    states = docs.map(stateOf);
  } else {
    const bySlot = new Map(docs.filter((d) => d.slot).map((d) => [d.slot, d]));
    states = requiredSlotsFor(program, applicantType).map((slot) => stateOf(bySlot.get(slot)));
  }

  const count = (name) => states.filter((s) => s === name).length;
  const counts = { verified: count("verified"), rejected: count("rejected"), pending: count("pending"), missing: count("missing") };
  const overall =
    counts.rejected > 0 ? "rejected" : counts.missing > 0 || states.length === 0 ? "incomplete" : counts.pending > 0 ? "pending" : "verified";
  return { overall, total: states.length, ...counts };
};

// Upload limits: the single source of truth on the server. The client mirrors these in
// client/src/utils/spesUploadLimits.js; change both together.
// Documents: PDF and photos only, 5 MB each, one file per slot.
const SPES_ALLOWED_MIME = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];
const SPES_DOC_MAX_BYTES = 5 * 1024 * 1024;
// Posting cover image: images only, smaller than a document.
const SPES_COVER_MIME = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const SPES_COVER_MAX_BYTES = 3 * 1024 * 1024;
// Most files one application can carry: the larger of the two applicant types' slot lists
// (the academic and OSY slots swap, so a single applicant never fills all five).
const SPES_MAX_FILES_PER_APPLICATION = Math.max(
  defaultRequiredSlots(APPLICANT_TYPES.STUDENT).length,
  defaultRequiredSlots(APPLICANT_TYPES.OSY).length
);

module.exports = {
  SPES_SLOTS,
  ALL_SLOTS,
  APPLICANT_TYPES,
  SPES_ALLOWED_MIME,
  SPES_DOC_MAX_BYTES,
  SPES_COVER_MIME,
  SPES_COVER_MAX_BYTES,
  SPES_MAX_FILES_PER_APPLICATION,
  defaultRequiredSlots,
  requiredSlotsFor,
  requirementsStatus,
};

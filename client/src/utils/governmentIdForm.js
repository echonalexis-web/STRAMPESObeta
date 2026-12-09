// client/src/utils/governmentIdForm.js
// Rules for the shared Government ID section (onboarding step and Edit Profile). Pure.
import { GOVERNMENT_ID_TYPE_OTHER } from "../constants/governmentIdTypes.js";
import { makeError } from "./formErrors.js";

export const ID_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const ID_FILE_ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf";
export const ID_MAX_BYTES = 5 * 1024 * 1024;

// ID types with no back side to upload.
export const NO_BACK_TYPES = ["Passport"];
export const hasBackSide = (idType) => Boolean(idType) && !NO_BACK_TYPES.includes(idType);

// The number field's label follows the chosen ID.
const NUMBER_LABELS = {
  "Philippine National ID": "PhilSys Card No. (PCN)",
  "Driver's License": "License No.",
  Passport: "Passport No.",
  UMID: "CRN (Common Reference No.)",
  "SSS ID": "SSS No.",
  "PhilHealth ID": "PhilHealth No. (PIN)",
  "Voter's ID": "VIN (Voter's Identification No.)",
};
// PhilSys Card No. (PCN): exactly 16 digits, shown as 1234-5678-9012-3456.
export const PCN_ID_TYPE = "Philippine National ID";
export const PCN_DIGITS = 16;
export const formatPcn = (raw) => String(raw ?? "").replace(/\D/g, "").slice(0, PCN_DIGITS).replace(/(\d{4})(?=\d)/g, "$1-");
// What the input shows for the chosen ID: only the PCN is auto-formatted.
export const formatIdNumber = (idType, raw) => (idType === PCN_ID_TYPE ? formatPcn(raw) : raw);
export const pcnIsComplete = (value) => String(value ?? "").replace(/\D/g, "").length === PCN_DIGITS;

export const idNumberLabel = (idType) => NUMBER_LABELS[idType] || "ID No.";

export const emptyGovernmentId = () => ({ idType: "", idTypeOther: "", idNumber: "", consent: false, frontName: "", backName: "" });

// Old drafts and partial objects become a complete value.
export const normalizeGovernmentId = (value) => ({ ...emptyGovernmentId(), ...(value && typeof value === "object" ? value : {}) });

// Client-side file check: allowed type and at most 5 MB. Returns a message or "".
export const checkIdFile = (file) => {
  if (!file) return "";
  if (!ID_FILE_TYPES.includes(String(file.type).toLowerCase())) return "Use a JPG, PNG, WEBP or PDF file.";
  if (file.size > ID_MAX_BYTES) return "The file must be 5 MB or smaller.";
  return "";
};

/**
 * Errors keyed by field ("idType" | "idTypeOther" | "idNumber" | "front" | "consent").
 * Nothing chosen = nothing required (the step can be skipped).
 * @param {object} value   { idType, idTypeOther, idNumber, consent }
 * @param {object} ctx     { hasFront, hasNumber }: a front image / a number is already on file
 */
export const getGovernmentIdErrors = (value, { hasFront = false, hasNumber = false } = {}) => {
  const errors = {};
  const v = normalizeGovernmentId(value);
  if (!v.idType) return errors;
  if (v.idType === GOVERNMENT_ID_TYPE_OTHER && !v.idTypeOther.trim()) errors.idTypeOther = makeError("formErrors.governmentId.typeOther");
  if (!v.idNumber.trim() && !hasNumber) errors.idNumber = makeError("formErrors.governmentId.number");
  else if (v.idType === PCN_ID_TYPE && v.idNumber.trim() && !pcnIsComplete(v.idNumber)) errors.idNumber = makeError("formErrors.governmentId.pcn");
  if (!hasFront) errors.front = makeError("formErrors.governmentId.front");
  if (!v.consent) errors.consent = makeError("formErrors.governmentId.consent");
  return errors;
};

// Builds the multipart body for POST/PUT /profile/government-id.
export const buildGovernmentIdForm = (value, files = {}) => {
  const v = normalizeGovernmentId(value);
  const data = new FormData();
  data.append("idType", v.idType);
  data.append("idTypeOther", v.idType === GOVERNMENT_ID_TYPE_OTHER ? v.idTypeOther.trim() : "");
  data.append("idNumber", v.idNumber.trim());
  data.append("consent", v.consent ? "true" : "false");
  if (files.front) data.append("front", files.front);
  if (files.back && hasBackSide(v.idType)) data.append("back", files.back);
  return data;
};

// A soft format hint (never blocks). `formats` comes from GET /auth/id-formats.
export const numberLooksWrong = (formats, idType, idNumber) => {
  const format = formats?.[idType];
  if (!format || !String(idNumber || "").trim()) return false;
  try {
    return !new RegExp(format.pattern).test(String(idNumber).trim().toUpperCase());
  } catch {
    return false;
  }
};

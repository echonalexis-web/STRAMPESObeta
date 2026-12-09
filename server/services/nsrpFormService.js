const fs = require("fs");
const path = require("path");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const fieldMaps = require("./nsrpFormFieldMaps");
const NsrpTemplate = require("../models/NsrpTemplate");
const { nsrpPhone } = require("../utils/phone");
const { getAgeFromDate, getManilaToday } = require("../utils/age");
const { OTHERS } = require("../data/nsrpOptions");
const logger = require("../utils/logger");

const TEMPLATE_DIR = path.join(__dirname, "..", "assets", "templates");
const FORM1_TEMPLATE = path.join(TEMPLATE_DIR, "NSRP-Form-1-Jobseeker-Reg-Form.pdf");
const FORM2_TEMPLATE = path.join(TEMPLATE_DIR, "NSRP-Form-2-Employer-Reg-Form.pdf");

const CHECK_MARK = "X";
const MIN_FONT_SIZE = 6;
const FONT_SHRINK_STEP = 0.5;
const MAX_PRINTED_CHARS = 300;

// Form 1 is the Rev 3 form. Fields stored on the profile that Rev 3 does not
// print (TIN, SSS/GSIS, Pag-IBIG, PhilHealth, religion, passport, the language
// read/write grid) are intentionally not drawn.

const formatDateForForm = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === "string" ? value : "";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
};

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/**
 * Staff- and user-typed text passes through the server sanitizer, which stores
 * characters such as & < > ' " as HTML entities. The PDF must print the real
 * characters. Decodes in a single pass (so "&amp;lt;" becomes "&lt;", not "<")
 * and leaves unknown or malformed entities as they are.
 */
const decodeEntities = (value) => {
  if (value === null || value === undefined) return "";
  return String(value).replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6});/gi, (match, entity) => {
    if (entity[0] === "#") {
      const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      if (!Number.isInteger(code) || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match;
      return code < 32 ? " " : String.fromCodePoint(code);
    }
    const named = NAMED_ENTITIES[entity.toLowerCase()];
    return named === undefined ? match : named;
  });
};

const supportedCache = new WeakMap();
const supportedCodePoints = (font) => {
  if (!supportedCache.has(font)) supportedCache.set(font, new Set(font.getCharacterSet()));
  return supportedCache.get(font);
};

/**
 * Entity-decodes `value` and makes it safe for a standard (WinAnsi) PDF font,
 * which throws on anything it cannot encode. Line breaks and tabs become
 * spaces, an accented letter outside the font falls back to its plain letter,
 * and any other character (emoji, CJK, ...) is replaced with "?".
 */
const toPrintable = (font, value) => {
  const supported = supportedCodePoints(font);
  let out = "";
  // Nothing on the form is wider than a few dozen characters; clamping here keeps the
  // width-shrinking loops in drawTextSafe from going quadratic on a huge stored string.
  for (const ch of decodeEntities(value).slice(0, MAX_PRINTED_CHARS * 4)) {
    const code = ch.codePointAt(0);
    if (/\s/.test(ch)) {
      out += " ";
    } else if (code < 32 || code === 127) {
      // control characters are dropped
    } else if (supported.has(code)) {
      out += ch;
    } else {
      const plain = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      out += plain && [...plain].every((c) => supported.has(c.codePointAt(0))) ? plain : "?";
    }
  }
  return out.replace(/ {2,}/g, " ").trim().slice(0, MAX_PRINTED_CHARS);
};

const cleanText = (value) => decodeEntities(value).replace(/\s+/g, " ").trim();

/**
 * Draws text at a mapped coordinate. When `maxWidth` is set (table cells,
 * address lines, anything that sits directly above another printed row),
 * overflow is handled by shrinking the font in small steps down to
 * `MIN_FONT_SIZE`, then truncating with an ellipsis if it still doesn't
 * fit — never wrapping to a second line, since these fields sit in
 * single-line rows on the template and a wrapped second line would land on
 * top of the row below. Silently does nothing for null/empty values so a
 * sparse profile never throws or prints "undefined".
 */
const drawTextSafe = (page, text, coords, font) => {
  if (!coords || text === null || text === undefined) return;
  const value = toPrintable(font, text);
  if (!value) return;

  const { x, y, size: baseSize, maxWidth, color } = coords;
  const textColor = color || rgb(0, 0, 0);

  if (!maxWidth) {
    page.drawText(value, { x, y, size: baseSize, font, color: textColor });
    return;
  }

  let size = baseSize;
  while (size > MIN_FONT_SIZE && font.widthOfTextAtSize(value, size) > maxWidth) {
    size -= FONT_SHRINK_STEP;
  }

  let renderValue = value;
  if (font.widthOfTextAtSize(renderValue, size) > maxWidth) {
    while (renderValue.length > 1 && font.widthOfTextAtSize(`${renderValue}…`, size) > maxWidth) {
      renderValue = renderValue.slice(0, -1);
    }
    renderValue = `${renderValue}…`;
  }

  page.drawText(renderValue, { x, y, size, font, color: textColor });
};

const drawCheckMark = (page, isChecked, coords, font) => {
  if (!isChecked || !coords) return;
  page.drawText(CHECK_MARK, { x: coords.x, y: coords.y, size: coords.size, font });
};

const drawRows = (page, items, rowCoordsList, getValues, font) => {
  if (!Array.isArray(items) || !Array.isArray(rowCoordsList)) return;
  items.slice(0, rowCoordsList.length).forEach((item, index) => {
    const rowCoords = rowCoordsList[index];
    const values = getValues(item);
    Object.entries(values).forEach(([key, value]) => {
      const x = rowCoords.columns ? rowCoords.columns[key] : rowCoords.x;
      if (x === undefined) return;
      const maxWidth = rowCoords.columnWidths ? rowCoords.columnWidths[key] : rowCoords.maxWidth;
      drawTextSafe(page, value, { x, y: rowCoords.y, size: rowCoords.size || 9, maxWidth }, font);
    });
  });
};

// ---------------------------------------------------------------------------
// Value formatting
// ---------------------------------------------------------------------------

const pad2 = (n) => String(n).padStart(2, "0");

// Reads a stored date into { y, m, d } (m/d may be missing). Accepts a Date
// (read by its UTC parts, like the age util), yyyy-mm-dd, yyyy-mm, mm/dd/yyyy,
// mm/yyyy and yyyy. Returns null when the text is not one of those.
const parseDateParts = (value) => {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return { y: value.getUTCFullYear(), m: value.getUTCMonth() + 1, d: value.getUTCDate() };
  }
  const text = String(value).trim();
  const inRange = (parts) => (parts.m === undefined || (parts.m >= 1 && parts.m <= 12)) && (parts.d === undefined || (parts.d >= 1 && parts.d <= 31));
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  if (match) return inRange({ y: +match[1], m: +match[2], d: +match[3] }) ? { y: +match[1], m: +match[2], d: +match[3] } : null;
  match = /^(\d{4})-(\d{1,2})$/.exec(text);
  if (match) return inRange({ y: +match[1], m: +match[2] }) ? { y: +match[1], m: +match[2] } : null;
  match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (match) return inRange({ y: +match[3], m: +match[1], d: +match[2] }) ? { y: +match[3], m: +match[1], d: +match[2] } : null;
  match = /^(\d{1,2})\/(\d{4})$/.exec(text);
  if (match) return inRange({ y: +match[2], m: +match[1] }) ? { y: +match[2], m: +match[1] } : null;
  match = /^(\d{4})$/.exec(text);
  if (match) return { y: +match[1] };
  return null;
};

// mm/dd/yyyy when the day is known, mm/yyyy when only the month is, else the year;
// text that is not a recognizable date is printed as typed.
const formatFormDate = (value) => {
  const parts = parseDateParts(value);
  if (!parts) return typeof value === "string" ? cleanText(value) : "";
  if (parts.d) return `${pad2(parts.m)}/${pad2(parts.d)}/${parts.y}`;
  if (parts.m) return `${pad2(parts.m)}/${parts.y}`;
  return String(parts.y);
};

const formatMonthYear = (value) => {
  const parts = parseDateParts(value);
  if (!parts) return typeof value === "string" ? cleanText(value) : "";
  return parts.m ? `${pad2(parts.m)}/${parts.y}` : String(parts.y);
};

// A moment in time (consent, assessment) is printed as the Asia/Manila calendar date.
const formatTimestampDate = (value) => {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const { year, month, day } = getManilaToday(date);
  return `${pad2(month)}/${pad2(day)}/${year}`;
};

// Year graduated / last attended, as mm/yy; when only a year is stored, the 2-digit year.
const formatYearGraduated = (value) => {
  const parts = parseDateParts(value);
  if (!parts) return typeof value === "string" ? cleanText(value) : "";
  const yy = pad2(parts.y % 100);
  return parts.m ? `${pad2(parts.m)}/${yy}` : yy;
};

const formatRange = (from, to, format, openEnd) => {
  const start = format(from);
  const end = format(to);
  if (start && end) return `${start} to ${end}`;
  if (start) return openEnd ? `${start} to ${openEnd}` : start;
  return end;
};

const trimNumber = (n) => String(Number(n.toFixed(1)));

/** Height is stored in cm; print it in the unit the user chose ("170 cm" or "5 ft 7 in"). */
const formatHeight = (height, unit) => {
  if (height === null || height === undefined || height === "") return "";
  const cm = Number(height);
  if (!Number.isFinite(cm)) return cleanText(height);
  if (cm <= 0) return "";
  if (unit === "ft_in") {
    const totalInches = Math.round(cm / 2.54);
    return `${Math.floor(totalInches / 12)} ft ${totalInches % 12} in`;
  }
  return `${trimNumber(cm)} cm`;
};

/** Weight is stored in kg; print it in the unit the user chose ("65 kg" or "143 lb"). */
const formatWeight = (weight, unit) => {
  if (weight === null || weight === undefined || weight === "") return "";
  const kg = Number(weight);
  if (!Number.isFinite(kg)) return cleanText(weight);
  if (kg <= 0) return "";
  return unit === "lb" ? `${Math.round(kg * 2.20462)} lb` : `${trimNumber(kg)} kg`;
};

const formatSalary = (min, max) => {
  const values = [min, max].map((n) => (n !== null && n !== "" && Number(n) > 0 ? Number(n) : null));
  const text = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const [low, high] = values;
  if (low !== null && high !== null) return low === high ? text(low) : `${text(low)} - ${text(high)}`;
  if (low !== null) return text(low);
  if (high !== null) return text(high);
  return "";
};

const asArray = (value) => (Array.isArray(value) ? value : []);
const plain = (doc) => (doc && typeof doc.toObject === "function" ? doc.toObject() : doc) || {};
const hasValue = (row) => Object.values(row).some((v) => v !== null && v !== undefined && String(v).trim() !== "");

const ADDRESS_PARTS = ["street", "barangay", "municipality", "province"];
// Most recent first, like the client's sortWorkHistory: still-running jobs (no end date)
// lead, then end month, then start month, all descending; undated entries last. Stable.
const monthKey = (value) => {
  const parts = parseDateParts(value);
  return parts && parts.m ? `${String(parts.y).padStart(4, "0")}-${pad2(parts.m)}` : "";
};
const sortWorkRows = (rows) =>
  rows
    .map((entry, index) => {
      const from = monthKey(entry.dateFrom);
      const to = monthKey(entry.dateTo);
      return { entry, index, key: !from && !to ? null : { to: to || "9999-99", from } };
    })
    .sort((a, b) => {
      if (!a.key && !b.key) return a.index - b.index;
      if (!a.key) return 1;
      if (!b.key) return -1;
      if (a.key.to !== b.key.to) return a.key.to < b.key.to ? 1 : -1;
      if (a.key.from !== b.key.from) return a.key.from < b.key.from ? 1 : -1;
      return a.index - b.index;
    })
    .map((item) => item.entry);

const addressKey = (address) => ADDRESS_PARTS.map((part) => cleanText(address?.[part]).toLowerCase());
const isSameAddress = (present, permanent) => {
  const a = addressKey(present);
  const b = addressKey(permanent);
  return a.some(Boolean) && a.every((part, index) => part === b[index]);
};

// ---------------------------------------------------------------------------
// Template loading and validation
// ---------------------------------------------------------------------------

const TEMPLATE_PATHS = { form1: FORM1_TEMPLATE, form2: FORM2_TEMPLATE };

const validateTemplate = async (form, bytes) => {
  if (!TEMPLATE_PATHS[form]) throw Object.assign(new Error("Invalid NSRP form"), { status: 400 });
  if (!Buffer.isBuffer(bytes) || bytes.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw Object.assign(new Error("Upload a valid PDF file."), { status: 400 });
  }
  let doc;
  try {
    doc = await PDFDocument.load(bytes);
  } catch {
    throw Object.assign(new Error("Upload a valid, unencrypted PDF file."), { status: 400 });
  }
  const original = await PDFDocument.load(fs.readFileSync(TEMPLATE_PATHS[form]));
  if (doc.getPageCount() !== original.getPageCount()) {
    throw Object.assign(new Error("PDF page count must match the bundled NSRP template."), { status: 400 });
  }
  doc.getPages().forEach((page, index) => {
    const expected = original.getPage(index);
    const boxesMatch = ["getMediaBox", "getCropBox"].every((method) => {
      const box = page[method]();
      const reference = expected[method]();
      return ["x", "y", "width", "height"].every((key) => Math.abs(box[key] - reference[key]) < 0.01);
    });
    if (!boxesMatch || page.getRotation().angle !== expected.getRotation().angle) {
      throw Object.assign(new Error("PDF page " + (index + 1) + " dimensions and rotation must match the bundled NSRP template (" + expected.getWidth() + " x " + expected.getHeight() + " points)."), { status: 400 });
    }
  });
};

// True when `doc` has the bundled template's page count and, per page, the same media box,
// crop box and rotation (the comparison validateTemplate enforces on upload).
const matchesBundledLayout = (doc, original) => {
  if (doc.getPageCount() !== original.getPageCount()) return false;
  return doc.getPages().every((page, index) => {
    const expected = original.getPage(index);
    const boxesMatch = ["getMediaBox", "getCropBox"].every((method) => {
      const box = page[method]();
      const reference = expected[method]();
      return ["x", "y", "width", "height"].every((key) => Math.abs(box[key] - reference[key]) < 0.01);
    });
    return boxesMatch && page.getRotation().angle === expected.getRotation().angle;
  });
};

const loadTemplate = async (form, templateBytes) => {
  if (templateBytes) return PDFDocument.load(templateBytes);
  const saved = await NsrpTemplate.findOne({ form }).select("data");
  // Database failures must surface rather than silently reverting an active form.
  if (!saved) return PDFDocument.load(fs.readFileSync(TEMPLATE_PATHS[form]));
  const doc = await PDFDocument.load(saved.data);
  if (form === "form1") {
    // The Form 1 coordinates are for the bundled Rev 3 Letter layout; a saved upload with
    // other page boxes (an old A4 Rev 2 file) would print every field in the wrong place.
    const bundled = await PDFDocument.load(fs.readFileSync(FORM1_TEMPLATE));
    if (!matchesBundledLayout(doc, bundled)) {
      logger.warn("Saved NSRP Form 1 template does not match the bundled Rev 3 page size; using the bundled template", { form });
      return bundled;
    }
  }
  return doc;
};

// ---------------------------------------------------------------------------
// Form 1 (Rev 3) value mappings
// ---------------------------------------------------------------------------

const CIVIL_STATUS_BOX = {
  Single: "civilSingleBox",
  Married: "civilMarriedBox",
  Widowed: "civilWidowedBox",
  Separated: "civilSeparatedBox",
};

const EDUCATION_LEVEL_BOX = {
  "No formal education": "noFormal",
  "Elementary Level": "elementaryLevel",
  "Elementary Graduate": "elementaryGraduate",
  "High School Level": "highSchoolLevel",
  "High School Graduate": "highSchoolGraduate",
  "Senior High School Graduate": "highSchoolGraduate",
  "College Level": "collegeLevel",
  "College Undergraduate": "collegeLevel",
  "College Graduate": "collegeGraduate",
  "Vocational / TESDA": "technicalVocational",
  "Post Graduate": "postGraduate",
  "Master's Degree": "postGraduate",
  Doctorate: "postGraduate",
};

const UNEMPLOYMENT_REASON_BOX = {
  fresh_grad: "newEntrantBox",
  finished_contract: "finishedContractBox",
  resigned: "resignedBox",
  retired: "retiredBox",
  laidoff_local: "terminatedLocalBox",
  laidoff_abroad: "terminatedAbroadBox",
};

// A stored language test is its full printed name; the code in brackets identifies it.
const LANGUAGE_TEST_CODES = { ielts: "IELTS", toefl: "TOEFL", tocfl: "TOCFL", jlpt: "JLPT", topic: "TOPIC" };
const DIALECT_BOX = { Tagalog: "tagalog", Ilocano: "ilocano", Ilonggo: "ilonggo", Bikol: "bikol" };

const buildJobPreferenceRows = (profile) => {
  const rows = asArray(profile.jobPreferences)
    .map((row) => ({ occupation: cleanText(row?.occupation), industry: cleanText(row?.industry) }))
    // An industry kept from an older save with no occupation is not a row on the form.
    .filter((row) => row.occupation);
  const industries = asArray(profile.preferredIndustries);
  // The occupation step no longer asks for an industry per row, so a row without one prints the
  // person's preferred industry in the same position (row 1 -> first industry, ...). A row that has
  // its own industry keeps it.
  if (rows.length) {
    return rows.slice(0, 3).map((row, index) => ({
      occupation: row.occupation,
      industry: row.industry || cleanText(industries[index]),
    }));
  }
  // Older profiles only have the two parallel lists: pair them by position.
  const occupations = asArray(profile.preferredOccupations);
  const count = Math.min(3, Math.max(occupations.length, industries.length));
  return Array.from({ length: count }, (_, index) => ({
    occupation: cleanText(occupations[index]),
    industry: cleanText(industries[index]),
  })).filter(hasValue);
};

/**
 * Fills NSRP Form 1 (jobseeker registration, Rev 3) with a JobseekerProfile + User
 * pair and returns the resulting PDF as a Buffer.
 */
async function fillForm1(jobseekerProfile, userRecord, templateBytes) {
  const doc = await loadTemplate("form1", templateBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const [page1, page2] = doc.getPages();
  const map = fieldMaps.form1;
  const profile = plain(jobseekerProfile);
  const user = plain(userRecord);
  const p1 = map.page1;
  const p2 = map.page2;

  const text = (page, value, coords) => drawTextSafe(page, value, coords, font);
  const mark = (page, checked, coords) => drawCheckMark(page, checked, coords, boldFont);

  // ---- I. Personal information ----
  const hasSplitName = Boolean(user.surname || user.firstName || user.middleName);
  text(page1, hasSplitName ? user.surname : user.name, p1.surname);
  text(page1, user.firstName, p1.firstName);
  text(page1, user.middleName, p1.middleName);
  text(page1, user.suffix, p1.suffix);

  text(page1, formatFormDate(user.dateOfBirth), p1.dateOfBirth);
  const age = getAgeFromDate(user.dateOfBirth);
  text(page1, age === null ? "" : String(age), p1.age);
  mark(page1, user.gender === "Male", p1.sexMaleBox);
  mark(page1, user.gender === "Female", p1.sexFemaleBox);
  text(page1, profile.placeOfBirth, p1.placeOfBirth);

  const civilStatus = cleanText(profile.civilStatus);
  const civilBoxKey = CIVIL_STATUS_BOX[civilStatus];
  if (civilBoxKey) {
    mark(page1, true, p1[civilBoxKey]);
  } else if (civilStatus && civilStatus !== "Prefer not to say") {
    mark(page1, true, p1.civilOthersBox);
    text(page1, civilStatus === "Other" ? profile.civilStatusOther : civilStatus, p1.civilOthersText);
  }

  text(page1, profile.citizenship, p1.citizenship);
  text(page1, formatHeight(profile.height, profile.heightUnit), p1.height);
  text(page1, formatWeight(profile.weight, profile.weightUnit), p1.weight);
  text(page1, profile.landline, p1.landline);
  text(page1, nsrpPhone(user.phone), p1.mobilePrimary);
  text(page1, nsrpPhone(profile.mobileSecondary), p1.mobileSecondary);
  text(page1, user.email, p1.email);

  const presentAddress = profile.presentAddress || {};
  text(page1, presentAddress.street, p1.presentStreet);
  text(page1, presentAddress.barangay, p1.presentBarangay);
  text(page1, presentAddress.municipality, p1.presentMunicipality);
  text(page1, presentAddress.province, p1.presentProvince);

  // The permanent address is printed only when it differs from the present one.
  const permanentAddress = profile.permanentAddress || {};
  if (isSameAddress(presentAddress, permanentAddress)) {
    mark(page1, true, p1.permanentSameBox);
  } else {
    text(page1, permanentAddress.street, p1.permanentStreet);
    text(page1, permanentAddress.barangay, p1.permanentBarangay);
    text(page1, permanentAddress.municipality, p1.permanentMunicipality);
    text(page1, permanentAddress.province, p1.permanentProvince);
  }

  // "None" and "Prefer not to say" are answers, not impairments: they tick nothing.
  const disability = asArray(profile.disability);
  mark(page1, disability.includes("Visual"), p1.disabilityVisualBox);
  mark(page1, disability.includes("Hearing"), p1.disabilityHearingBox);
  mark(page1, disability.includes("Speech"), p1.disabilitySpeechBox);
  mark(page1, disability.includes("Physical"), p1.disabilityPhysicalBox);
  if (disability.includes(OTHERS)) {
    mark(page1, true, p1.disabilityOthersBox);
    text(page1, profile.disabilityOther, p1.disabilityOthersText);
  }

  if (profile.employmentStatus === "employed") {
    mark(page1, true, p1.employedBox);
    mark(page1, profile.employmentType === "wage", p1.wageEmployedBox);
    mark(page1, profile.employmentType === "self", p1.selfEmployedBox);
  } else if (profile.employmentStatus === "unemployed") {
    mark(page1, true, p1.unemployedBox);
    const reasonBoxKey = UNEMPLOYMENT_REASON_BOX[profile.unemploymentReason];
    if (reasonBoxKey) mark(page1, true, p1[reasonBoxKey]);
    if (profile.unemploymentReason === "laidoff_abroad") text(page1, profile.laidoffCountry, p1.laidoffCountry);
  }

  mark(page1, profile.activelyLookingForWork === true, p1.activelyLookingYesBox);
  mark(page1, profile.activelyLookingForWork === false, p1.activelyLookingNoBox);
  text(page1, profile.lookingDuration, p1.lookingDuration);
  mark(page1, profile.willingToWorkImmediately === true, p1.willingYesBox);
  mark(page1, profile.willingToWorkImmediately === false, p1.willingNoBox);
  text(page1, profile.availableWhen, p1.availableWhen);
  mark(page1, profile.is4psBeneficiary === true, p1.fourPsYesBox);
  mark(page1, profile.is4psBeneficiary === false, p1.fourPsNoBox);
  if (profile.is4psBeneficiary === true) text(page1, profile._4psHouseholdId, p1.fourPsHouseholdId);
  mark(page1, profile.isOfw === true, p1.ofwBox);
  mark(page1, profile.isRepatriated === true, p1.returningBox);

  // ---- II. Job preference ----
  const preferences = buildJobPreferenceRows(profile);
  drawRows(page1, preferences, p1.occupationRows, (row) => ({ value: row?.occupation }), font);
  drawRows(page1, preferences, p1.industryRows, (row) => ({ value: row?.industry }), font);
  const localLocations = asArray(profile.preferredWorkLocationLocal).map(cleanText).filter(Boolean);
  const overseasLocations = asArray(profile.preferredWorkLocationOverseas).map(cleanText).filter(Boolean);
  mark(page1, localLocations.length > 0, p1.localWorkBox);
  drawRows(page1, localLocations, p1.localLocationRows, (value) => ({ value }), font);
  mark(page1, overseasLocations.length > 0, p1.overseasWorkBox);
  drawRows(page1, overseasLocations, p1.overseasLocationRows, (value) => ({ value }), font);
  text(page1, formatSalary(profile.expectedSalaryMin, profile.expectedSalaryMax), p1.expectedSalary);

  // ---- II. Educational background ----
  mark(page1, profile.currentlyInSchool === true, p1.inSchoolYesBox);
  mark(page1, profile.currentlyInSchool === false, p1.inSchoolNoBox);
  const levelKey = EDUCATION_LEVEL_BOX[user.educationalAttainment];
  if (levelKey) mark(page1, true, p1.levelBoxes[levelKey]);
  text(page1, formatYearGraduated(profile.yearGraduated), p1.yearGraduated);
  text(page1, profile.schoolAttended === "Other" ? profile.schoolAttendedOther : profile.schoolAttended, p1.school);
  text(page1, profile.course, p1.course);
  text(page1, profile.awardsHonors, p1.awardsHonors);

  // ---- Page 2. IV. Training ----
  mark(page2, profile.currentlyInTraining === true, p2.inTrainingYesBox);
  mark(page2, profile.currentlyInTraining === false, p2.inTrainingNoBox);
  const trainings = asArray(profile.vocationalTrainings).filter((item) => item && hasValue({ ...item, completed: null }));
  drawRows(page2, trainings, p2.trainingRows, (item) => ({
    course: item.course,
    duration: formatRange(item.durationFrom, item.durationTo, formatFormDate),
    institution: item.institution === "Other" ? item.institutionOther : item.institution,
    certificate: item.certificate,
  }), font);
  trainings.slice(0, p2.trainingCompletedBoxes.length).forEach((item, index) => {
    const boxes = p2.trainingCompletedBoxes[index];
    mark(page2, item.completed === true, boxes.yes);
    mark(page2, item.completed === false, boxes.no);
  });

  // ---- V. Eligibility: eligibilities first, professional licenses fill what is left ----
  const eligibilityRows = [
    ...asArray(profile.eligibilities).map((item) => ({ name: item?.name, licenseNumber: item?.licenseNumber, expiryDate: item?.expiryDate })),
    ...asArray(profile.professionalLicenses).map((item) => ({ name: item?.name, licenseNumber: "", expiryDate: item?.validUntil })),
  ].filter(hasValue);
  drawRows(page2, eligibilityRows, p2.eligibilityRows, (item) => ({
    name: item.name,
    licenseNumber: item.licenseNumber,
    expiryDate: formatFormDate(item.expiryDate),
  }), font);

  // ---- Language proficiency certification and dialects ----
  const certification = profile.languageCertifications || {};
  const tests = asArray(certification.tests);
  Object.entries(LANGUAGE_TEST_CODES).forEach(([key, code]) => {
    mark(page2, tests.some((test) => String(test).includes(`(${code})`)), p2.languageTestBoxes[key]);
  });
  if (tests.includes(OTHERS)) {
    mark(page2, true, p2.languageTestBoxes.others);
    text(page2, certification.othersLabel, p2.languageOthersLabel);
  }
  if (tests.length) text(page2, formatFormDate(certification.validityDate), p2.languageValidityDate);

  const dialects = asArray(profile.dialects);
  mark(page2, dialects.length > 0, p2.dialectsHeadingBox);
  Object.entries(DIALECT_BOX).forEach(([name, key]) => mark(page2, dialects.includes(name), p2.dialectBoxes[key]));
  if (dialects.includes(OTHERS)) {
    mark(page2, true, p2.dialectBoxes.others);
    text(page2, profile.dialectOther, p2.dialectOther);
  }

  // ---- VI. Work experience: most recent first (a legacy profile may be stored oldest first) ----
  const workRows = sortWorkRows(asArray(profile.workHistory).filter((item) => item && hasValue(item)));
  drawRows(page2, workRows, p2.workRows, (item) => ({
    companyName: item.companyName,
    address: item.address,
    position: item.position,
    dates: formatRange(item.dateFrom, item.dateTo, formatMonthYear, "Present"),
    status: item.status,
  }), font);

  // ---- VII. 21st century skills, IX. technical skills acquired without formal training ----
  asArray(profile.twentyFirstCenturySkills).forEach((skill) => mark(page2, true, p2.skillBoxes[skill]));
  const technical = asArray(profile.technicalSkillsInformal);
  technical.forEach((skill) => mark(page2, true, p2.technicalBoxes[skill]));
  if (technical.includes(OTHERS)) text(page2, profile.technicalSkillsOther, p2.technicalOthersText);

  // ---- Certification/authorization: only the date; the signature stays blank ----
  text(page2, formatTimestampDate(profile.nsrpConsentAt), p2.consentDate);

  // ---- For use of PESO only: printed only once staff recorded an assessment ----
  const assessment = profile.pesoAssessment || {};
  const eligibleFor = asArray(assessment.eligibleFor);
  if (eligibleFor.length) {
    eligibleFor.forEach((program) => mark(page2, true, p2.pesoBoxes[program]));
    if (eligibleFor.includes(OTHERS)) text(page2, assessment.othersLabel, p2.pesoOthersLabel);
    text(page2, assessment.assessedBy, p2.pesoAssessedBy);
    text(page2, formatTimestampDate(assessment.assessedAt), p2.pesoAssessedAt);
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

const CLASSIFICATION_SUBTYPE_BOX = {
  "Local Recruitment Agency": "localAgencyBox",
  "Overseas Recruitment Agency": "overseasAgencyBox",
  "D.O. 174 Contractor": "subcontractorBox",
};

const WORKFORCE_SIZE_BOX = {
  micro: "microBox",
  small: "smallBox",
  medium: "mediumBox",
  large: "largeBox",
};

/**
 * Fills NSRP Form II page 1 (establishment registration) with an
 * EmployerProfile + User pair and returns the resulting PDF as a Buffer.
 * Page 2 of this template is a per-job-vacancy posting form (Position
 * Title, Salary, Qualification Requirements, etc.) — it has no
 * EmployerProfile/User equivalent, so it is intentionally left blank.
 */
async function fillForm2(employerProfile, user, templateBytes) {
  const doc = await loadTemplate("form2", templateBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [page1] = doc.getPages();
  const map = fieldMaps.form2;
  const profile = employerProfile || {};
  const p1 = map.page1;

  drawTextSafe(page1, user.companyName || profile.tradeName, p1.establishmentName, font);
  drawTextSafe(page1, profile.acronym, p1.acronym, font);
  drawTextSafe(page1, profile.tin, p1.tin, font);

  const classificationType = profile.employerClassification?.type;
  drawCheckMark(page1, classificationType === "public", p1.governmentBox, font);
  drawCheckMark(page1, classificationType === "private", p1.privateBox, font);
  const subtypeBoxKey = CLASSIFICATION_SUBTYPE_BOX[profile.employerClassification?.subtype];
  if (subtypeBoxKey) drawCheckMark(page1, true, p1[subtypeBoxKey], font);

  const workforceBoxKey = WORKFORCE_SIZE_BOX[profile.totalWorkforceSize];
  if (workforceBoxKey) drawCheckMark(page1, true, p1[workforceBoxKey], font);

  drawTextSafe(page1, user.industry, p1.industry, font);

  const businessAddress = profile.businessAddress || {};
  drawTextSafe(page1, businessAddress.street, p1.businessStreet, font);
  drawTextSafe(page1, businessAddress.barangay, p1.businessBarangay, font);
  drawTextSafe(page1, businessAddress.municipality, p1.businessMunicipality, font);
  drawTextSafe(page1, businessAddress.province, p1.businessProvince, font);

  drawTextSafe(page1, profile.contactPersonName, p1.contactPersonName, font);
  drawTextSafe(page1, profile.contactPersonPosition, p1.contactPersonPosition, font);
  drawTextSafe(page1, nsrpPhone(user.phone), p1.telephone, font);
  drawTextSafe(page1, profile.fax, p1.fax, font);
  drawTextSafe(page1, user.email, p1.email, font);

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

module.exports = {
  fillForm1,
  fillForm2,
  formatDateForForm,
  validateTemplate,
  decodeEntities,
  formatHeight,
  formatWeight,
};

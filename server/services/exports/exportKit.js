// Shared look and rules for every generated file (CSV, XLSX, PDF).
// Formatting only: nothing in here decides WHICH data is exported.
//
//   THEME            colors, fonts and sizes (STRAM-PESO dark green, yellow accent, light-green rows)
//   cell helpers     one rule for text, numbers, dates, booleans and the formula-injection guard
//   buildCsv         UTF-8 BOM, CRLF, one header row, minimal RFC 4180 quoting
//   exportFileName   STRAMPESO_<Report>_<scope>_<start>_<end>.<ext>
//   label / tr       English and Filipino static labels (the UI language travels as ?lang=)

const { formatManilaDate, formatManilaStamp } = require("../analytics/period");

const THEME = Object.freeze({
  green: "#1b5e20", // dark green, the page's --accent-strong
  greenMid: "#2e7d32",
  greenSoft: "#e8f5e9", // light-green banding
  greenBorder: "#c6e6cb",
  yellow: "#f5c518", // accent
  ink: "#1f2a24",
  muted: "#4b5d56",
  white: "#ffffff",
  font: "Noto Sans",
  sizes: { title: 16, heading: 12, body: 9, small: 8 },
});

// ExcelJS wants ARGB without the hash.
const argb = (hex) => `FF${hex.replace("#", "").toUpperCase()}`;

// ------------------------------------------------------------------ languages and labels

const LANGS = ["en", "fil"];
const cleanLang = (value) => (typeof value === "string" && LANGS.includes(value.trim().toLowerCase()) ? value.trim().toLowerCase() : "en");

const FIL = {
  // report facts
  "Report ID": "ID ng ulat",
  "Prepared by": "Inihanda ni",
  Role: "Tungkulin",
  "Office or position": "Opisina o posisyon",
  "Generated at": "Nilikha noong",
  Dataset: "Datos",
  Period: "Panahon",
  Scope: "Saklaw",
  "Grouped by": "Pinagsama ayon sa",
  "Record count": "Bilang ng talaan",
  Purpose: "Layunin",
  Note: "Paalala",
  Notes: "Mga paalala",
  Source: "Pinagmulan",
  Municipality: "Munisipalidad",
  "Report details": "Detalye ng ulat",
  "Schema version": "Bersyon ng iskema",
  // generic
  "Province of Marinduque": "Lalawigan ng Marinduque",
  "All municipalities": "Lahat ng munisipalidad",
  "Reviewed by": "Sinuri ni",
  Date: "Petsa",
  Page: "Pahina",
  of: "ng",
  "No records for these filters.": "Walang talaan para sa mga filter na ito.",
  Yes: "Oo",
  No: "Hindi",
  Total: "Kabuuan",
  // catalog columns
  Title: "Pamagat",
  Employer: "Employer",
  Industry: "Industriya",
  "Job type": "Uri ng trabaho",
  "Work nature": "Uri ng gawain",
  Slots: "Bakante",
  Status: "Katayuan",
  "Posted date": "Petsa ng pag-post",
  "Closed date": "Petsa ng pagsasara",
  "Close reason": "Dahilan ng pagsasara",
  Applicants: "Mga aplikante",
  Hires: "Mga natanggap",
  Company: "Kumpanya",
  "Verification status": "Katayuan ng beripikasyon",
  "Account status": "Katayuan ng account",
  "Workforce size": "Laki ng manggagawa",
  "Registered date": "Petsa ng pagpaparehistro",
  "Verified date": "Petsa ng beripikasyon",
  Postings: "Mga job posting",
  "Application ref": "Sanggunian ng aplikasyon",
  "Job title": "Pamagat ng trabaho",
  "Applied date": "Petsa ng aplikasyon",
  "Status date": "Petsa ng katayuan",
  "Hire date": "Petsa ng pagtanggap",
  "Applicant age bracket": "Pangkat ng edad ng aplikante",
  Group: "Pangkat",
  Count: "Bilang",
  Metric: "Sukatan",
  Label: "Tatak",
  Rank: "Ranggo",
  "Hire rate (%)": "Antas ng pagtanggap (%)",
  "Fill rate (%)": "Antas ng pagpuno (%)",
  "Median days to hire": "Gitnang araw bago matanggap",
  "Response rate (%)": "Antas ng tugon (%)",
  Month: "Buwan",
  Submitted: "Naisumite",
  Reviewed: "Nasuri",
  Verified: "Na-verify",
  Rejected: "Tinanggihan",
  "Average days to review": "Karaniwang araw ng pagsusuri",
  Category: "Kategorya",
  Severity: "Kalubhaan",
  Name: "Pangalan",
  Joined: "Sumali",
  "Last active": "Huling aktibo",
  Verification: "Beripikasyon",
  Applications: "Mga aplikasyon",
};

// Static label in the chosen language; anything without a Filipino entry stays English.
const tr = (text, lang) => (cleanLang(lang) === "fil" && Object.prototype.hasOwnProperty.call(FIL, text) ? FIL[text] : text);

// ------------------------------------------------------------------ cells

const FORMULA_START = /^[=+\-@\t\r]/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Text a spreadsheet could read as a formula gets a leading apostrophe. Numbers are never touched.
const guardText = (text) => (FORMULA_START.test(text) ? `'${text}` : text);

// One reading of a raw value: { kind: "blank" | "number" | "date" | "text", value }.
// A day string (YYYY-MM-DD) and a Date are dates; a finite number is a number; true/false are Yes/No.
const readCell = (raw, lang = "en") => {
  if (raw === null || raw === undefined || raw === "") return { kind: "blank", value: "" };
  if (typeof raw === "boolean") return { kind: "text", value: tr(raw ? "Yes" : "No", lang) };
  if (typeof raw === "number") return Number.isFinite(raw) ? { kind: "number", value: raw } : { kind: "blank", value: "" };
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? { kind: "blank", value: "" } : { kind: "date", value: formatManilaDate(raw) };
  const text = String(raw);
  if (DAY.test(text)) return { kind: "date", value: text };
  return { kind: "text", value: guardText(text) };
};

// A day string as a real Date (UTC midnight, so the sheet shows the same calendar day everywhere).
const dayToDate = (day) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

// ------------------------------------------------------------------ CSV

const csvField = (raw, lang) => {
  const cell = readCell(raw, lang);
  if (cell.kind === "blank") return "";
  if (cell.kind === "number") return String(cell.value);
  const text = cell.value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// columns: [{ key?, label, value?(row) }]. Header labels are readable; no title or blank rows.
const buildCsv = (columns, rows, { lang = "en" } = {}) => {
  const lines = [columns.map((column) => csvField(tr(column.label, lang), "en")).join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => csvField(typeof column.value === "function" ? column.value(row) : row[column.key], lang)).join(","));
  }
  return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};

// ------------------------------------------------------------------ file names

const namePart = (value, fallback) => {
  const cleaned = String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join("");
  return cleaned || fallback;
};

// STRAMPESO_<Report>_<scope>_<start>_<end>.<ext>; the dates are YYYY-MM-DD.
const exportFileName = ({ report, scope, from, to, ext }) =>
  ["STRAMPESO", namePart(report, "Report"), namePart(scope, "Province"), from, to].filter(Boolean).join("_") + `.${ext}`;

// ------------------------------------------------------------------ report facts

// Facts every format prints, read from the report's meta (title and [label, value] lines).
const describeMeta = (meta, lang = "en") => {
  const get = (label) => ((meta.lines || []).find(([key]) => key === label) || [])[1] || "";
  const scope = meta.scope || get("Municipality") || "Province of Marinduque";
  return {
    title: meta.title,
    reportId: get("Report ID"),
    generatedBy: get("Prepared by"),
    generatedAt: get("Generated at"),
    period: get("Period"),
    scope: tr(scope, lang),
  };
};

module.exports = {
  THEME,
  argb,
  LANGS,
  cleanLang,
  FIL,
  tr,
  guardText,
  readCell,
  dayToDate,
  csvField,
  buildCsv,
  exportFileName,
  describeMeta,
  formatManilaStamp,
  formatManilaDate,
};

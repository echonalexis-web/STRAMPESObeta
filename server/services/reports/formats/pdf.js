// PDF, for summaries and rankings (capped at 2,000 rows). Built with pdfmake and an embedded Noto Sans
// (see services/exports/pdfKit.js, which also holds the branded header, footer and table style).
//
// Every page has the STRAM-PESO header (title, scope, period) and a footer (report ID, generated stamp,
// page x of y). Page 1 has the title block with the "prepared by" facts and an empty "Reviewed by" line
// (the paper practice, without an approval workflow). The table header repeats on every page, a row is
// never split, and numbers are right-aligned.

const { THEME, tr, readCell, describeMeta, cleanLang } = require("../../exports/exportKit");
const kit = require("../../exports/pdfKit");

const text = (value) => (value === null || value === undefined ? "" : String(value));
const MARGINS = [36, 78, 36, 52];

// What a cell prints: true/false as Yes/No, a Date as YYYY-MM-DD. (No formula guard: a PDF has no formulas.)
const shown = (raw, lang) => {
  const cell = readCell(raw, lang);
  if (cell.kind === "text" && typeof raw === "string") return raw;
  return text(cell.value);
};

// A column is numeric when every filled cell is a number (dates stay left-aligned).
const isNumeric = (rows, key) => {
  let seen = false;
  for (const row of rows) {
    const cell = readCell(row[key]);
    if (cell.kind === "blank") continue;
    if (cell.kind !== "number") return false;
    seen = true;
  }
  return seen;
};

// The document definition (exported for tests).
const buildDefinition = (report, { compress = true } = {}) => {
  const lang = cleanLang(report.lang);
  const info = describeMeta(report.meta, lang);
  const wide = report.columns.length > 6;
  const numeric = report.columns.map((column) => isNumeric(report.rows, column.key));
  const empty = tr("No records for these filters.", lang);
  const data = report.rows.length
    ? report.rows.map((row) =>
        report.columns.map((column, index) => ({ text: shown(row[column.key], lang), style: "cell", alignment: numeric[index] ? "right" : "left" }))
      )
    : [[{ text: empty, colSpan: report.columns.length, style: "cell", italics: true }, ...Array(Math.max(report.columns.length - 1, 0)).fill({})]];

  return {
    compress,
    pageSize: "A4",
    pageOrientation: wide ? "landscape" : "portrait",
    pageMargins: MARGINS,
    language: kit.LANGUAGE_TAG[lang],
    info: { title: report.meta.title, author: info.generatedBy, subject: info.reportId, creator: "STRAM PESO", keywords: "STRAM-PESO, LMD-PESO" },
    defaultStyle: { font: kit.FONT, fontSize: THEME.sizes.body },
    styles: { ...kit.BASE_STYLES, review: { margin: [0, 18, 0, 14] } },
    header: kit.pageHeader(info, MARGINS),
    footer: kit.pageFooter(info, MARGINS, lang),
    content: [
      { text: report.meta.title, style: "title" },
      {
        table: { widths: [120, "*"], body: report.meta.lines.map(([label, value]) => [{ text: tr(label, lang), style: "label" }, { text: text(value) }]) },
        layout: "noBorders",
      },
      { text: `${tr("Reviewed by", lang)}: ______________________________    ${tr("Date", lang)}: ________________`, style: "review" },
      {
        table: {
          headerRows: 1,
          keepWithHeaderRows: 1,
          dontBreakRows: true,
          widths: report.columns.map(() => "auto"),
          body: [
            report.columns.map((column, index) => ({ text: tr(column.label, lang), style: "th", alignment: numeric[index] ? "right" : "left" })),
            ...data,
          ],
        },
        layout: kit.bandedLayout,
      },
    ],
  };
};

const renderPdf = async (report, options) => kit.renderDefinition(buildDefinition(report, options));

module.exports = {
  contentType: "application/pdf",
  extension: "pdf",
  render: renderPdf,
  FONT_FILES: kit.FONT_FILES,
  buildDefinition,
};

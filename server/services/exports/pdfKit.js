// Shared PDF building blocks (pdfmake + embedded Noto Sans): font setup, the branded page header and
// footer, the table layout (green header row, light-green banding) and the renderer. Used by the report
// generator's PDF format and by the analytics summary PDF, so both look the same.
//
// Noto Sans (SIL Open Font License, server/assets/fonts) is embedded because the standard PDF fonts cannot
// print the peso sign (U+20B1) or every Filipino letter. Nothing is fetched from the network.

const path = require("path");
const { THEME, tr } = require("./exportKit");

const FONT_DIR = path.join(__dirname, "..", "..", "assets", "fonts");
const FONT = "NotoSans";
const FONT_FILES = {
  normal: path.join(FONT_DIR, "NotoSans_400Regular.ttf"),
  bold: path.join(FONT_DIR, "NotoSans_700Bold.ttf"),
  // The family has no italic files here; the regular face stands in so a style never fails.
  italics: path.join(FONT_DIR, "NotoSans_400Regular.ttf"),
  bolditalics: path.join(FONT_DIR, "NotoSans_700Bold.ttf"),
};

// pdfmake is loaded on first use, not at start-up: it pulls in fontkit (an ES module), and a
// report that is never a PDF should not pay for it.
let pdfmake = null;
let configured = false;
const configure = () => {
  if (configured) return;
  pdfmake = require("pdfmake");
  pdfmake.setFonts({ [FONT]: FONT_FILES });
  // Only the bundled font files may be read from disk.
  if (typeof pdfmake.setLocalAccessPolicy === "function") {
    pdfmake.setLocalAccessPolicy((target) => path.resolve(String(target)).startsWith(path.resolve(FONT_DIR) + path.sep));
  }
  // A document never loads an image or any other resource from a URL.
  if (typeof pdfmake.setUrlAccessPolicy === "function") pdfmake.setUrlAccessPolicy(() => false);
  configured = true;
};

const renderDefinition = async (definition) => {
  configure();
  return Buffer.from(await pdfmake.createPdf(definition).getBuffer());
};

const LANGUAGE_TAG = { en: "en-PH", fil: "fil-PH" };

const BASE_STYLES = {
  title: { fontSize: THEME.sizes.title, bold: true, color: THEME.green, margin: [0, 0, 0, 8] },
  heading: { fontSize: THEME.sizes.heading, bold: true, color: THEME.green, margin: [0, 12, 0, 6] },
  label: { bold: true, color: THEME.muted },
  th: { bold: true, color: THEME.white, fontSize: THEME.sizes.body },
  cell: { fontSize: THEME.sizes.body, color: THEME.ink },
  note: { fontSize: THEME.sizes.small, color: THEME.muted, italics: true },
};

// Branded header on every page: STRAM-PESO and LMD-PESO, the title, scope and period, and a yellow rule.
const pageHeader = (info, margins) => (currentPage, pageCount, pageSize) => {
  const width = pageSize.width - margins[0] - margins[2];
  return {
    margin: [margins[0], 18, margins[2], 0],
    stack: [
      {
        columns: [
          { text: "STRAM-PESO · LMD-PESO", bold: true, fontSize: 11, color: THEME.green, width: "auto" },
          { text: info.title, alignment: "right", fontSize: 9, bold: true, color: THEME.ink },
        ],
      },
      { canvas: [{ type: "rect", x: 0, y: 3, w: width, h: 2.5, color: THEME.yellow }] },
      { text: `${info.scope} · ${info.period}`, fontSize: THEME.sizes.small, color: THEME.muted, margin: [0, 3, 0, 0] },
    ],
  };
};

// Footer on every page: report ID and generated stamp on the left, "Page x of y" on the right.
const pageFooter = (info, margins, lang) => (currentPage, pageCount) => ({
  margin: [margins[0], 12, margins[2], 0],
  columns: [
    { text: [info.reportId, info.generatedAt].filter(Boolean).join(" · "), fontSize: THEME.sizes.small, color: THEME.muted },
    { text: `${tr("Page", lang)} ${currentPage} ${tr("of", lang)} ${pageCount}`, alignment: "right", fontSize: THEME.sizes.small, color: THEME.muted },
  ],
});

// Table layout: green header row, light-green banding, thin green-grey rules.
const bandedLayout = {
  fillColor: (rowIndex) => (rowIndex === 0 ? THEME.green : rowIndex % 2 === 0 ? THEME.greenSoft : null),
  hLineWidth: () => 0.5,
  vLineWidth: () => 0,
  hLineColor: () => THEME.greenBorder,
  paddingTop: () => 3,
  paddingBottom: () => 3,
  paddingLeft: () => 5,
  paddingRight: () => 5,
};

module.exports = { FONT, FONT_FILES, LANGUAGE_TAG, BASE_STYLES, configure, renderDefinition, pageHeader, pageFooter, bandedLayout };

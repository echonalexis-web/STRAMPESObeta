// Minimal CSV writer for exports; the rules live in services/exports/exportKit.js so every CSV in the
// system behaves the same: UTF-8 BOM (Excel shows Filipino letters), CRLF, one header row, minimal quoting,
// dates as YYYY-MM-DD, raw numbers, Yes/No, and a leading apostrophe on any text that starts with
// = + - @ (or a tab / carriage return) so a spreadsheet never reads it as a formula.
const { buildCsv, csvField } = require("../services/exports/exportKit");

const csvCell = (value) => csvField(value, "en");

// Returns a string (with the BOM) for callers that send it as text.
const toCsv = (columns, rows, options) => buildCsv(columns, rows, options).toString("utf8");

module.exports = { toCsv, csvCell };

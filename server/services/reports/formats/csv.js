// CSV: machine-friendly and plain. One header row of readable labels, then the data. UTF-8 with a BOM so
// Excel shows Filipino letters, CRLF line endings, minimal quoting (commas, quotes, line breaks), dates as
// YYYY-MM-DD, raw numbers, Yes/No, and the formula guard on every text cell. No title or blank rows: who
// prepared the file and when is in the report history and the audit log (the Report ID travels in the
// X-Report-Id response header).

const { buildCsv, cleanLang } = require("../../exports/exportKit");

// report = { meta, columns: [{ key, label }], rows: [{...}], lang }
const renderCsv = (report) => buildCsv(report.columns, report.rows, { lang: cleanLang(report.lang) });

module.exports = { contentType: "text/csv; charset=utf-8", extension: "csv", render: renderCsv };

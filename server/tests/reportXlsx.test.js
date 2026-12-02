// XLSX output: styled data sheet with a title block, report details sheet, hidden meta sheet, real cell
// types, print setup, text safety and the cap.

jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const ExcelJS = require("exceljs");
const { FORMAT_RENDERERS } = require("../services/reports/formats");
const xlsx = FORMAT_RENDERERS.xlsx;

const report = (overrides = {}) => ({
  meta: {
    title: "Jobs: 2026 Q4 (Oct to Dec)",
    dataset: "Jobs",
    scope: "Province of Marinduque",
    from: "2026-10-01",
    to: "2026-12-31",
    lines: [
      ["Report ID", "RPT-20261120-ABCDEFGH"],
      ["Prepared by", "Maria Santos"],
      ["Role", "admin"],
      ["Office or position", "PESO Manager"],
      ["Generated at", "2026-11-20 14:05 (Asia/Manila)"],
      ["Dataset", "Jobs"],
      ["Period", "2026 Q4 (Oct to Dec)"],
      ["Record count", "2"],
    ],
  },
  columns: [
    { key: "title", label: "Title" },
    { key: "slots", label: "Slots" },
    { key: "employer", label: "Employer" },
    { key: "postedAt", label: "Posted date" },
    { key: "rate", label: "Hire rate (%)" },
  ],
  rows: [
    { title: "Cashier ñ", slots: 3, employer: "Niño's Café", postedAt: "2026-10-05", rate: 12.5 },
    { title: "=HYPERLINK(\"http://x\")", slots: 1, employer: "+63 912", postedAt: "", rate: 0 },
  ],
  ...overrides,
});

const load = async (bytes) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  return workbook;
};

const HEADER_ROW = 8; // six title lines, one blank row, then the header

describe("xlsx renderer", () => {
  test("is a valid workbook: data sheet named by the dataset, report details, hidden meta", async () => {
    const bytes = await xlsx.render(report());
    expect(bytes.slice(0, 2).toString()).toBe("PK");
    const workbook = await load(bytes);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Jobs", "Report details", "_meta"]);
    expect(workbook.getWorksheet("_meta").state).toBe("hidden");
    expect(workbook.getWorksheet("Jobs").state).toBe("visible");
  });

  test("a sheet name never passes 31 characters or holds a forbidden character", async () => {
    const long = report({ meta: { ...report().meta, dataset: "A very long dataset name: with [bad] / chars" } });
    const [name] = (await load(await xlsx.render(long))).worksheets.map((sheet) => sheet.name);
    expect(name.length).toBeLessThanOrEqual(31);
    expect(name).not.toMatch(/[\[\]:*?/\\]/);
  });

  test("the title block names the report, scope, period, time and preparer, then a blank row, then the table", async () => {
    const data = (await load(await xlsx.render(report()))).getWorksheet("Jobs");
    expect(data.getRow(1).getCell(1).value).toBe("Jobs: 2026 Q4 (Oct to Dec)");
    expect(data.getRow(2).getCell(1).value).toBe("Scope: Province of Marinduque");
    expect(data.getRow(3).getCell(1).value).toBe("Period: 2026 Q4 (Oct to Dec)");
    expect(data.getRow(4).getCell(1).value).toBe("Generated at: 2026-11-20 14:05 (Asia/Manila)");
    expect(data.getRow(5).getCell(1).value).toBe("Prepared by: Maria Santos");
    expect(data.getRow(6).getCell(1).value).toBe("Report ID: RPT-20261120-ABCDEFGH");
    expect(data.getRow(7).getCell(1).value).toBeNull();
    expect(data.getRow(HEADER_ROW).values.slice(1)).toEqual(["Title", "Slots", "Employer", "Posted date", "Hire rate (%)"]);
  });

  test("header: bold white on dark green, wrapped; the title block and header are frozen; autofilter on the table", async () => {
    const data = (await load(await xlsx.render(report()))).getWorksheet("Jobs");
    const cell = data.getRow(HEADER_ROW).getCell(1);
    expect(cell.font.bold).toBe(true);
    expect(cell.font.color.argb).toBe("FFFFFFFF");
    expect(cell.fill.fgColor.argb).toBe("FF1B5E20");
    expect(cell.alignment.wrapText).toBe(true);
    expect(data.views[0]).toMatchObject({ state: "frozen", ySplit: HEADER_ROW });
    expect(data.autoFilter).toBeTruthy();
    expect(JSON.stringify(data.autoFilter)).toMatch(/A8|"row":8/);
  });

  test("real cell types: numbers right-aligned with a format, dates as real dates, percentages as real percentages", async () => {
    const data = (await load(await xlsx.render(report()))).getWorksheet("Jobs");
    const slots = data.getRow(HEADER_ROW + 1).getCell(2);
    expect(typeof slots.value).toBe("number");
    expect(slots.value).toBe(3);
    expect(slots.numFmt).toBe("#,##0");
    expect(slots.alignment.horizontal).toBe("right");
    const posted = data.getRow(HEADER_ROW + 1).getCell(4);
    expect(posted.value instanceof Date).toBe(true);
    expect(posted.value.toISOString().slice(0, 10)).toBe("2026-10-05");
    expect(posted.numFmt).toBe("yyyy-mm-dd");
    const rate = data.getRow(HEADER_ROW + 1).getCell(5);
    expect(rate.value).toBeCloseTo(0.125, 6);
    expect(rate.numFmt).toBe("0.0%");
    expect(data.getRow(HEADER_ROW + 1).getCell(1).value).toBe("Cashier ñ");
    expect(data.getRow(HEADER_ROW + 1).getCell(3).value).toBe("Niño's Café");
  });

  test("light row banding and thin borders", async () => {
    const data = (await load(await xlsx.render(report()))).getWorksheet("Jobs");
    expect(data.getRow(HEADER_ROW + 1).getCell(1).fill?.pattern).not.toBe("solid");
    expect(data.getRow(HEADER_ROW + 2).getCell(1).fill.fgColor.argb).toBe("FFE8F5E9");
    expect(data.getRow(HEADER_ROW + 1).getCell(1).border.top.style).toBe("thin");
  });

  test("print setup: landscape, one page wide, header row repeats, footer with page X of Y", async () => {
    const workbook = await load(await xlsx.render(report()));
    const data = workbook.getWorksheet("Jobs");
    expect(data.pageSetup).toMatchObject({ orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 });
    expect(data.pageSetup.printTitlesRow).toBe("8:8");
    expect(data.headerFooter.oddFooter).toMatch(/Page &P of &N/);
  });

  test("the details sheet prints who prepared the report, when and how", async () => {
    const details = (await load(await xlsx.render(report()))).getWorksheet("Report details");
    const rows = {};
    details.eachRow((row) => { rows[row.getCell(1).value] = row.getCell(2).value; });
    expect(rows["Prepared by"]).toBe("Maria Santos");
    expect(rows["Report ID"]).toBe("RPT-20261120-ABCDEFGH");
    expect(rows["Generated at"]).toBe("2026-11-20 14:05 (Asia/Manila)");
    expect(rows["Office or position"]).toBe("PESO Manager");
    expect(details.getRow(1).getCell(1).value).toBe("Jobs: 2026 Q4 (Oct to Dec)");
  });

  test("Filipino: labels follow the language, data stays as it is", async () => {
    const data = (await load(await xlsx.render(report({ lang: "fil" })))).getWorksheet("Jobs");
    expect(data.getRow(2).getCell(1).value).toBe("Saklaw: Lalawigan ng Marinduque");
    expect(data.getRow(HEADER_ROW).values.slice(1)).toEqual(["Pamagat", "Bakante", "Employer", "Petsa ng pag-post", "Antas ng pagtanggap (%)"]);
    expect(data.getRow(HEADER_ROW + 1).getCell(1).value).toBe("Cashier ñ");
  });

  test("a cell that could be read as a formula is written as text with a leading apostrophe", async () => {
    const data = (await load(await xlsx.render(report()))).getWorksheet("Jobs");
    const risky = data.getRow(HEADER_ROW + 2).getCell(1);
    expect(risky.value).toBe("'=HYPERLINK(\"http://x\")");
    expect(typeof risky.value).toBe("string");
    expect(risky.formula).toBeUndefined();
    expect(data.getRow(HEADER_ROW + 2).getCell(3).value).toBe("'+63 912");
  });

  test("the hidden sheet holds the same facts as JSON", async () => {
    const meta = (await load(await xlsx.render(report()))).getWorksheet("_meta");
    const json = JSON.parse(meta.getRow(1).getCell(1).value);
    expect(json).toMatchObject({ schemaVersion: 1, columns: ["title", "slots", "employer", "postedAt", "rate"], rows: 2 });
    expect(json.lines.find(([label]) => label === "Report ID")[1]).toBe("RPT-20261120-ABCDEFGH");
  });

  test("an empty report still has its title block and header", async () => {
    const data = (await load(await xlsx.render(report({ rows: [] })))).getWorksheet("Jobs");
    expect(data.rowCount).toBe(HEADER_ROW);
  });

  test("a large report is written (5,000 rows)", async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({ title: `Job ${i}`, slots: i, employer: "Acme", postedAt: "2026-10-05", rate: 1 }));
    const data = (await load(await xlsx.render(report({ rows })))).getWorksheet("Jobs");
    expect(data.rowCount).toBe(HEADER_ROW + 5000);
  });
});

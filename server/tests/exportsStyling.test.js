// Shared export style (CSV rules, file names, PDF page furniture), identical row counts across the three
// formats, and the Analytics summary PDF endpoint: guard, validation, content type, same totals as the
// analytics endpoint, suppression, audit.

process.env.DISABLE_RATE_LIMITS = "true";

jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../models/User", () => ({ find: jest.fn(), countDocuments: jest.fn(), findById: jest.fn() }));
jest.mock("../models/SystemSettings", () => ({ getSingleton: jest.fn() }));
jest.mock("../models/AuditLog", () => ({ create: jest.fn() }));
jest.mock("../services/auditService", () => ({ logAuditEvent: jest.fn().mockResolvedValue() }));
// pdfmake is an ES-module consumer that jest cannot load; the real render is checked outside jest. The
// document definition is what these tests read.
jest.mock("../services/exports/pdfKit", () => ({
  ...jest.requireActual("../services/exports/pdfKit"),
  renderDefinition: jest.fn(),
}));
jest.mock("../services/analytics/overviewStats", () => ({
  ...jest.requireActual("../services/analytics/overviewStats"),
  getAnalyticsOverview: jest.fn(),
}));

const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const ExcelJS = require("exceljs");
const User = require("../models/User");
const AuditLog = require("../models/AuditLog");
const pdfKit = require("../services/exports/pdfKit");
const overviewStats = require("../services/analytics/overviewStats");
const kit = require("../services/exports/exportKit");
const { FORMAT_RENDERERS } = require("../services/reports/formats");
const { WORDS } = require("../services/reports/analyticsSummaryPdf");

// ------------------------------------------------------------------ shared helper

describe("exportKit: CSV", () => {
  const cols = [{ key: "a", label: "Name" }, { key: "b", label: "Count" }, { key: "c", label: "Posted date" }, { key: "d", label: "Active" }];

  test("UTF-8 BOM, CRLF, one header row, readable labels, no blank or title rows", () => {
    const out = kit.buildCsv(cols, [{ a: "Niño", b: 3, c: "2026-10-05", d: true }, { a: "Ana", b: 0, c: "", d: false }]);
    expect(out.slice(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const text = out.toString("utf8");
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).split("\r\n");
    expect(lines).toEqual(["Name,Count,Posted date,Active", "Niño,3,2026-10-05,Yes", "Ana,0,,No", ""]);
    expect(text.slice(1)).not.toMatch(/(^|[^\r])\n/); // every line break is CRLF
  });

  test("quotes commas, quotes and line breaks; leaves plain text bare", () => {
    const text = kit.buildCsv([{ key: "a", label: "A" }], [{ a: "x,y" }, { a: 'say "hi"' }, { a: "two\nlines" }, { a: "plain" }]).toString("utf8");
    expect(text).toContain('"x,y"\r\n');
    expect(text).toContain('"say ""hi"""\r\n');
    expect(text).toContain('"two\nlines"\r\n');
    expect(text).toContain("plain\r\n");
  });

  test("formula guard: text starting with = + - @ gets an apostrophe; real numbers do not", () => {
    const text = kit.buildCsv([{ key: "a", label: "A" }], [{ a: "=SUM(A1)" }, { a: "+63 912" }, { a: "-1" }, { a: "@x" }, { a: -5 }]).toString("utf8");
    expect(text).toContain("'=SUM(A1)\r\n");
    expect(text).toContain("'+63 912\r\n");
    expect(text).toContain("'-1\r\n");
    expect(text).toContain("'@x\r\n");
    expect(text).toContain("\r\n-5\r\n");
  });

  test("Filipino labels and Yes/No follow the language; data is untouched", () => {
    const text = kit.buildCsv(cols, [{ a: "Niño", b: 3, c: "2026-10-05", d: true }], { lang: "fil" }).toString("utf8");
    expect(text.split("\r\n")[0]).toBe("﻿Pangalan,Bilang,Petsa ng pag-post,Active");
    expect(text).toContain("Niño,3,2026-10-05,Oo");
  });
});

describe("exportKit: names and cells", () => {
  test("file name: STRAMPESO_<Report>_<scope>_<start>_<end>.<ext>, ASCII only", () => {
    expect(kit.exportFileName({ report: "Jobs", scope: "Province", from: "2026-10-01", to: "2026-12-31", ext: "csv" })).toBe("STRAMPESO_Jobs_Province_2026-10-01_2026-12-31.csv");
    expect(kit.exportFileName({ report: "Employer ranking", scope: "Santa Cruz", from: "2026-01-01", to: "2026-01-31", ext: "xlsx" })).toBe("STRAMPESO_EmployerRanking_SantaCruz_2026-01-01_2026-01-31.xlsx");
    expect(kit.exportFileName({ report: "Niño/Café", scope: "", from: "2026-01-01", to: "2026-01-31", ext: "pdf" })).toBe("STRAMPESO_NinoCafe_Province_2026-01-01_2026-01-31.pdf");
  });

  test("readCell: kinds and language", () => {
    expect(kit.readCell(5)).toEqual({ kind: "number", value: 5 });
    expect(kit.readCell("2026-10-05")).toEqual({ kind: "date", value: "2026-10-05" });
    expect(kit.readCell(null).kind).toBe("blank");
    expect(kit.readCell(true, "fil").value).toBe("Oo");
    expect(kit.readCell("=1+1").value).toBe("'=1+1");
  });
});

// ------------------------------------------------------------------ the three formats keep every row

describe("row counts are identical across formats", () => {
  const rows = Array.from({ length: 37 }, (_, i) => ({ title: `Job ${i}`, slots: i, postedAt: "2026-10-05" }));
  const report = {
    meta: { title: "Jobs: test", dataset: "Jobs", scope: "Province of Marinduque", lines: [["Report ID", "RPT-1"], ["Prepared by", "Maria"], ["Generated at", "now"], ["Period", "test"]] },
    columns: [{ key: "title", label: "Title" }, { key: "slots", label: "Slots" }, { key: "postedAt", label: "Posted date" }],
    rows,
  };

  test("CSV, XLSX and PDF all carry the 37 rows", async () => {
    const csv = (await FORMAT_RENDERERS.csv.render(report)).toString("utf8").slice(1).split("\r\n").filter(Boolean);
    expect(csv.length - 1).toBe(37);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await FORMAT_RENDERERS.xlsx.render(report));
    expect(workbook.getWorksheet("Jobs").rowCount - 8).toBe(37);
    const table = FORMAT_RENDERERS.pdf.buildDefinition(report).content.find((block) => block.table && block.table.headerRows === 1).table;
    expect(table.body.length - 1).toBe(37);
  });
});

// ------------------------------------------------------------------ PDF page furniture

describe("report PDF: shared page furniture", () => {
  const pdf = FORMAT_RENDERERS.pdf;
  const report = {
    meta: { title: "Jobs: test", dataset: "Jobs", scope: "Boac", lines: [["Report ID", "RPT-1"], ["Prepared by", "Maria Santos"], ["Generated at", "2026-11-20 14:05 (Asia/Manila)"], ["Period", "2026 Q4"], ["Municipality", "Boac"]] },
    columns: [{ key: "title", label: "Title" }, { key: "slots", label: "Slots" }],
    rows: [{ title: "Cashier", slots: 3 }],
  };

  test("a branded header on every page: STRAM-PESO and LMD-PESO, title, scope, period", () => {
    const definition = pdf.buildDefinition(report);
    const json = JSON.stringify(definition.header(2, 5, { width: 595, height: 842 }));
    expect(json).toContain("STRAM-PESO");
    expect(json).toContain("LMD-PESO");
    expect(json).toContain("Jobs: test");
    expect(json).toContain("Boac");
    expect(json).toContain("2026 Q4");
  });

  test("green header row, banding, numbers right-aligned, no orphan header, document language and title", () => {
    const definition = pdf.buildDefinition(report);
    const table = definition.content.find((block) => block.table && block.table.headerRows === 1);
    expect(table.layout.fillColor(0)).toBe("#1b5e20");
    expect(table.layout.fillColor(2)).toBe("#e8f5e9");
    expect(table.layout.fillColor(1)).toBeNull();
    expect(table.table.keepWithHeaderRows).toBe(1);
    expect(table.table.body[1][1].alignment).toBe("right");
    expect(table.table.body[1][0].alignment).toBe("left");
    expect(definition.language).toBe("en-PH");
    expect(definition.info.title).toBe("Jobs: test");
  });

  test("Filipino reports are tagged fil-PH and the footer reads Pahina x ng y", () => {
    const definition = pdf.buildDefinition({ ...report, lang: "fil" });
    expect(definition.language).toBe("fil-PH");
    expect(JSON.stringify(definition.footer(2, 5))).toContain("Pahina 2 ng 5");
  });
});

// ------------------------------------------------------------------ the summary PDF endpoint

describe("GET /admin/analytics/summary-pdf", () => {
  const ACTOR = "111111111111111111111111";
  const app = express();
  app.use(express.json());
  const router = require("../routes/adminRoutes");
  app.use("/api/admin", router);

  const cellOf = (value, suppressed = false) => ({ value, suppressed });
  const fixture = (municipality) => ({
    period: { preset: "30d", label: "x", from: "2026-11-01", to: "2026-11-30", granularity: "day" },
    municipality,
    cards: { applications: 1240, hires: 87, vacancies: { open: 40, closed: 12, archived: 5, total: 57 }, jobseekers: 310 },
    trend: {
      granularity: "day",
      applications: [{ key: "a", label: "2026-11-01", value: 4 }, { key: "b", label: "2026-11-02", value: 9 }],
      hires: [{ key: "a", label: "2026-11-01", value: 0 }, { key: "b", label: "2026-11-02", value: 1 }],
      vacancies: [{ key: "a", label: "2026-11-01", value: 2 }, { key: "b", label: "2026-11-02", value: 0 }],
    },
    applicationsByStatus: { total: 1240, items: [["pending", 700], ["hired", 87], ["rejected", 453], ["other", 0]].map(([key, count]) => ({ key, count, percent: Math.round((count / 1240) * 1000) / 10 })) },
    vacanciesByStatus: { total: 57, items: [["open", 40], ["closed", 12], ["archived", 5]].map(([key, count]) => ({ key, count, percent: Math.round((count / 57) * 1000) / 10 })) },
    topEmployers: { rows: [], minimums: { postings: 1, applicants: 3, hires: 1 } },
    topRoles: [{ title: "Cashier", count: 120 }],
    municipalities: [
      { municipality: "Boac (Capital)", applications: cellOf(600), hires: cellOf(50), vacancies: cellOf(30) },
      { municipality: "Gasan", applications: cellOf(3, true), hires: cellOf(1, true), vacancies: cellOf(2, true) },
      { municipality: "Other / Outside Province", applications: cellOf(640), hires: cellOf(37), vacancies: cellOf(25) },
    ],
  });

  const as = (role) => {
    // The auth middleware awaits select(); the service calls select().lean(). One document serves both.
    const doc = { role, isActive: true, tokenVersion: 0, name: "Maria Santos" };
    User.findById.mockImplementation(() => ({
      select: () => {
        const result = Promise.resolve(doc);
        result.lean = () => Promise.resolve(doc);
        return result;
      },
    }));
    return "Bearer " + jwt.sign({ id: ACTOR }, process.env.JWT_SECRET || (process.env.JWT_SECRET = "local-test-secret"));
  };

  let rendered;
  beforeEach(() => {
    jest.clearAllMocks();
    User.findById.mockReset(); // clearAllMocks leaves queued mockImplementationOnce values behind
    rendered = null;
    AuditLog.create.mockResolvedValue({});
    pdfKit.renderDefinition.mockImplementation(async (definition) => {
      rendered = definition;
      return Buffer.from("%PDF-1.7 test");
    });
    // Validation is the real one; only the database aggregation is replaced.
    overviewStats.getAnalyticsOverview.mockImplementation(async (query) => fixture(overviewStats.parseOverviewQuery(query).municipality));
  });

  const content = () => JSON.stringify(rendered.content);

  test("only admin and superadmin: other roles and anonymous callers are refused before anything runs", async () => {
    for (const role of ["jobseeker", "employer"]) {
      const res = await request(app).get("/api/admin/analytics/summary-pdf").set("Authorization", as(role));
      expect(res.status).toBe(403);
    }
    expect((await request(app).get("/api/admin/analytics/summary-pdf")).status).toBeGreaterThanOrEqual(401);
    expect(overviewStats.getAnalyticsOverview).not.toHaveBeenCalled();
    expect(AuditLog.create).not.toHaveBeenCalled();
  });

  test("bad period, custom range or municipality is a 400 and no file", async () => {
    for (const q of ["period=forever", "period=custom", "period=custom&from=2026-12-01&to=2026-11-01", "municipality=Atlantis"]) {
      const res = await request(app).get(`/api/admin/analytics/summary-pdf?${q}`).set("Authorization", as("admin"));
      expect(res.status).toBe(400);
    }
    expect(pdfKit.renderDefinition).not.toHaveBeenCalled();
    expect(AuditLog.create).not.toHaveBeenCalled();
  });

  test("an admin gets application/pdf named STRAMPESO_Analytics_<scope>_<start>_<end>.pdf, and the download is audited", async () => {
    const res = await request(app).get("/api/admin/analytics/summary-pdf?period=30d").set("Authorization", as("admin"));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/pdf/);
    expect(res.headers["content-disposition"]).toBe('attachment; filename="STRAMPESO_Analytics_Province_2026-11-01_2026-11-30.pdf"');
    expect(res.headers["cache-control"]).toBe("no-store");
    const audit = AuditLog.create.mock.calls[0][0];
    expect(audit).toMatchObject({ actorId: ACTOR, actorRole: "admin", action: "analytics.summary.downloaded" });
    expect(audit.metadata).toMatchObject({ scope: "Province of Marinduque", period: "2026-11-01 to 2026-11-30" });
    expect(JSON.stringify(audit)).not.toMatch(/password|token|email/i);
  });

  test("a superadmin may download; one municipality changes the scope, the file name and highlights its row", async () => {
    const res = await request(app).get("/api/admin/analytics/summary-pdf?period=30d&municipality=Boac%20(Capital)").set("Authorization", as("superadmin"));
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("STRAMPESO_Analytics_BoacCapital_2026-11-01_2026-11-30.pdf");
    expect(content()).toContain("Boac (Capital) received 1,240 applications");
    expect(content()).toContain('"fillColor":"#fff3bf"');
  });

  test("its totals equal the analytics endpoint's totals for the same filter", async () => {
    const screen = await request(app).get("/api/admin/analytics/overview?period=30d").set("Authorization", as("admin"));
    expect(screen.status).toBe(200);
    const { cards } = screen.body;
    await request(app).get("/api/admin/analytics/summary-pdf?period=30d").set("Authorization", as("admin"));
    const printed = content();
    expect(printed).toContain(cards.applications.toLocaleString("en-PH"));
    expect(printed).toContain(String(cards.hires));
    expect(printed).toContain(String(cards.vacancies.total));
    expect(printed).toContain(String(cards.jobseekers));
    expect(printed).toContain(`${cards.vacancies.open} open`);
    // and the same aggregation ran for both, with the same query
    const queries = overviewStats.getAnalyticsOverview.mock.calls.map(([q]) => q);
    expect(queries[0]).toEqual(queries[1]);
  });

  test("numbers never come from the client: unknown query values are ignored", async () => {
    await request(app).get("/api/admin/analytics/summary-pdf?period=30d&applications=999999&hires=999999").set("Authorization", as("admin"));
    expect(content()).not.toContain("999,999");
  });

  test("suppressed cells stay hidden, the note says why, and totals leave them out", async () => {
    await request(app).get("/api/admin/analytics/summary-pdf?period=30d").set("Authorization", as("admin"));
    const printed = content();
    expect(printed).toContain(WORDS.en.underFive);
    expect(printed).toContain(WORDS.en.suppressedNote);
    expect(printed).not.toContain('"text":"3"'); // Gasan's hidden 3 applications is not printed
    expect(printed).toContain("—"); // a total that would include hidden cells prints a dash, not a partial sum
  });

  test("an empty ranking prints 'Nothing to rank yet.' with the minimum rule", async () => {
    await request(app).get("/api/admin/analytics/summary-pdf?period=30d").set("Authorization", as("admin"));
    expect(content()).toContain("Nothing to rank yet.");
    expect(content()).toContain("Needs 1+ posting, 3+ applicants and 1+ hire in the period.");
  });

  test("the plain sentences use data only; Filipino switches the words and the document language", async () => {
    await request(app).get("/api/admin/analytics/summary-pdf?period=30d&lang=fil").set("Authorization", as("admin"));
    expect(rendered.language).toBe("fil-PH");
    expect(content()).toContain("Buod");
    expect(content()).toContain("Mula 2026-11-01 hanggang 2026-11-30");
    expect(content()).toContain("Wala pang mairaranggo.");
    await request(app).get("/api/admin/analytics/summary-pdf?period=30d").set("Authorization", as("admin"));
    expect(content()).toContain("Between 2026-11-01 and 2026-11-30, Province of Marinduque recorded 1,240 applications and 87 hires across 57 vacancies.");
    expect(content()).toContain("Cashier (120 applications)");
  });

  test("a failed audit write fails the request and no file is sent", async () => {
    AuditLog.create.mockRejectedValue(new Error("db down"));
    const res = await request(app).get("/api/admin/analytics/summary-pdf?period=30d").set("Authorization", as("admin"));
    expect(res.status).toBe(500);
    expect(res.headers["content-type"]).not.toMatch(/application\/pdf/);
  });
});

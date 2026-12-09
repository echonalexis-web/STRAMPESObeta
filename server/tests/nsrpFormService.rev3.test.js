// NSRP Form 1 Rev 3 export. The printed marks are drawn into the PDF content
// stream, so the tests read them back with pdfjs-dist. pdfjs-dist is ESM-only
// and Jest runs CommonJS here, so server/tests/helpers/pdfTextItems.mjs does the
// extraction in a child process and returns the text items as JSON.
jest.mock("../models/NsrpTemplate", () => ({ findOne: jest.fn() }));
const NsrpTemplate = require("../models/NsrpTemplate");

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { PDFDocument } = require("pdf-lib");
const { fillForm1, decodeEntities, formatHeight, formatWeight } = require("../services/nsrpFormService");
const { getAgeFromDate } = require("../utils/age");
const {
  fixtureUser,
  fixtureJobseekerProfile,
  fixtureMinimalUser,
  fixtureMinimalJobseekerProfile,
} = require("../services/nsrpSampleData");

jest.setTimeout(60000);

const TEMPLATE_PATH = path.join(__dirname, "..", "assets", "templates", "NSRP-Form-1-Jobseeker-Reg-Form.pdf");
const SCRIPT_PATH = path.join(__dirname, "helpers", "pdfTextItems.mjs");

// One child process reads every PDF it is given: one entry per buffer, each a list of text items.
const extractMany = (buffers) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nsrp-rev3-"));
  const files = buffers.map((buffer, index) => {
    const file = path.join(dir, `form-${index}.pdf`);
    fs.writeFileSync(file, buffer);
    return file;
  });
  try {
    const out = execFileSync(process.execPath, [SCRIPT_PATH, ...files], { cwd: path.join(__dirname, ".."), maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
    return JSON.parse(out.toString());
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
const extractItems = (buffer) => extractMany([buffer])[0];

const key = (item) => `${item.page}|${item.text}|${item.x}|${item.y}`;
let templateItems;
let templateKeys;

beforeAll(() => {
  templateItems = extractItems(fs.readFileSync(TEMPLATE_PATH));
  templateKeys = new Set(templateItems.map(key));
});

beforeEach(() => {
  NsrpTemplate.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
});

const buildInputs = (profileOverrides = {}, userOverrides = {}, base = {}) => ({
  profile: { ...(base.profile || fixtureJobseekerProfile), ...profileOverrides },
  user: { ...(base.user || fixtureUser), ...userOverrides },
});
const toResult = (buffer, items) => {
  const drawn = items.filter((item) => !templateKeys.has(key(item)));
  return { buffer, drawn, text: drawn.map((i) => i.text).join(" | ") };
};

// Fills Form 1 and returns the PDF plus only the items that were drawn on top of the template.
const fill = async (profileOverrides = {}, userOverrides = {}, base = {}) => {
  const { profile, user } = buildInputs(profileOverrides, userOverrides, base);
  const buffer = await fillForm1(profile, user);
  return toResult(buffer, extractItems(buffer));
};

// Same, for a list of [profileOverrides, userOverrides] cases, extracted in one child process.
const fillMany = async (cases) => {
  const buffers = [];
  for (const [profileOverrides, userOverrides] of cases) {
    const { profile, user } = buildInputs(profileOverrides, userOverrides);
    buffers.push(await fillForm1(profile, user));
  }
  const items = extractMany(buffers);
  return buffers.map((buffer, index) => toResult(buffer, items[index]));
};

// The square before a printed label: the "☐" glyph on the same line, just left of the label.
const boxFor = (page, label, occurrence = 0) => {
  const labels = templateItems
    .filter((i) => i.page === page && (i.text === label || i.text.startsWith(label)))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const target = labels[occurrence];
  if (!target) throw new Error(`label not found on page ${page}: ${label}`);
  const box = templateItems
    .filter((i) => i.page === page && i.text === "☐" && Math.abs(i.y - target.y) < 0.6 && i.x < target.x && target.x - i.x < 16)
    .sort((a, b) => b.x - a.x)[0];
  if (!box) throw new Error(`no box before label on page ${page}: ${label}`);
  return { page, x: box.x, y: box.y };
};

const marksOf = (drawn) => drawn.filter((i) => i.text === "X");
const isMarked = (drawn, box) =>
  marksOf(drawn).some((m) => m.page === box.page && m.x >= box.x && m.x <= box.x + 5 && m.y >= box.y - 1.5 && m.y <= box.y + 2);
const markedLabels = (drawn, page, labels) => labels.filter((label) => isMarked(drawn, boxFor(page, label)));
const hasText = (drawn, needle, page) => drawn.some((i) => (!page || i.page === page) && i.text.includes(needle));

describe("fillForm1 on the Rev 3 template", () => {
  test("the bundled template is the 2-page Letter Rev 3 form and the export keeps that size", async () => {
    const { buffer } = await fill();
    const doc = await PDFDocument.load(buffer);
    expect(doc.getPageCount()).toBe(2);
    doc.getPages().forEach((page) => {
      expect(page.getSize()).toEqual({ width: 612, height: 792 });
    });
    expect(templateItems.some((i) => i.text.includes("NSRP Form 1.REV 3"))).toBe(true);
  });

  test("prints identity, age, contact and address from a full profile", async () => {
    const { drawn } = await fill();
    const age = String(getAgeFromDate(fixtureUser.dateOfBirth));
    expect(hasText(drawn, "Dela Peña", 1)).toBe(true);
    expect(hasText(drawn, "Juan Carlos", 1)).toBe(true);
    expect(hasText(drawn, "Santos", 1)).toBe(true);
    expect(hasText(drawn, "Jr.", 1)).toBe(true);
    expect(hasText(drawn, "05/15/1995", 1)).toBe(true);
    expect(drawn.some((i) => i.page === 1 && i.text === age)).toBe(true);
    expect(hasText(drawn, "Boac, Marinduque", 1)).toBe(true);
    expect(hasText(drawn, "Filipino", 1)).toBe(true);
    expect(hasText(drawn, "juan.delapena@example.com", 1)).toBe(true);
    expect(hasText(drawn, "0918", 1)).toBe(true);
    expect(hasText(drawn, "(042) 332-1234", 1)).toBe(true);
    expect(hasText(drawn, "123 Rizal Street", 1)).toBe(true);
    expect(hasText(drawn, "456 Mabini Street", 1)).toBe(true);
    expect(isMarked(drawn, boxFor(1, "Male"))).toBe(true);
    expect(isMarked(drawn, boxFor(1, "Female"))).toBe(false);
  });

  test("keeps accented letters such as the n-tilde in Peña", async () => {
    const { drawn } = await fill({}, { surname: "Peña" });
    expect(drawn.some((i) => i.page === 1 && i.text === "Peña")).toBe(true);
  });

  test("Prefer not to say for sex prints nothing", async () => {
    const { drawn } = await fill({}, { gender: "Prefer not to say" });
    expect(markedLabels(drawn, 1, ["Male", "Female"])).toEqual([]);
  });

  test("civil status Divorced ticks Others, specify and prints the stored value", async () => {
    const { drawn } = await fill({ civilStatus: "Divorced", civilStatusOther: null });
    expect(isMarked(drawn, boxFor(1, "Others, specify:"))).toBe(true);
    expect(drawn.some((i) => i.page === 1 && i.text === "Divorced")).toBe(true);
    expect(markedLabels(drawn, 1, ["Single", "Married", "Widowed", "Separated"])).toEqual([]);
  });

  test("civil status Other prints civilStatusOther; Prefer not to say ticks nothing", async () => {
    const other = await fill({ civilStatus: "Other", civilStatusOther: "Annulled" });
    expect(isMarked(other.drawn, boxFor(1, "Others, specify:"))).toBe(true);
    expect(other.drawn.some((i) => i.text === "Annulled")).toBe(true);
    expect(other.drawn.some((i) => i.text === "Other")).toBe(false);

    const none = await fill({ civilStatus: "Prefer not to say", civilStatusOther: null });
    expect(markedLabels(none.drawn, 1, ["Single", "Married", "Widowed", "Separated", "Others, specify:"])).toEqual([]);
    expect(hasText(none.drawn, "Prefer not", 1)).toBe(false);
  });

  test("each of Single, Married, Widowed and Separated ticks only its own box", async () => {
    const statuses = ["Single", "Married", "Widowed", "Separated"];
    const results = await fillMany(statuses.map((civilStatus) => [{ civilStatus }, {}]));
    results.forEach(({ drawn }, index) => {
      expect(markedLabels(drawn, 1, [...statuses, "Others, specify:"])).toEqual([statuses[index]]);
    });
  });

  test("height and weight are printed in the unit the user chose", async () => {
    const metric = await fill({ height: 170, heightUnit: "cm", weight: 65, weightUnit: "kg" });
    expect(hasText(metric.drawn, "170 cm", 1)).toBe(true);
    expect(hasText(metric.drawn, "65 kg", 1)).toBe(true);

    const imperial = await fill({ height: 170, heightUnit: "ft_in", weight: 65, weightUnit: "lb" });
    expect(hasText(imperial.drawn, "5 ft 7 in", 1)).toBe(true);
    expect(hasText(imperial.drawn, "143 lb", 1)).toBe(true);
    expect(hasText(imperial.drawn, "170 cm", 1)).toBe(false);
  });

  test("formatHeight and formatWeight convert from the stored cm / kg", () => {
    expect(formatHeight(170, "cm")).toBe("170 cm");
    expect(formatHeight(170, "ft_in")).toBe("5 ft 7 in");
    expect(formatHeight(182.9, "ft_in")).toBe("6 ft 0 in");
    expect(formatHeight(null, "cm")).toBe("");
    expect(formatWeight(65, "kg")).toBe("65 kg");
    expect(formatWeight(65, "lb")).toBe("143 lb");
    expect(formatWeight(undefined, "kg")).toBe("");
  });

  test("permanent address: same-as-present ticks the box and prints no second copy", async () => {
    const present = { street: "1 Same St", barangay: "Poblacion", municipality: "Boac", province: "Marinduque" };
    const same = await fill({ presentAddress: present, permanentAddress: { ...present, street: " 1 same st ", province: "MARINDUQUE" } });
    expect(isMarked(same.drawn, boxFor(1, "check if same as Present Address"))).toBe(true);
    expect(same.drawn.filter((i) => i.page === 1 && i.text.toLowerCase().includes("1 same st")).length).toBe(1);

    const different = await fill({});
    expect(isMarked(different.drawn, boxFor(1, "check if same as Present Address"))).toBe(false);
    expect(hasText(different.drawn, "456 Mabini Street", 1)).toBe(true);
  });

  test("disability boxes; None and Prefer not to say tick nothing", async () => {
    const full = await fill({ disability: ["Visual", "Hearing", "Speech", "Physical", "Others"], disabilityOther: "Color blindness" });
    expect(markedLabels(full.drawn, 1, ["Visual", "Hearing", "Speech", "Physical"]).length).toBe(4);
    expect(isMarked(full.drawn, boxFor(1, "Others, specify:", 1))).toBe(true);
    expect(hasText(full.drawn, "Color blindness", 1)).toBe(true);

    for (const value of ["None", "Prefer not to say"]) {
      const { drawn } = await fill({ disability: [value], disabilityOther: null });
      expect(markedLabels(drawn, 1, ["Visual", "Hearing", "Speech", "Physical"])).toEqual([]);
      expect(isMarked(drawn, boxFor(1, "Others, specify:", 1))).toBe(false);
    }
  });

  test("employment status, type and reason tick the matching boxes", async () => {
    const cases = [
      [{ employmentStatus: "employed", employmentType: "wage" }, ["Employed", "Wage Employed"]],
      [{ employmentStatus: "employed", employmentType: "self" }, ["Employed", "Self Employed"]],
      [{ employmentStatus: "unemployed", unemploymentReason: "fresh_grad" }, ["Unemployed", "New Entrant/Fresh Graduate"]],
      [{ employmentStatus: "unemployed", unemploymentReason: "finished_contract" }, ["Unemployed", "Finished Contract"]],
      [{ employmentStatus: "unemployed", unemploymentReason: "resigned" }, ["Unemployed", "Resigned"]],
      [{ employmentStatus: "unemployed", unemploymentReason: "retired" }, ["Unemployed", "Retired"]],
      [{ employmentStatus: "unemployed", unemploymentReason: "laidoff_local" }, ["Unemployed", "Terminated/Laidoff(local)"]],
      [{ employmentStatus: "unemployed", unemploymentReason: "laidoff_abroad", laidoffCountry: "Qatar" }, ["Unemployed", "Terminated/Laidoff(abroad)"]],
      [{ employmentStatus: "unemployed", unemploymentReason: "lost_informal_work" }, ["Unemployed"]],
      [{ employmentStatus: "unemployed", unemploymentReason: "not_applicable" }, ["Unemployed"]],
      [{ employmentStatus: "not_applicable" }, []],
      [{ employmentStatus: "Prefer not to say" }, []],
    ];
    const base = { employmentType: null, unemploymentReason: null, laidoffCountry: null };
    const results = await fillMany(cases.map(([overrides]) => [{ ...base, ...overrides }, {}]));
    const all = [
      "Employed", "Unemployed", "Wage Employed", "Self Employed", "New Entrant/Fresh Graduate", "Finished Contract",
      "Resigned", "Retired", "Terminated/Laidoff(local)", "Terminated/Laidoff(abroad)",
    ];
    results.forEach(({ drawn }, index) => {
      const [overrides, expected] = cases[index];
      expect(markedLabels(drawn, 1, all).sort()).toEqual([...expected].sort());
      expect(hasText(drawn, "Qatar", 1)).toBe(overrides.laidoffCountry === "Qatar");
    });
  });

  test("actively looking, willing to work, 4Ps, OFW answers", async () => {
    const yes = await fill({
      activelyLookingForWork: true, lookingDuration: "3 months", willingToWorkImmediately: false, availableWhen: "Next month",
      is4psBeneficiary: true, _4psHouseholdId: "4Ps-9", isOfw: true, isRepatriated: true,
    });
    expect(isMarked(yes.drawn, boxFor(1, "Yes", 0))).toBe(true);
    expect(isMarked(yes.drawn, boxFor(1, "No", 0))).toBe(false);
    expect(isMarked(yes.drawn, boxFor(1, "Yes", 1))).toBe(false);
    expect(isMarked(yes.drawn, boxFor(1, "No", 1))).toBe(true);
    expect(isMarked(yes.drawn, boxFor(1, "Yes", 2))).toBe(true);
    expect(hasText(yes.drawn, "3 months", 1)).toBe(true);
    expect(hasText(yes.drawn, "Next month", 1)).toBe(true);
    expect(hasText(yes.drawn, "4Ps-9", 1)).toBe(true);
    // The OFW and "considering coming back" squares come after their labels, so they are addressed by position.
    expect(isMarked(yes.drawn, { page: 1, x: 105, y: 347.2 })).toBe(true);
    expect(isMarked(yes.drawn, { page: 1, x: 411.8, y: 347.2 })).toBe(true);

    const no = await fill({
      activelyLookingForWork: false, lookingDuration: null, willingToWorkImmediately: true, availableWhen: null,
      is4psBeneficiary: false, _4psHouseholdId: null, isOfw: false, isRepatriated: false,
    });
    expect(isMarked(no.drawn, boxFor(1, "No", 0))).toBe(true);
    expect(isMarked(no.drawn, boxFor(1, "Yes", 1))).toBe(true);
    expect(isMarked(no.drawn, boxFor(1, "No", 2))).toBe(true);
    expect(isMarked(no.drawn, { page: 1, x: 105, y: 347.2 })).toBe(false);
    expect(isMarked(no.drawn, { page: 1, x: 411.8, y: 347.2 })).toBe(false);
  });

  test("job preference rows come from jobPreferences, salary prints as min - max", async () => {
    const { drawn } = await fill();
    ["Encoder", "IT-BPM", "Office Clerk", "Government", "Cashier", "Retail"].forEach((word) => {
      expect(hasText(drawn, word, 1)).toBe(true);
    });
    expect(hasText(drawn, "15,000 - 20,000", 1)).toBe(true);
    expect(isMarked(drawn, boxFor(1, "Local,specify cities/municipalities:"))).toBe(true);
    expect(isMarked(drawn, boxFor(1, "Overseas,specify countries:"))).toBe(true);
    ["Boac", "Mogpog", "Santa Cruz", "Singapore", "Japan", "Canada"].forEach((word) => {
      expect(drawn.some((i) => i.page === 1 && i.text === word)).toBe(true);
    });
  });

  test("a row with a blank industry prints preferredIndustries[row]; a row with its own industry keeps it", async () => {
    const { drawn } = await fill({
      jobPreferences: [
        { occupation: "Welder", industry: "" },
        { occupation: "Driver", industry: "Own Industry" },
        { occupation: "Cook", industry: "   " },
      ],
      preferredIndustries: ["Construction", "Transport", "Hospitality", "Fourth Industry"],
    });
    ["Welder", "Construction", "Driver", "Own Industry", "Cook", "Hospitality"].forEach((word) => {
      expect(drawn.some((i) => i.page === 1 && i.text === word)).toBe(true);
    });
    // row 2 has its own industry, so preferredIndustries[1] is not used; the 4th industry has no row
    expect(drawn.some((i) => i.page === 1 && i.text === "Transport")).toBe(false);
    expect(drawn.some((i) => i.page === 1 && i.text === "Fourth Industry")).toBe(false);
  });

  test("a saved industry with no occupation is not printed as a row", async () => {
    const { drawn } = await fill({
      jobPreferences: [{ occupation: "", industry: "Orphan Industry" }, { occupation: "Welder", industry: "" }],
      preferredIndustries: ["Construction"],
    });
    expect(drawn.some((i) => i.page === 1 && i.text === "Orphan Industry")).toBe(false);
    expect(drawn.some((i) => i.page === 1 && i.text === "Welder")).toBe(true);
    expect(drawn.some((i) => i.page === 1 && i.text === "Construction")).toBe(true);
  });

  test("only rows that have an occupation get a fallback industry", async () => {
    const { drawn } = await fill({
      jobPreferences: [{ occupation: "Welder", industry: "" }],
      preferredIndustries: ["Construction", "Transport"],
    });
    expect(drawn.some((i) => i.page === 1 && i.text === "Welder")).toBe(true);
    expect(drawn.some((i) => i.page === 1 && i.text === "Construction")).toBe(true);
    expect(drawn.some((i) => i.page === 1 && i.text === "Transport")).toBe(false);
  });

  test("legacy preferredOccupations and preferredIndustries are paired by index, max 3 rows", async () => {
    const { drawn } = await fill({
      jobPreferences: [],
      preferredOccupations: ["Welder", "Driver", "Cook", "Fourth Job"],
      preferredIndustries: ["Construction", "Transport"],
      expectedSalaryMin: 18000,
      expectedSalaryMax: null,
    });
    ["Welder", "Construction", "Driver", "Transport", "Cook"].forEach((word) => {
      expect(drawn.some((i) => i.page === 1 && i.text === word)).toBe(true);
    });
    expect(hasText(drawn, "Fourth Job")).toBe(false);
    expect(drawn.some((i) => i.page === 1 && i.text === "18,000")).toBe(true);
  });

  test("education: level box, mm/yy, school, course, awards", async () => {
    const { drawn } = await fill({}, { educationalAttainment: "College Graduate" });
    expect(isMarked(drawn, boxFor(1, "College Graduate"))).toBe(true);
    expect(isMarked(drawn, boxFor(1, "Yes", 3))).toBe(false);
    expect(isMarked(drawn, boxFor(1, "No", 3))).toBe(true);
    expect(drawn.some((i) => i.page === 1 && i.text === "03/20")).toBe(true);
    expect(hasText(drawn, "Marinduque State University", 1)).toBe(true);
    expect(hasText(drawn, "Master of Information Technology", 1)).toBe(true);
    expect(hasText(drawn, "Cum Laude", 1)).toBe(true);

    const yearOnly = await fill({ yearGraduated: "2019" });
    expect(yearOnly.drawn.some((i) => i.page === 1 && i.text === "19")).toBe(true);
    const slash = await fill({ yearGraduated: "11/2018" });
    expect(slash.drawn.some((i) => i.page === 1 && i.text === "11/18")).toBe(true);
    const other = await fill({ schoolAttended: "Other", schoolAttendedOther: "Gasan Academy" });
    expect(hasText(other.drawn, "Gasan Academy", 1)).toBe(true);
  });

  test("every stored educational attainment ticks the matching Rev 3 level box", async () => {
    const cases = [
      ["No formal education", "No formal education"],
      ["Elementary Level", "Elementary Level"],
      ["Elementary Graduate", "Elementary Graduate"],
      ["High School Level", "High School Level"],
      ["High School Graduate", "High School Graduate"],
      ["Senior High School Graduate", "High School Graduate"],
      ["College Level", "College level"],
      ["College Undergraduate", "College level"],
      ["College Graduate", "College Graduate"],
      ["Vocational / TESDA", "Technical-vocational graduate"],
      ["Post Graduate", "Post Graduate"],
      ["Master's Degree", "Post Graduate"],
      ["Doctorate", "Post Graduate"],
    ];
    const levels = [
      "No formal education", "Elementary Level", "Elementary Graduate", "High School Level", "High School Graduate",
      "College level", "College Graduate", "Technical-vocational graduate", "Post Graduate",
    ];
    const results = await fillMany(cases.map(([stored]) => [{}, { educationalAttainment: stored }]));
    results.forEach(({ drawn }, index) => {
      expect(markedLabels(drawn, 1, levels)).toEqual([cases[index][1]]);
    });
  });

  test("training rows: three rows, duration range, completed Yes/No, other institution", async () => {
    const { drawn } = await fill();
    expect(isMarked(drawn, boxFor(2, "Yes", 0))).toBe(true);
    expect(hasText(drawn, "Computer Systems Servicing NC II", 2)).toBe(true);
    expect(hasText(drawn, "01/14/2019 to 03/29/2019", 2)).toBe(true);
    expect(hasText(drawn, "Boac PESO", 2)).toBe(true);
    expect(hasText(drawn, "Certificate of Completion", 2)).toBe(true);
    // Completed: row 1 Yes, row 2 No, row 3 unanswered (neither box).
    expect(isMarked(drawn, boxFor(2, "Yes", 1))).toBe(true);
    expect(isMarked(drawn, boxFor(2, "No", 1))).toBe(false);
    expect(isMarked(drawn, boxFor(2, "Yes", 2))).toBe(false);
    expect(isMarked(drawn, boxFor(2, "No", 2))).toBe(true);
    expect(isMarked(drawn, boxFor(2, "Yes", 3))).toBe(false);
    expect(isMarked(drawn, boxFor(2, "No", 3))).toBe(false);
  });

  test("eligibility rows: eligibilities first, professional licenses fill the remaining row", async () => {
    const { drawn } = await fill();
    expect(hasText(drawn, "Civil Service Professional", 2)).toBe(true);
    expect(hasText(drawn, "CSC-2021-004512", 2)).toBe(true);
    expect(hasText(drawn, "08/01/2031", 2)).toBe(true);
    expect(hasText(drawn, "Licensed Professional Teacher", 2)).toBe(true);
    expect(hasText(drawn, "01/01/2027", 2)).toBe(true);

    const three = await fill({
      eligibilities: [{ name: "Elig A" }, { name: "Elig B" }],
      professionalLicenses: [{ name: "Lic C", validUntil: "2030-02-02" }],
    });
    expect(hasText(three.drawn, "Elig B", 2)).toBe(true);
    expect(hasText(three.drawn, "Lic C", 2)).toBe(false);
  });

  test("language certification and dialects", async () => {
    const { drawn } = await fill();
    ["International English", "Test of English", "Test of Chinese", "Japanese Language", "Test of Proficiency", "Others: Please Specify"].forEach((label) => {
      expect(isMarked(drawn, boxFor(2, label))).toBe(true);
    });
    expect(hasText(drawn, "DELE (Spanish)", 2)).toBe(true);
    expect(hasText(drawn, "06/30/2027", 2)).toBe(true);
    ["Tagalog", "Ilocano", "Ilonggo", "Bikol"].forEach((label) => expect(isMarked(drawn, boxFor(2, label))).toBe(true));
    expect(hasText(drawn, "Waray", 2)).toBe(true);

    const some = await fill({ languageCertifications: { tests: ["Japanese Language Proficiency Test (JLPT)"], othersLabel: null, validityDate: null }, dialects: ["Bikol"], dialectOther: null });
    expect(isMarked(some.drawn, boxFor(2, "Japanese"))).toBe(true);
    expect(isMarked(some.drawn, boxFor(2, "International"))).toBe(false);
    expect(isMarked(some.drawn, boxFor(2, "Bikol"))).toBe(true);
    expect(isMarked(some.drawn, boxFor(2, "Tagalog"))).toBe(false);
  });

  test("work experience rows print dates as mm/yyyy to mm/yyyy and ignore rows beyond the printed four", async () => {
    const rows = [1, 2, 3, 4, 5].map((n) => ({ companyName: `Company ${n}`, address: "Boac", position: `Role ${n}`, dateFrom: `20${10 + n}-03`, dateTo: n === 1 ? "" : `20${10 + n}-11-30`, status: "Permanent" }));
    const { drawn } = await fill({ workHistory: rows });
    // Most recent first: the open-ended job, then the latest end dates; Company 2 is the one cut.
    [1, 5, 4, 3].forEach((n) => expect(hasText(drawn, `Company ${n}`, 2)).toBe(true));
    expect(hasText(drawn, "Company 2", 2)).toBe(false);
    expect(hasText(drawn, "03/2011 to Present", 2)).toBe(true);
    expect(hasText(drawn, "03/2015 to 11/2015", 2)).toBe(true);
    expect(hasText(drawn, "Permanent", 2)).toBe(true);
  });

  test("a legacy oldest-first work history prints its four most recent jobs", async () => {
    const rows = [2016, 2017, 2018, 2019, 2020].map((year) => ({ companyName: `Firm ${year}`, address: "Boac", position: "Clerk", dateFrom: `${year}-01`, dateTo: `${year}-12`, status: "Permanent" }));
    const { drawn } = await fill({ workHistory: rows });
    [2020, 2019, 2018, 2017].forEach((year) => expect(hasText(drawn, `Firm ${year}`, 2)).toBe(true));
    expect(hasText(drawn, "Firm 2016", 2)).toBe(false);
    // the caller's array is not reordered
    expect(rows.map((r) => r.companyName)[0]).toBe("Firm 2016");
  });

  test("work history sorts open-ended first, undated last, and accepts mm/yyyy dates", async () => {
    const rows = [
      { companyName: "Undated Co", position: "A" },
      { companyName: "Old Co", position: "B", dateFrom: "01/2010", dateTo: "12/2010" },
      { companyName: "Open Co", position: "C", dateFrom: "2015-06-01" },
      { companyName: "New Co", position: "D", dateFrom: "2018-01", dateTo: "2019-02-28" },
    ];
    const { drawn } = await fill({ workHistory: rows });
    const ys = ["Open Co", "New Co", "Old Co", "Undated Co"].map((name) => drawn.find((i) => i.page === 2 && i.text === name).y);
    expect([...ys].sort((a, b) => b - a)).toEqual(ys);
  });

  test("a 200k-character stored value is clamped and does not stall the export", async () => {
    const huge = "W".repeat(200000);
    const started = Date.now();
    const { buffer, drawn } = await fill({ workHistory: [{ companyName: huge, address: huge, position: huge, dateFrom: "2020-01", dateTo: "2021-01", status: huge }], placeOfBirth: huge });
    expect(Date.now() - started).toBeLessThan(2000);
    expect((await PDFDocument.load(buffer)).getPageCount()).toBe(2);
    drawn.forEach((i) => expect(i.text.length).toBeLessThanOrEqual(301));
  });

  test("fields Rev 3 does not print (TIN, SSS/GSIS, Pag-IBIG, PhilHealth, religion, passport) never reach the PDF", async () => {
    const secrets = {
      tin: "123-456-789-000",
      sssGsisNo: "34-5678901-2",
      pagibigNo: "1212-3434-5656",
      philhealthNo: "09-876543210-9",
      religion: "Zoroastrian",
      passportNo: "P1234567A",
    };
    const { text } = await fill(secrets);
    Object.values(secrets).forEach((value) => expect(text).not.toContain(value));
    // sanity: the same fill still printed the profile's ordinary fields
    expect(text).toContain("Peña");
  });

  test("21st century skills: exactly the five chosen boxes are ticked", async () => {
    const { drawn } = await fill();
    const all = [
      "Innovation", "Team Work", "Multitasking", "Work Ethics", "Self Motivation",
      "Creative Problem Solving", "Problem Solving", "Critical Thinking", "Decision Making", "Stress Tolerance",
      "Planning and Organizing", "Social Perceptiveness", "English Functional Skills", "English Comprehension", "Math Functional Skill",
    ];
    expect(markedLabels(drawn, 2, all).sort()).toEqual(
      ["Innovation", "Problem Solving", "Critical Thinking", "Social Perceptiveness", "Math Functional Skill"].sort()
    );
  });

  test("technical skills acquired informally and the Others text", async () => {
    const { drawn } = await fill();
    ["Carpentry", "Masonry", "Welding", "Auto Mechanic", "Plumbing", "Driving", "Gardening", "Tailoring", "Photography", "Hairdressing", "Cooking", "Baking"].forEach((label) => {
      expect(isMarked(drawn, boxFor(2, label))).toBe(true);
    });
    expect(isMarked(drawn, boxFor(2, "Others: __________", 1))).toBe(true);
    expect(hasText(drawn, "Cake decorating", 2)).toBe(true);

    const few = await fill({ technicalSkillsInformal: ["Welding"], technicalSkillsOther: null });
    expect(markedLabels(few.drawn, 2, ["Carpentry", "Welding", "Baking"])).toEqual(["Welding"]);
    expect(isMarked(few.drawn, boxFor(2, "Others: __________", 1))).toBe(false);
  });

  test("consent date prints in Manila time; the signature line stays blank", async () => {
    const { drawn } = await fill();
    // 2026-12-07T17:00Z is 01:00 on 8 December in Manila.
    expect(drawn.some((i) => i.page === 2 && i.text === "12/08/2026" && i.y > 140 && i.y < 170)).toBe(true);
    expect(drawn.filter((i) => i.page === 2 && i.y > 140 && i.y < 170 && i.x < 300).length).toBe(0);

    const without = await fill({ nsrpConsentAt: null });
    expect(without.drawn.some((i) => i.page === 2 && i.y > 140 && i.y < 170)).toBe(false);
  });

  test("PESO block prints only when pesoAssessment has eligibleFor", async () => {
    const withBlock = await fill();
    ["SPES", "GIP", "TUPAD", "JobStart"].forEach((label) => expect(isMarked(withBlock.drawn, boxFor(2, label))).toBe(true));
    expect(isMarked(withBlock.drawn, boxFor(2, "Others,specify:"))).toBe(true);
    expect(hasText(withBlock.drawn, "Livelihood program", 2)).toBe(true);
    expect(hasText(withBlock.drawn, "Maria L. Reyes", 2)).toBe(true);
    expect(withBlock.drawn.some((i) => i.page === 2 && i.text === "12/08/2026" && i.y < 100)).toBe(true);

    const peso = (eligibleFor) => ({ pesoAssessment: { eligibleFor, othersLabel: null, assessedBy: "Maria L. Reyes", assessedAt: new Date("2026-12-08T02:00:00Z") } });
    const partial = await fill(peso(["TUPAD"]));
    expect(markedLabels(partial.drawn, 2, ["SPES", "GIP", "TUPAD", "JobStart", "Others,specify:"])).toEqual(["TUPAD"]);

    for (const overrides of [{ pesoAssessment: undefined }, { pesoAssessment: null }, peso([])]) {
      const without = await fill(overrides);
      expect(without.drawn.filter((i) => i.page === 2 && i.y < 125).length).toBe(0);
    }
  });

  test("an empty or minimal profile fills without throwing and prints no undefined/null", async () => {
    const minimal = await fill({}, {}, { profile: fixtureMinimalJobseekerProfile, user: fixtureMinimalUser });
    expect(minimal.text).not.toMatch(/undefined|null|NaN/);
    expect(hasText(minimal.drawn, "Maria Clara", 1)).toBe(true);

    for (const [profile, user] of [[{}, {}], [null, { name: "No Data" }], [undefined, { name: "No Data" }]]) {
      const buffer = await fillForm1(profile, user);
      const text = extractItems(buffer).filter((item) => !templateKeys.has(key(item))).map((i) => i.text).join(" | ");
      expect(text).not.toMatch(/undefined|null|NaN/);
    }

    const sparse = await fill({
      presentAddress: { street: null }, permanentAddress: undefined, workHistory: [{}], vocationalTrainings: [{}, null], eligibilities: [{}],
      professionalLicenses: [{}], jobPreferences: [{ occupation: null, industry: undefined }], languageCertifications: {}, pesoAssessment: {},
    });
    expect(sparse.text).not.toMatch(/undefined|null|NaN/);
  });

  test("text the standard font cannot encode is replaced instead of throwing, accents are kept", async () => {
    const { drawn } = await fill({ placeOfBirth: "Peña 😀 漢字" });
    const printed = drawn.find((i) => i.page === 1 && i.text.startsWith("Peña"));
    expect(printed).toBeTruthy();
    expect(printed.text).not.toMatch(/😀|漢/);
    expect(printed.text).toMatch(/\?/);

    const lineBreaks = await fill({ placeOfBirth: "Line1\nLine2\tTabbed" });
    expect(hasText(lineBreaks.drawn, "Line1 Line2 Tabbed", 1)).toBe(true);
  });

  test("sanitizer HTML entities are decoded before printing", async () => {
    const { drawn } = await fill({ placeOfBirth: "Tom &amp; Jerry &lt;3 &#39;x&#39; &quot;y&quot;" });
    expect(hasText(drawn, `Tom & Jerry <3 'x' "y"`, 1)).toBe(true);
    expect(drawn.some((i) => i.text.includes("&amp;") || i.text.includes("&#39;"))).toBe(false);
  });

  test("long text shrinks or truncates inside its cell", async () => {
    const long = "A".repeat(200);
    const { drawn } = await fill({ placeOfBirth: long, workHistory: [{ companyName: long, address: long, position: long, dateFrom: "2020-01", dateTo: "2021-01", status: long }] });
    const place = drawn.find((i) => i.page === 1 && i.text.startsWith("AAAA"));
    expect(place.x + place.width).toBeLessThanOrEqual(292);
    drawn.filter((i) => i.page === 2 && i.text.startsWith("AAAA")).forEach((i) => {
      expect(i.x + i.width).toBeLessThanOrEqual(577);
    });
  });
});

describe("decodeEntities", () => {
  test("decodes named and numeric entities once", () => {
    expect(decodeEntities("A &amp; B")).toBe("A & B");
    expect(decodeEntities("&lt;b&gt;")).toBe("<b>");
    expect(decodeEntities("It&#39;s &quot;ok&quot;")).toBe(`It's "ok"`);
    expect(decodeEntities("It&#x27;s &#x2F; &#47;")).toBe("It's / /");
    expect(decodeEntities("&apos;")).toBe("'");
  });

  test("does not decode twice", () => {
    expect(decodeEntities("&amp;lt;")).toBe("&lt;");
    expect(decodeEntities("&amp;amp;")).toBe("&amp;");
  });

  test("leaves unknown or malformed entities and plain text alone", () => {
    expect(decodeEntities("&unknown; & &amp")).toBe("&unknown; & &amp");
    expect(decodeEntities("&#99999999999;")).toBe("&#99999999999;");
    expect(decodeEntities("Peña")).toBe("Peña");
  });

  test("null and undefined become an empty string, numbers become text", () => {
    expect(decodeEntities(null)).toBe("");
    expect(decodeEntities(undefined)).toBe("");
    expect(decodeEntities(42)).toBe("42");
  });
});

describe("saved Form 1 template handling", () => {
  const sizesOf = async (buffer) => (await PDFDocument.load(buffer)).getPages().map((p) => p.getSize());
  const stubSaved = (bytes) => NsrpTemplate.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue({ data: Buffer.from(bytes) }) });
  let warn;
  beforeEach(() => { warn = jest.spyOn(console, "warn").mockImplementation(() => {}); });
  afterEach(() => warn.mockRestore());

  test("a saved Letter-size template is used", async () => {
    const custom = await PDFDocument.load(fs.readFileSync(TEMPLATE_PATH));
    custom.setTitle("saved-letter-marker");
    stubSaved(await custom.save());
    const buffer = await fillForm1(fixtureJobseekerProfile, fixtureUser);
    const out = await PDFDocument.load(buffer);
    expect(out.getTitle()).toBe("saved-letter-marker");
    expect(await sizesOf(buffer)).toEqual([{ width: 612, height: 792 }, { width: 612, height: 792 }]);
    expect(warn).not.toHaveBeenCalled();
  });

  test("a saved A4 template is ignored: the bundled Letter template prints and one warning is logged", async () => {
    const a4 = await PDFDocument.create();
    a4.setTitle("saved-a4-marker");
    a4.addPage([595.28, 841.89]);
    a4.addPage([595.28, 841.89]);
    stubSaved(await a4.save());
    const buffer = await fillForm1(fixtureJobseekerProfile, fixtureUser);
    expect((await PDFDocument.load(buffer)).getTitle()).not.toBe("saved-a4-marker");
    expect(await sizesOf(buffer)).toEqual([{ width: 612, height: 792 }, { width: 612, height: 792 }]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("Rev 3");
  });

  test("a saved template with the wrong page count is ignored too", async () => {
    const one = await PDFDocument.create();
    one.addPage([612, 792]);
    stubSaved(await one.save());
    const buffer = await fillForm1(fixtureJobseekerProfile, fixtureUser);
    expect((await PDFDocument.load(buffer)).getPageCount()).toBe(2);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test("a database read error still fails the export", async () => {
    NsrpTemplate.findOne.mockReturnValue({ select: jest.fn().mockRejectedValue(new Error("db down")) });
    await expect(fillForm1(fixtureJobseekerProfile, fixtureUser)).rejects.toThrow("db down");
  });
});

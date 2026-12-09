/**
 * Coordinate map for overlaying profile data onto the official NSRP Form 1
 * (jobseeker, Rev 3) and Form 2 (employer) PDF templates in
 * server/assets/templates.
 *
 * Neither template is a fillable AcroForm — both are plain vector/text layout
 * PDFs — so every field is positioned with pdf-lib's `page.drawText(text, {x, y})`
 * rather than a form-field API. pdf-lib's coordinate origin is the BOTTOM-LEFT
 * corner of the page, in PDF points (1/72 inch), matching `page.getSize()`.
 *
 * Form 1 is the Rev 3 form (docs/NSRP Form 1 Rev 3-1.pdf), Letter size
 * 612 x 792 pt, 2 pages. Its coordinates are derived from the template itself:
 *   - label and "☐" square positions come from the text layer (every label's
 *     baseline x/y, via server/scripts/extractPdfText.mjs);
 *   - cell borders (the table rows and column dividers that bound the
 *     `maxWidth` of each value) come from the page's stroked lines.
 * A value is written on the same baseline as its label, starting just after the
 * label (or the underscore line that follows it). A checkbox "X" is placed
 * inside the printed square: the square's x/y below is the "☐" glyph origin,
 * and `checkBox()` shifts it by CHECK_DX/CHECK_DY so the X sits centred in it.
 *
 * Repeating sections (job preference, training, eligibility, work experience)
 * list the baseline of each printed row. Rev 3 prints 3 job preference rows,
 * 3 training rows, 2 eligibility rows and 4 work experience rows.
 *
 * Rev 3 has no TIN/SSS/GSIS/Pag-IBIG/PhilHealth, religion, passport or language
 * read/write grid, so those are no longer mapped (the profile still stores them).
 *
 * Recalibration workflow if the template ever changes:
 *   1. node server/scripts/extractPdfText.mjs <file.pdf> <pageNum>
 *      — dumps every label's exact x/y/width.
 *   2. node server/scripts/testNsrpExport.js — fills Form 1 with the full
 *      showcase sample and writes server/assets/test-output-nsrp1.pdf.
 *   3. node server/scripts/renderPdfToPng.mjs <file.pdf> <outDir> — renders
 *      to PNG (no poppler/pdftoppm needed) for visual inspection.
 *   Delete server/assets/test-output-nsrp1.pdf afterwards; it is not tracked.
 *
 * Page sizes: Form 1 612 x 792pt (Letter), Form 2 595.44 x 841.92pt (≈ A4).
 */

const FONT_SIZE = 9;
const SMALL_FONT_SIZE = 8;
const CELL_FONT_SIZE = 7.5;

// The "X" is drawn at the square's glyph origin plus this offset, in 7pt bold type.
const CHECK_FONT_SIZE = 7;
const CHECK_DX = 2;
const CHECK_DY = 0.6;

/** Check-mark position for a printed square whose "☐" glyph origin is (x, y). */
const checkBox = (x, y) => ({ x: x + CHECK_DX, y: y + CHECK_DY, size: CHECK_FONT_SIZE });

/** A single-line value: starts at x on baseline y, shrinks/truncates inside maxWidth. */
const field = (x, y, maxWidth, size = SMALL_FONT_SIZE) => ({ x, y, size, maxWidth });

/**
 * Builds `count` row coordinate objects, each sharing the same `columns`
 * map, one per baseline in `baselines`.
 */
const buildRows = (baselines, columns, columnWidths, size = CELL_FONT_SIZE) =>
  baselines.map((y) => ({ y, columns, size, columnWidths }));

/** Same idea as buildRows, for single-value-per-row lists. */
const buildSimpleRows = (baselines, x, maxWidth, size = SMALL_FONT_SIZE) =>
  baselines.map((y) => ({ x, y, size, maxWidth }));

// Checkbox grids: label baseline per row and "☐" x per column.
const SKILL_ROWS = [352.8, 341.1, 329.3, 317.6, 305.8];
const TECH_ROWS = [280.8, 269.1, 257.3, 245.6];

module.exports = {
  form1: {
    page1: {
      // ---- I. Personal information. Names go on the blank row above the label row. ----
      surname: field(41, 654, 172, FONT_SIZE),
      firstName: field(223, 654, 142, FONT_SIZE),
      middleName: field(371, 654, 82, FONT_SIZE),
      suffix: field(459, 654, 112, FONT_SIZE),

      dateOfBirth: field(182, 628.8, 106, FONT_SIZE),
      age: field(338, 628.8, 232, FONT_SIZE),

      sexMaleBox: checkBox(139.7, 615.7),
      sexFemaleBox: checkBox(189.7, 615.7),
      placeOfBirth: field(104, 603.2, 184, FONT_SIZE),

      civilSingleBox: checkBox(133.6, 589.2),
      civilMarriedBox: checkBox(214.6, 589.2),
      civilWidowedBox: checkBox(133.6, 578.2),
      civilSeparatedBox: checkBox(214.6, 578.2),
      civilOthersBox: checkBox(133.6, 567.2),
      civilOthersText: field(203, 568.4, 86),

      citizenship: field(90, 553.2, 198, FONT_SIZE),
      height: field(72, 540.7, 88, FONT_SIZE),
      weight: field(222, 540.7, 66, FONT_SIZE),
      landline: field(118, 528.2, 170, FONT_SIZE),
      mobilePrimary: field(110, 503.2, 178, FONT_SIZE),
      mobileSecondary: field(120, 490.7, 168, FONT_SIZE),
      email: field(104, 478.2, 184, SMALL_FONT_SIZE),

      // Present address (right column): value cells start at x=414.
      presentStreet: field(418, 603.2, 154),
      presentBarangay: field(418, 590.7, 154),
      presentMunicipality: field(418, 578.2, 154),
      presentProvince: field(418, 565.7, 154),
      permanentSameBox: checkBox(417.1, 553.2),
      permanentStreet: field(418, 540.7, 154),
      permanentBarangay: field(418, 528.2, 154),
      permanentMunicipality: field(418, 515.7, 154),
      permanentProvince: field(418, 478.2, 154),

      disabilityVisualBox: checkBox(140.4, 465.7),
      disabilitySpeechBox: checkBox(215.3, 465.7),
      disabilityOthersBox: checkBox(293.6, 465.7),
      disabilityHearingBox: checkBox(140.4, 453.7),
      disabilityPhysicalBox: checkBox(215.3, 453.7),
      disabilityOthersText: field(297, 455.4, 270),

      // ---- Employment status ----
      employedBox: checkBox(128.2, 441.2),
      unemployedBox: checkBox(225.1, 441.2),
      wageEmployedBox: checkBox(137, 430.2),
      selfEmployedBox: checkBox(137, 419.2),
      newEntrantBox: checkBox(234.9, 430.2),
      finishedContractBox: checkBox(234.9, 419.2),
      resignedBox: checkBox(234.9, 408.2),
      retiredBox: checkBox(383.4, 430.2),
      terminatedLocalBox: checkBox(383.4, 419.2),
      terminatedAbroadBox: checkBox(383.4, 408.2),
      laidoffCountry: field(458, 398.2, 114),

      // ---- Actively looking / willing / 4Ps / OFW ----
      activelyLookingYesBox: checkBox(165.4, 384.7),
      activelyLookingNoBox: checkBox(189.9, 384.7),
      lookingDuration: field(405, 385.2, 165),
      willingYesBox: checkBox(194.4, 372.2),
      willingNoBox: checkBox(218.9, 372.2),
      availableWhen: field(295, 372.7, 275),
      fourPsYesBox: checkBox(137.5, 359.7),
      fourPsNoBox: checkBox(162, 359.7),
      fourPsHouseholdId: field(281, 360.2, 289),
      ofwBox: checkBox(105, 347.2),
      returningBox: checkBox(411.8, 347.2),

      // ---- II. Job preference: three rows, occupation (x=145) and industry (x=331) ----
      occupationRows: buildSimpleRows([298.7, 284.4, 261.9], 145, 178),
      industryRows: buildSimpleRows([298.7, 284.4, 261.9], 331, 241),
      localWorkBox: checkBox(133.6, 242.4),
      overseasWorkBox: checkBox(329.4, 242.4),
      localLocationRows: buildSimpleRows([229.2, 211.7, 194.7], 145, 178),
      overseasLocationRows: buildSimpleRows([229.2, 211.7, 194.7], 331, 241),
      expectedSalary: field(137, 178.2, 190),

      // ---- II. Educational background ----
      inSchoolYesBox: checkBox(140.4, 133.7),
      inSchoolNoBox: checkBox(193.7, 133.7),
      levelBoxes: {
        noFormal: checkBox(140.4, 121.2),
        elementaryLevel: checkBox(140.4, 110.2),
        elementaryGraduate: checkBox(140.4, 99.2),
        highSchoolLevel: checkBox(285.5, 121.2),
        highSchoolGraduate: checkBox(285.5, 110.2),
        collegeLevel: checkBox(285.5, 99.2),
        collegeGraduate: checkBox(433.3, 121.2),
        technicalVocational: checkBox(403, 110.2),
        postGraduate: checkBox(433.3, 99.2),
      },
      yearGraduated: field(250, 86.7, 318, SMALL_FONT_SIZE),
      school: field(250, 74.2, 318, SMALL_FONT_SIZE),
      course: field(250, 61.7, 318, SMALL_FONT_SIZE),
      awardsHonors: field(250, 49.2, 318, SMALL_FONT_SIZE),
    },
    page2: {
      // ---- IV. Technical/vocational and other training ----
      inTrainingYesBox: checkBox(118.6, 744.7),
      inTrainingNoBox: checkBox(187.6, 744.7),
      // Table columns: training 36-157.5, duration 157.5-272.3, institution
      // 272.3-360, certificates 360-474.8, completed 474.8-576.
      trainingRows: buildRows(
        [699.8, 679.3, 658.8],
        { course: 40, duration: 161, institution: 276, certificate: 364 },
        { course: 113, duration: 108, institution: 80, certificate: 107 },
      ),
      trainingCompletedBoxes: [
        { yes: checkBox(480.6, 699.2), no: checkBox(505.1, 699.2) },
        { yes: checkBox(480.6, 678.7), no: checkBox(505.1, 678.7) },
        { yes: checkBox(480.6, 658.2), no: checkBox(505.1, 658.2) },
      ],

      // ---- V. Eligibility: career service/board/bar 36-184.5, license number 184.5-360, expiry 360-576 ----
      eligibilityRows: buildRows(
        [613.4, 593.2],
        { name: 40, licenseNumber: 189, expiryDate: 364 },
        { name: 141, licenseNumber: 166, expiryDate: 208 },
        SMALL_FONT_SIZE,
      ),

      // ---- Language proficiency certification ----
      languageTestBoxes: {
        ielts: checkBox(39.1, 564.3),
        toefl: checkBox(39.1, 552.3),
        tocfl: checkBox(39.1, 540.3),
        jlpt: checkBox(322, 564.3),
        topic: checkBox(322, 552.3),
        others: checkBox(322, 540.3),
      },
      languageOthersLabel: field(417, 541, 155),
      languageValidityDate: field(92, 529, 130),
      dialectsHeadingBox: checkBox(39.1, 516.3),
      dialectBoxes: {
        tagalog: checkBox(109.3, 516.3),
        ilocano: checkBox(187, 516.3),
        ilonggo: checkBox(260.5, 516.3),
        bikol: checkBox(323.3, 516.3),
        others: checkBox(385.4, 516.3),
      },
      dialectOther: field(424, 517, 148),

      // ---- VI. Work experience: office 36-177.8, address 177.8-292.5, position
      // 292.5-380.3, inclusive dates 380.3-468, status 468-576 (4 printed rows) ----
      workRows: buildRows(
        [453.5, 433.7, 414, 394.2],
        { companyName: 40, address: 181, position: 296, dates: 384, status: 472 },
        { companyName: 134, address: 107, position: 80, dates: 80, status: 100 },
      ),

      // ---- VII. 21st century skills (three columns of five) ----
      skillBoxes: {
        "Innovation": checkBox(39.1, SKILL_ROWS[0]),
        "Team Work": checkBox(39.1, SKILL_ROWS[1]),
        "Multitasking": checkBox(39.1, SKILL_ROWS[2]),
        "Work Ethics": checkBox(39.1, SKILL_ROWS[3]),
        "Self Motivation": checkBox(39.1, SKILL_ROWS[4]),
        "Creative Problem Solving": checkBox(172.3, SKILL_ROWS[0]),
        "Problem Solving": checkBox(172.3, SKILL_ROWS[1]),
        "Critical Thinking": checkBox(172.3, SKILL_ROWS[2]),
        "Decision Making": checkBox(172.3, SKILL_ROWS[3]),
        "Stress Tolerance": checkBox(172.3, SKILL_ROWS[4]),
        "Planning and Organizing": checkBox(348.6, SKILL_ROWS[0]),
        "Social Perceptiveness": checkBox(348.6, SKILL_ROWS[1]),
        "English Functional Skills": checkBox(348.6, SKILL_ROWS[2]),
        "English Comprehension": checkBox(348.6, SKILL_ROWS[3]),
        "Math Functional Skill": checkBox(348.6, SKILL_ROWS[4]),
      },

      // ---- IX. Technical skills acquired without formal training ----
      technicalBoxes: {
        "Carpentry": checkBox(39.1, TECH_ROWS[0]),
        "Masonry": checkBox(39.1, TECH_ROWS[1]),
        "Welding": checkBox(39.1, TECH_ROWS[2]),
        "Auto Mechanic": checkBox(39.1, TECH_ROWS[3]),
        "Plumbing": checkBox(172.3, TECH_ROWS[0]),
        "Driving": checkBox(172.3, TECH_ROWS[1]),
        "Gardening": checkBox(172.3, TECH_ROWS[2]),
        "Tailoring": checkBox(172.3, TECH_ROWS[3]),
        "Photography": checkBox(348.6, TECH_ROWS[0]),
        "Hairdressing": checkBox(348.6, TECH_ROWS[1]),
        "Cooking": checkBox(348.6, TECH_ROWS[2]),
        "Baking": checkBox(348.6, TECH_ROWS[3]),
        "Others": checkBox(436.7, TECH_ROWS[0]),
      },
      technicalOthersText: field(477, 281.5, 95),

      // ---- Certification / authorization: the applicant's date line (signature stays blank) ----
      consentDate: field(338, 156, 108, SMALL_FONT_SIZE),

      // ---- For use of PESO only ----
      pesoBoxes: {
        SPES: checkBox(39.1, 106.1),
        GIP: checkBox(39.1, 95.1),
        TUPAD: checkBox(39.1, 84.1),
        JobStart: checkBox(39.1, 73.1),
        Others: checkBox(39.1, 62.1),
      },
      pesoOthersLabel: field(108, 63.2, 150),
      pesoAssessedBy: field(284, 86, 184),
      pesoAssessedAt: field(487, 86, 62),
    },
  },

  form2: {
    page1: {
      establishmentName: { x: 140, y: 622.3, size: FONT_SIZE },
      acronym: { x: 150, y: 601.1, size: FONT_SIZE },
      tin: { x: 165, y: 579.5, size: FONT_SIZE },

      // Employer type / classification checkboxes
      governmentBox: { x: 127.5, y: 559.5, size: FONT_SIZE },
      privateBox: { x: 342.5, y: 559.5, size: FONT_SIZE },
      localAgencyBox: { x: 127.5, y: 546.1, size: FONT_SIZE },
      overseasAgencyBox: { x: 341, y: 546.1, size: FONT_SIZE },
      subcontractorBox: { x: 127.8, y: 532.6, size: FONT_SIZE },

      // Total work force checkboxes
      microBox: { x: 132, y: 511.7, size: FONT_SIZE },
      smallBox: { x: 218.5, y: 511.7, size: FONT_SIZE },
      mediumBox: { x: 314, y: 511.7, size: FONT_SIZE },
      largeBox: { x: 429.2, y: 511.7, size: FONT_SIZE },

      industry: { x: 236, y: 488.5, size: SMALL_FONT_SIZE, maxWidth: 355, singleLine: true },
      businessStreet: { x: 82, y: 466, size: SMALL_FONT_SIZE, maxWidth: 460, singleLine: true },
      businessBarangay: { x: 88, y: 448.9, size: SMALL_FONT_SIZE, maxWidth: 460, singleLine: true },
      businessMunicipality: { x: 125, y: 427.3, size: SMALL_FONT_SIZE, maxWidth: 425, singleLine: true },
      businessProvince: { x: 85, y: 405.7, size: SMALL_FONT_SIZE, maxWidth: 465, singleLine: true },

      contactPersonName: { x: 168, y: 352.9, size: FONT_SIZE },
      contactPersonPosition: { x: 82, y: 331.3, size: FONT_SIZE },
      telephone: { x: 109, y: 309.7, size: FONT_SIZE },
      mobile: { x: 93, y: 288.1, size: FONT_SIZE },
      fax: { x: 76, y: 265.5, size: FONT_SIZE },
      email: { x: 109, y: 243.9, size: SMALL_FONT_SIZE },
    },
    // Page 2 of Form II ("III. VACANCY DETAILS" / "IV. QUALIFICATION
    // REQUIREMENTS" / "V. POSTING DETAILS") is a per-job-vacancy posting
    // form — Position Title, Salary, Qualification Requirements, etc. None
    // of it maps to EmployerProfile/User; it would need a JobVacancy record
    // instead. Deliberately left unmapped until that's scoped.
    page2: {},
  },
};

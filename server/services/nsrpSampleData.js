// Sample data for the NSRP exports. `fixtureJobseekerProfile` is a full showcase
// of NSRP Form 1 Rev 3: every printed section is filled (several answers are
// mutually exclusive on the form, so each exclusive group shows one choice).
// `fixtureMinimalJobseekerProfile` is the near-empty counterpart used to check
// that an old profile prints blanks, not "undefined".

const fixtureUser = {
  firstName: "Juan Carlos",
  middleName: "Santos",
  surname: "Dela Peña",
  suffix: "Jr.",
  name: "Juan Carlos Santos Dela Peña Jr.",
  email: "juan.delapena@example.com",
  phone: "0917-000-0000",
  gender: "Male",
  dateOfBirth: new Date("1995-05-15"),
  educationalAttainment: "Post Graduate",
  companyName: "Sample Trading Corp.",
  industry: "Retail",
  website: "https://sample-trading.example",
  companyDescription: "A sample company description used only for coordinate calibration.",
};

const fixtureJobseekerProfile = {
  civilStatus: "Other",
  civilStatusOther: "Live-in partner",
  placeOfBirth: "Boac, Marinduque",
  citizenship: "Filipino",
  height: 170,
  heightUnit: "cm",
  weight: 65,
  weightUnit: "kg",
  landline: "(042) 332-1234",
  mobileSecondary: "0918-111-1111",
  presentAddress: { street: "123 Rizal Street", barangay: "Poblacion", municipality: "Boac", province: "Marinduque", region: "MIMAROPA" },
  permanentAddress: { street: "456 Mabini Street", barangay: "San Miguel", municipality: "Santa Cruz", province: "Marinduque", region: "MIMAROPA" },
  disability: ["Visual", "Hearing", "Others"],
  disabilityOther: "Color blindness",
  employmentStatus: "unemployed",
  unemploymentReason: "laidoff_abroad",
  laidoffCountry: "Saudi Arabia",
  activelyLookingForWork: true,
  lookingDuration: "3 months",
  willingToWorkImmediately: false,
  availableWhen: "Next month",
  is4psBeneficiary: true,
  _4psHouseholdId: "4Ps-0000-1234",
  isOfw: true,
  isRepatriated: true,
  jobPreferences: [
    { occupation: "Encoder", industry: "IT-BPM" },
    { occupation: "Office Clerk", industry: "Government" },
    { occupation: "Cashier", industry: "Retail" },
  ],
  preferredWorkLocationLocal: ["Boac", "Mogpog", "Santa Cruz"],
  preferredWorkLocationOverseas: ["Singapore", "Japan", "Canada"],
  expectedSalaryMin: 15000,
  expectedSalaryMax: 20000,
  currentlyInSchool: false,
  schoolAttended: "Marinduque State University",
  course: "Master of Information Technology",
  yearGraduated: "2020-03",
  awardsHonors: "Cum Laude",
  currentlyInTraining: true,
  vocationalTrainings: [
    { course: "Computer Systems Servicing NC II", institution: "TESDA", durationFrom: "2019-01-14", durationTo: "2019-03-29", certificate: "NC II", completed: true },
    { course: "Welding NC I", institution: "TESDA", durationFrom: "2018-06-04", durationTo: "2018-08-31", certificate: "NC I", completed: false },
    { course: "Basic Bookkeeping", institution: "Other", institutionOther: "Boac PESO", durationFrom: "2021-02-01", durationTo: "2021-02-26", certificate: "Certificate of Completion", completed: null },
  ],
  eligibilities: [{ name: "Civil Service Professional", rating: "82.5", examDate: "2021-08-01", licenseNumber: "CSC-2021-004512", expiryDate: "2031-08-01" }],
  professionalLicenses: [{ name: "Licensed Professional Teacher", validUntil: "2027-01-01" }],
  languageCertifications: {
    tests: [
      "International English Language Testing System (IELTS)",
      "Test of English as a Foreign Language (TOEFL)",
      "Test of Chinese as Foreign Language (TOCFL)",
      "Japanese Language Proficiency Test (JLPT)",
      "Test of Proficiency in Korean (TOPIC)",
      "Others",
    ],
    othersLabel: "DELE (Spanish)",
    validityDate: "2027-06-30",
  },
  dialects: ["Tagalog", "Ilocano", "Ilonggo", "Bikol", "Others"],
  dialectOther: "Waray",
  workHistory: [
    { companyName: "Sample Corp.", address: "Boac, Marinduque", position: "Encoder", dateFrom: "2021-01", dateTo: "2022-01", status: "Permanent" },
    { companyName: "Other Trading Inc.", address: "Santa Cruz, Marinduque", position: "Office Clerk", dateFrom: "2019-06", dateTo: "2020-12", status: "Contractual" },
    { companyName: "Island Cooperative", address: "Mogpog, Marinduque", position: "Cashier", dateFrom: "2018-02", dateTo: "2019-05", status: "Part-time" },
    { companyName: "Gasan Hardware", address: "Gasan, Marinduque", position: "Sales Assistant", dateFrom: "2017-01", dateTo: "2018-01", status: "Probationary" },
  ],
  twentyFirstCenturySkills: ["Innovation", "Problem Solving", "Critical Thinking", "Social Perceptiveness", "Math Functional Skill"],
  technicalSkillsInformal: [
    "Carpentry", "Masonry", "Welding", "Auto Mechanic", "Plumbing", "Driving", "Gardening",
    "Tailoring", "Photography", "Hairdressing", "Cooking", "Baking", "Others",
  ],
  technicalSkillsOther: "Cake decorating",
  nsrpConsentAt: new Date("2026-12-07T17:00:00Z"),
  nsrpConsentVersion: "NSRP Form 1 Rev 3",
  pesoAssessment: {
    eligibleFor: ["SPES", "GIP", "TUPAD", "JobStart", "Others"],
    othersLabel: "Livelihood program",
    assessedBy: "Maria L. Reyes",
    assessedAt: new Date("2026-12-08T02:00:00Z"),
  },
};

const fixtureMinimalUser = { name: "Maria Clara" };
const fixtureMinimalJobseekerProfile = {};

const fixtureEmployerProfile = {
  tradeName: "Sample Trading",
  acronym: "STC",
  tin: "000-000-000",
  officeType: "main",
  employerClassification: { type: "private", subtype: "Local Recruitment Agency" },
  totalWorkforceSize: "small",
  businessAddress: { street: "789 Business Ave.", barangay: "Poblacion", municipality: "Boac", province: "Marinduque" },
  ownerName: "Maria Santos",
  contactPersonName: "Pedro Reyes",
  contactPersonPosition: "HR Manager",
  fax: "(042) 111-1111",
};

module.exports = {
  fixtureUser,
  fixtureJobseekerProfile,
  fixtureMinimalUser,
  fixtureMinimalJobseekerProfile,
  fixtureEmployerProfile,
};

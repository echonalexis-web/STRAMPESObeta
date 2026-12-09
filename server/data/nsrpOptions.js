// Pick lists printed on NSRP Form 1 Rev 3 (docs/NSRP Form 1 Rev 3-1.pdf), in the
// form's own wording. The client mirrors these character for character
// (client constants, guarded by a drift test), and the profile save
// path (utils/nsrpRev3Guard.js) accepts only these values.
// Where the form prints a grid, the order below reads the grid column by column.

const OTHERS = "Others";

// VII. 21st Century Skills: the form asks for exactly five (self-assessment).
const TWENTY_FIRST_CENTURY_SKILLS_REQUIRED = 5;
const TWENTY_FIRST_CENTURY_SKILLS = [
  "Innovation",
  "Team Work",
  "Multitasking",
  "Work Ethics",
  "Self Motivation",
  "Creative Problem Solving",
  "Problem Solving",
  "Critical Thinking",
  "Decision Making",
  "Stress Tolerance",
  "Planning and Organizing",
  "Social Perceptiveness",
  "English Functional Skills",
  "English Comprehension",
  "Math Functional Skill",
];

// IX. Technical skills acquired without formal training ("Others" has a text box).
const TECHNICAL_SKILLS_INFORMAL = [
  "Carpentry",
  "Masonry",
  "Welding",
  "Auto Mechanic",
  "Plumbing",
  "Driving",
  "Gardening",
  "Tailoring",
  "Photography",
  "Hairdressing",
  "Cooking",
  "Baking",
  OTHERS,
];

// V. Language proficiency certification ("Others: Please Specify").
const LANGUAGE_TESTS = [
  "International English Language Testing System (IELTS)",
  "Test of English as a Foreign Language (TOEFL)",
  "Test of Chinese as Foreign Language (TOCFL)",
  "Japanese Language Proficiency Test (JLPT)",
  "Test of Proficiency in Korean (TOPIC)",
  OTHERS,
];

// V. Dialects spoken.
const DIALECTS = ["Tagalog", "Ilocano", "Ilonggo", "Bikol", OTHERS];

// For use of PESO only: eligible for public employment services.
const PESO_PROGRAMS = ["SPES", "GIP", "TUPAD", "JobStart", OTHERS];

// III. Highest educational level, in the form's order. The form prints
// "Technical-vocational graduate"; the stored value stays "Vocational / TESDA"
// (the existing User.educationalAttainment value), so old profiles keep matching.
const EDUCATION_LEVELS_REV3 = [
  "No formal education",
  "Elementary Level",
  "Elementary Graduate",
  "High School Level",
  "High School Graduate",
  "College Level",
  "Vocational / TESDA",
  "College Graduate",
  "Post Graduate",
];

// VI. Work experience: status of appointment.
const APPOINTMENT_STATUSES = ["Permanent", "Contractual", "Part-time", "Probationary"];

// Stored next to nsrpConsentAt so a later change of the certification wording can be told apart.
const NSRP_FORM_VERSION = "NSRP Form 1 Rev 3";

module.exports = {
  OTHERS,
  TWENTY_FIRST_CENTURY_SKILLS_REQUIRED,
  TWENTY_FIRST_CENTURY_SKILLS,
  TECHNICAL_SKILLS_INFORMAL,
  LANGUAGE_TESTS,
  DIALECTS,
  PESO_PROGRAMS,
  EDUCATION_LEVELS_REV3,
  APPOINTMENT_STATUSES,
  NSRP_FORM_VERSION,
};

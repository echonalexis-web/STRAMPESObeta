// Pick lists printed on NSRP Form 1 Rev 3, in the form's own wording and order.
// This is a mirror of server/data/nsrpOptions.js, character for character: the
// profile save path accepts only these values. A drift test
// (nsrpOptions.test.js) reads the server file and fails if the two differ.
// Option lists follow Rev 3 order on purpose; do not alphabetize them.

export const OTHERS = "Others";

// VII. 21st Century Skills: the form asks for exactly five (self-assessment).
export const TWENTY_FIRST_CENTURY_SKILLS_REQUIRED = 5;
export const TWENTY_FIRST_CENTURY_SKILLS = [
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
export const TECHNICAL_SKILLS_INFORMAL = [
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
export const LANGUAGE_TESTS = [
  "International English Language Testing System (IELTS)",
  "Test of English as a Foreign Language (TOEFL)",
  "Test of Chinese as Foreign Language (TOCFL)",
  "Japanese Language Proficiency Test (JLPT)",
  "Test of Proficiency in Korean (TOPIC)",
  OTHERS,
];

// V. Dialects spoken.
export const DIALECTS = ["Tagalog", "Ilocano", "Ilonggo", "Bikol", OTHERS];

// For use of PESO only: eligible for public employment services.
export const PESO_PROGRAMS = ["SPES", "GIP", "TUPAD", "JobStart", OTHERS];

// III. Highest educational level, in the form's order. The stored value for
// "Technical-vocational graduate" stays "Vocational / TESDA".
export const EDUCATION_LEVELS_REV3 = [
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
export const APPOINTMENT_STATUSES = ["Permanent", "Contractual", "Part-time", "Probationary"];

// Stored next to nsrpConsentAt so a later change of the certification wording can be told apart.
export const NSRP_FORM_VERSION = "NSRP Form 1 Rev 3";

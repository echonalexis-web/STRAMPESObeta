// client/src/constants/cseExamDates.js
// Source: CSC CSE-PPT schedules. Append new dates after each exam; only include dates that have already passed.
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// "2026-08-09" -> "August 9, 2026" (no Date object, so the day never shifts with the time zone).
const labelFor = (iso) => {
  const [year, month, day] = iso.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
};

// Newest first.
export const CSE_EXAM_DATES = [
  "2026-08-09", "2026-03-08",
  "2025-08-10", "2025-03-02",
  "2024-08-11", "2024-03-03",
  "2023-08-20", "2023-03-26",
  "2022-08-07", "2022-06-19", "2022-03-13",
].map((value) => ({ value, label: labelFor(value) }));

// "Year graduated / last attended" is stored as "yyyy-mm" (older profiles: a plain year such as "2019", or text).
// formatGraduated gives the text to print: "Mar 2020" for yyyy-mm or yyyy-mm-dd, anything else unchanged, empty -> "".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const formatGraduated = (value) => {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(text);
  if (!match) return text;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? `${MONTHS[month - 1]} ${match[1]}` : text;
};

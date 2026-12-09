// client/src/utils/vacancyStatus.js
// One plain-language label for a vacancy (revision item 7): Open, Filled, Closed or Draft.
// "Filled" means every slot has been taken by a hire; "Closed" covers a closed or
// archived posting and one past its application deadline.

export function vacancyStatusLabel(job, now = new Date()) {
  if (!job) return "Open";
  if (job.status === "draft") return "Draft";
  if (job.status === "closed" || job.archived || job.isActive === false) {
    return Number(job.remainingSlots) === 0 && Number(job.slots) > 0 ? "Filled" : "Closed";
  }
  if (job.applicationDeadline) {
    const deadline = new Date(job.applicationDeadline);
    if (!Number.isNaN(deadline.getTime()) && deadline < now) return "Closed";
  }
  if (job.remainingSlots !== undefined && Number(job.remainingSlots) === 0 && Number(job.slots) > 0) return "Filled";
  return "Open";
}

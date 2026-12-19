import { getClinicDateString } from "./validation.js";

export function buildReceptionQueueDateQuery(date = new Date()) {
  const today = getClinicDateString(date);
  const dayStart = new Date(`${today}T00:00:00+05:30`);
  const nextDay = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const displayDate = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dayStart);
  return {
    $or: [
      { preferredDate: today, status: { $in: ["Pending", "Pending Doctor Slot"] } },
      { assignedSlotAt: { $gte: dayStart, $lt: nextDay } },
      { assignedDateTime: { $regex: `^(?:${today}|${displayDate})`, $options: "i" } },
      { preferredDate: today, assignedSlotAt: null, assignedDateTime: { $in: ["", null] } },
    ],
  };
}

export function safeQueueErrorDetails(error) {
  const rawMessage = error instanceof Error ? error.message : "Unknown error";
  const message = rawMessage
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, "[REDACTED_MONGODB_URI]")
    .replace(/\b(MONGODB_URI|JWT_SECRET|PORTAL_JWT_SECRET)\b\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/\b(password|secret|token)\b\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .slice(0, 500);
  const status = Number(error?.status ?? error?.statusCode);
  const rawCode = error?.code ?? error?.name ?? "UnknownError";
  const code = typeof rawCode === "number" || /^[A-Za-z0-9_.-]{1,80}$/.test(String(rawCode))
    ? rawCode
    : "UnknownError";
  return {
    status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : 500,
    code,
    message,
  };
}

function getApproximateTime(appointment) {
  if (appointment.assignedSlotAt) {
    const date = new Date(appointment.assignedSlotAt);
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(date);
    }
  }

  const legacyTime = String(appointment.assignedDateTime ?? "")
    .match(/\b\d{1,2}:\d{2}\s*(?:AM|PM)\b/i)?.[0];
  return legacyTime?.replace(/\s+/g, " ").toUpperCase()
    || appointment.preferredSlot
    || "Time not assigned";
}

export function toReceptionQueueItem(rawAppointment) {
  const appointment = rawAppointment.status === "No-Show / Follow-up Needed"
    ? { ...rawAppointment, status: "Did Not Visit" }
    : rawAppointment;
  const visitStatus = ["Pending", "Pending Doctor Slot"].includes(appointment.status)
    ? "Pending"
    : ["Confirmed", "Rescheduled"].includes(appointment.status)
      ? "Confirmed"
      : appointment.status === "Completed"
        ? "Visited/Completed"
        : ["Follow-up Needed", "Did Not Visit"].includes(appointment.status)
          ? appointment.status
          : null;

  if (!visitStatus) return null;
  return {
    eToken: appointment.eToken,
    visitStatus,
    approximateTime: getApproximateTime(appointment),
  };
}

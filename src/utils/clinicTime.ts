const timeZone = "Asia/Kolkata";

function parseLegacyDateTime(value: string) {
  const match = value.match(/(\d{1,2})(?:st|nd|rd|th)?[\s/-]+([A-Za-z]{3,})[,\s/-]*(\d{4})?[\s,]*(?:at\s*)?(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return null;
  const [, day, monthName, yearText, hourText, minute, meridiem] = match;
  const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    .indexOf(monthName.slice(0, 3).toLowerCase());
  if (month < 0) return null;
  let hour = Number(hourText);
  if (meridiem?.toUpperCase() === "PM" && hour < 12) hour += 12;
  if (meridiem?.toUpperCase() === "AM" && hour === 12) hour = 0;
  const year = yearText || new Intl.DateTimeFormat("en", { timeZone, year: "numeric" }).format(new Date());
  const valueWithISTOffset = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${minute}:00+05:30`;
  const date = new Date(valueWithISTOffset);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseClinicDateTime(value?: string | Date | null) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const localInput = value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?$/);
  const parsed = new Date(localInput ? `${localInput[1]}:00+05:30` : value);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return parseLegacyDateTime(value);
}

export function clinicDateTimeInputValue(value?: string | Date | null) {
  const date = parseClinicDateTime(value);
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

export function clinicDateTimeToIso(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return "";
  const date = new Date(`${value}:00+05:30`);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export function formatClinicDateTime(value?: string | Date | null) {
  const date = parseClinicDateTime(value);
  if (!date) return typeof value === "string" ? value : "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

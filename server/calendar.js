import ical from "ical-generator";
import { google } from "googleapis";
import { clinicLocation as formatClinicLocation, clinicPhone, getClinicSettings } from "./clinicSettings.js";

export const clinicLocation =
  "Sun Dental House, Jidduvari Veedhi (Opp. to IDBI Bank), Vizianagaram, Andhra Pradesh 535002";
export const timeZone = "Asia/Kolkata";

export function parseISTDateTime(value) {
  if (!value) return null;
  const text = String(value).trim();
  const localInput = text.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?$/);
  const parsed = new Date(localInput ? `${localInput[1]}:00+05:30` : text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatISTDateTime(value) {
  const date = value instanceof Date ? value : parseISTDateTime(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function parseAppointmentDateTime(appointment) {
  const slotTimes = {
    Morning: "10:00",
    Afternoon: "14:00",
    Evening: "18:00",
  };

  if (appointment.assignedSlotAt) {
    const assigned = new Date(appointment.assignedSlotAt);
    if (!Number.isNaN(assigned.getTime())) return assigned;
  }
  if (appointment.assignedDateTime) {
    const exact = String(appointment.assignedDateTime).trim();
    const isoMatch = exact.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
    if (isoMatch) {
      return new Date(`${isoMatch[1]}T${isoMatch[2]}:00+05:30`);
    }
    const textMatch = exact.match(/(\d{1,2})[\/\s-]([A-Za-z]{3})[\/\s-]?(\d{4})[\s,]*(?:at\s*)?(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (textMatch) {
      const [, day, monthName, year, hourText, minuteText, meridiem] = textMatch;
      const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
        .indexOf(monthName.toLowerCase().slice(0, 3));
      let hour = Number(hourText);
      if (meridiem && meridiem.toUpperCase() === "PM" && hour < 12) hour += 12;
      if (meridiem && meridiem.toUpperCase() === "AM" && hour === 12) hour = 0;
      if (month >= 0) return new Date(`${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${minuteText}:00+05:30`);
    }
  }

  const date = String(appointment.preferredDate || appointment.confirmedDate || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return new Date(`${date}T${slotTimes[appointment.preferredSlot] || "10:00"}:00+05:30`);
}

export function getAppointmentCalendarRange(appointment) {
  const start = parseAppointmentDateTime(appointment);
  if (!start || Number.isNaN(start.getTime())) return null;
  return { start, end: new Date(start.getTime() + 30 * 60 * 1000) };
}

export function buildAppointmentIcs(appointment, method = "REQUEST", sequence = 0, settings = {}) {
  const range = getAppointmentCalendarRange(appointment);
  if (!range) return null;
  const clinicSettings = { clinicName: "Sun Dental House", addressLine1: "Jidduvari Veedhi (Opp. to IDBI Bank),", addressLine2: "Vizianagaram, Andhra Pradesh 535002", phoneDisplay: "+91 86868 14004", plusCode: "4C67+9R", ...settings };
  const calendar = ical({ name: `${clinicSettings.branchName || clinicSettings.clinicName} Appointments`, timezone: timeZone });
  calendar.method(method);
  calendar.createEvent({
    id: `sun-dental-house-${appointment.eToken}`,
    start: range.start,
    end: range.end,
    timezone: timeZone,
    summary: `Dental Appointment - ${clinicSettings.branchName || clinicSettings.clinicName} (E-Token #${appointment.eToken})`,
    location: formatClinicLocation(clinicSettings),
    description: [
      `Patient: ${appointment.patientName}`,
      `E-Token: ${appointment.eToken}`,
      `Treatment / reason: ${appointment.service}`,
      "Doctor: Dr. Diwakar Rao Pathangay",
      `Clinic phone: ${clinicPhone(clinicSettings)}`,
      `Google Maps Plus Code: ${clinicSettings.plusCode}`,
    ].join("\n"),
    sequence,
    status: method === "CANCEL" ? "CANCELLED" : "CONFIRMED",
    alarms: method === "CANCEL" ? [] : [
      { type: "display", trigger: 24 * 60 * 60 },
      { type: "display", trigger: 60 * 60 },
    ],
  });
  return calendar.toString();
}

export async function syncAppointmentToGoogleCalendar(appointment, method = "insert") {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  const accountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!calendarId || !accountJson) return null;
  const range = getAppointmentCalendarRange(appointment);
  if (!range) return null;

  try {
    const primarySettings = await getClinicSettings();
    const clinicSettings = {
      ...primarySettings,
      branchName: appointment.clinicBranchName || primarySettings.branchName,
      addressLine1: appointment.clinicAddressLine1 || primarySettings.addressLine1,
      addressLine2: appointment.clinicAddressLine2 || primarySettings.addressLine2,
      phoneDisplay: appointment.clinicPhone || primarySettings.phoneDisplay,
      plusCode: appointment.clinicPlusCode || primarySettings.plusCode,
    };
    const credentials = JSON.parse(accountJson);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/calendar"],
    });
    const calendar = google.calendar({ version: "v3", auth });

    if (method === "delete") {
      if (!appointment.googleEventId) return null;
      await calendar.events.delete({ calendarId, eventId: appointment.googleEventId });
      return null;
    }

    const event = {
      summary: `Dental Appointment - ${clinicSettings.branchName || clinicSettings.clinicName} (E-Token #${appointment.eToken})`,
      location: formatClinicLocation(clinicSettings),
      description: `Patient: ${appointment.patientName}\nE-Token: ${appointment.eToken}\nTreatment: ${appointment.service}\nDoctor: Dr. Diwakar Rao Pathangay\nHelpline: ${clinicPhone(clinicSettings)}\nGoogle Maps Plus Code: ${clinicSettings.plusCode}`,
      start: { dateTime: range.start.toISOString(), timeZone },
      end: { dateTime: range.end.toISOString(), timeZone },
      reminders: {
        useDefault: false,
        overrides: [
          { method: "popup", minutes: 1440 },
          { method: "email", minutes: 1440 },
          { method: "popup", minutes: 60 },
        ],
      },
    };

    if (appointment.googleEventId) {
      const result = await calendar.events.update({
        calendarId,
        eventId: appointment.googleEventId,
        requestBody: event,
      });
      return result.data.id || appointment.googleEventId;
    }
    const result = await calendar.events.insert({ calendarId, requestBody: event });
    return result.data.id || null;
  } catch (error) {
    console.error("Google Calendar sync failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

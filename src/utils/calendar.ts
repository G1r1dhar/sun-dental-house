import { parseClinicDateTime } from "./clinicTime";

export type CalendarAppointment = {
  eToken?: string;
  token?: string;
  patientName?: string;
  service?: string;
  preferredDate?: string;
  preferredSlot?: string;
  assignedDateTime?: string;
  assignedSlotAt?: string | null;
  clinicBranchName?: string;
  clinicAddressLine1?: string;
  clinicAddressLine2?: string;
  clinicPhone?: string;
  clinicPlusCode?: string;
};

export type CalendarClinicSettings = {
  clinicName?: string;
  addressLine1?: string;
  addressLine2?: string;
  phoneDisplay?: string;
};

export function buildGoogleCalendarUrl(
  appointment: CalendarAppointment,
  clinic: CalendarClinicSettings = {},
) {
  const slotTimes: Record<string, string> = {
    Morning: "10:00",
    Afternoon: "14:00",
    Evening: "18:00",
  };
  const date = String(appointment.preferredDate || "").slice(0, 10);
  const time = slotTimes[appointment.preferredSlot || "Morning"] || "10:00";
  const start = parseClinicDateTime(appointment.assignedSlotAt || appointment.assignedDateTime) ||
    (/^\d{4}-\d{2}-\d{2}$/.test(date) ? parseClinicDateTime(`${date}T${time}`) : null);
  if (!start) {
    return "https://calendar.google.com/calendar/render?action=TEMPLATE";
  }
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  const format = (value: Date) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(value);
    const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${fields.year}${fields.month}${fields.day}T${fields.hour}${fields.minute}${fields.second}`;
  };
  const token = appointment.eToken || appointment.token || "";
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Dental Appointment - ${appointment.clinicBranchName || clinic.clinicName || "Sun Dental House"} (Token #${token})`,
    dates: `${format(start)}/${format(end)}`,
    ctz: "Asia/Kolkata",
    details: `E-Token: ${token}\nTreatment: ${appointment.service || "Dental consultation"}\nDoctor: Dr. Diwakar Rao Pathangay\nHelpline: ${appointment.clinicPhone || clinic.phoneDisplay || "+91 86868 14004"}\nGoogle Maps Plus Code: ${appointment.clinicPlusCode || ""}`,
    location: `${appointment.clinicBranchName || clinic.clinicName || "Sun Dental House"}, ${appointment.clinicAddressLine1 || clinic.addressLine1 || "Jidduvari Veedhi, Opp. to IDBI Bank"} ${appointment.clinicAddressLine2 || clinic.addressLine2 || "Vizianagaram, Andhra Pradesh 535002"}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

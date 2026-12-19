import { preferredSlots } from "../models/Appointment.js";

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsedDate = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === value &&
    value >= new Date().toISOString().slice(0, 10);
}

function isObviouslyFakeIndianMobile(phone) {
  const number = phone.slice(3);
  if (/^(\d)\1{9}$/.test(number)) return true;
  const ascending = "0123456789";
  const descending = "9876543210";
  return ascending.includes(number) || descending.includes(number);
}

export function validateAppointment(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Please provide valid appointment details." };
  }

  const patientName = typeof body.patientName === "string" ? body.patientName.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const service = typeof body.service === "string" ? body.service.trim() : "";
  const symptomsNote =
    typeof body.symptomsNote === "string" ? body.symptomsNote.trim() : "";
  const preferredDate =
    typeof body.preferredDate === "string" ? body.preferredDate : "";
  const preferredSlot =
    typeof body.preferredSlot === "string" ? body.preferredSlot : "";
  const clinicId =
    typeof body.clinicId === "string" ? body.clinicId.trim() : "";
  const age =
    body.age === undefined || body.age === null || body.age === ""
      ? undefined
      : Number(body.age);

  if (patientName.length < 2 || patientName.length > 80 || /[\u0000-\u001f]/.test(patientName)) {
    return { error: "Enter a valid patient name between 2 and 80 characters." };
  }
  if (!/^\+91[6-9]\d{9}$/.test(phone) || isObviouslyFakeIndianMobile(phone)) {
    return { error: "Enter a valid Indian phone number with the +91 country code." };
  }
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) {
    return { error: "Enter a valid email address." };
  }
  if (!service || service.length > 120 || /[\u0000-\u001f]/.test(service)) {
    return { error: "Choose a valid treatment." };
  }
  if (symptomsNote.length > 1000) {
    return { error: "Keep the symptoms note under 1,000 characters." };
  }
  if (!isValidDate(preferredDate)) {
    return { error: "Choose a valid preferred date that is not in the past." };
  }
  if (!preferredSlots.includes(preferredSlot)) {
    return { error: "Choose a preferred time of day." };
  }
  if (clinicId && clinicId.length > 100) {
    return { error: "Choose a valid clinic location." };
  }
  if (age !== undefined && (!Number.isInteger(age) || age < 0 || age > 120)) {
    return { error: "Enter an age between 0 and 120." };
  }

  return {
    value: {
      patientName,
      phone,
      email,
      age,
      service,
      symptomsNote,
      preferredDate,
      preferredSlot,
      clinicId,
    },
  };
}

export function getClinicDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function getClinicDateKey(date = new Date()) {
  return getClinicDateString(date).replaceAll("-", "");
}

export function normalizeTrackingIdentifier(identifier) {
  const value = identifier.trim();
  const phone = value.replace(/[\s()-]/g, "");
  if (/^(?:\+?91)?[6-9]\d{9}$/.test(phone)) {
    const tenDigitPhone = phone.replace(/^\+?91/, "");
    return { phone: `+91${tenDigitPhone}` };
  }
  return { eToken: value.toUpperCase() };
}

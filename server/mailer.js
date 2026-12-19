import nodemailer from "nodemailer";
import {
  buildAppointmentIcs,
  formatISTDateTime,
  getAppointmentCalendarRange,
} from "./calendar.js";
import { clinicAddress, clinicLocation, clinicPhone, getClinicSettings } from "./clinicSettings.js";

let transporter;
const defaultClinicEmail = "contact@sundentalhouse.co.in";
const developmentOtpFallbackCodes = new Set(["ETIMEDOUT", "ECONNREFUSED", "ESOCKET", "ENOTFOUND"]);

function senderOptions(address = process.env.CLINIC_EMAIL || defaultClinicEmail, clinicName = "Sun Dental House") {
  return {
    from: `${clinicName} <${address}>`,
    replyTo: address,
  };
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatGoogleCalendarDate(date) {
  const ist = new Date(date.getTime());
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(ist);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}${values.month}${values.day}T${values.hour}${values.minute}${values.second}`;
}

function buildGoogleCalendarUrl(appointment, settings) {
  const range = getAppointmentCalendarRange(appointment);
  if (!range) return "https://calendar.google.com/calendar/render?action=TEMPLATE";
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Dental Appointment - ${settings.branchName || settings.clinicName} (Token #${appointment.eToken})`,
    dates: `${formatGoogleCalendarDate(range.start)}/${formatGoogleCalendarDate(range.end)}`,
    ctz: "Asia/Kolkata",
    details: `E-Token: ${appointment.eToken}\nTreatment: ${appointment.service}\nDoctor: Dr. Diwakar Rao Pathangay\nHelpline: ${clinicPhone(settings)}`,
    location: clinicLocation(settings),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function getTransporter() {
  const SMTP_HOST = (process.env.SMTP_HOST || "smtp.titan.email").trim();
  const SMTP_PORT = Number((process.env.SMTP_PORT || "465").trim());
  const SMTP_USER = (process.env.SMTP_USER || "contact@sundentalhouse.co.in").trim();
  const SMTP_PASS = (process.env.SMTP_PASS || "").trim();
  if (!transporter) {
    const host = SMTP_HOST;
    const port = SMTP_PORT;
    if (
      !SMTP_PASS ||
      SMTP_PASS === "your_titan_mailbox_password"
    ) {
      throw new Error("Titan SMTP settings are incomplete.");
    }
    transporter = nodemailer.createTransport({
      host,
      port,
      ...getSmtpTransportOptions(port),
      auth: { user: SMTP_USER || "contact@sundentalhouse.co.in", pass: SMTP_PASS },
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
  return transporter;
}

export function getSmtpTransportOptions(port) {
  return {
    secure: port === 465,
    ...(port === 587 ? { requireTLS: true } : {}),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  };
}

export function getPortalOtpFromAddress() {
  const smtpUser = (process.env.SMTP_USER || "contact@sundentalhouse.co.in").trim();
  return (process.env.CLINIC_EMAIL || "").trim() || smtpUser;
}

export function getSafeMailErrorDetails(error) {
  const source = error && typeof error === "object" ? error : { message: error };
  const secrets = [
    process.env.SMTP_PASS,
    process.env.MONGODB_URI,
    process.env.JWT_SECRET,
    process.env.PORTAL_JWT_SECRET,
  ].filter((value) => typeof value === "string" && value.length > 0);
  const redact = (value) => {
    if (value === undefined || value === null) return null;
    let safeValue = String(value).replace(/[\r\n\t]+/g, " ").replace(/\b\d{6}\b/g, "[REDACTED]");
    for (const secret of secrets) safeValue = safeValue.split(secret).join("[REDACTED]");
    return safeValue.slice(0, 1000);
  };
  return {
    code: redact(source.code),
    responseCode: redact(source.responseCode),
    command: redact(source.command),
    message: redact(source.message),
  };
}

function isLocalDevelopment() {
  return process.env.NODE_ENV !== "production" && !process.env.VERCEL;
}

function logDevelopmentOtpFallback(email, otp, smtpConfigured) {
  console.info(`[DEV OTP FALLBACK] ${email}: ${otp}`);
  return {
    sent: true,
    development: true,
    smtpConfigured,
    deliveryMode: smtpConfigured ? "console_fallback" : "console_unconfigured",
  };
}

export async function sendPortalOtpWithFallback({ email, otp, sendMail }) {
  try {
    await sendMail();
    return { sent: true, smtpConfigured: true, deliveryMode: "email" };
  } catch (error) {
    if (isLocalDevelopment() && developmentOtpFallbackCodes.has(error?.code)) {
      return logDevelopmentOtpFallback(email, otp, true);
    }
    return { sent: false, smtpConfigured: true, deliveryMode: "email", error };
  }
}

export function isTitanSmtpConfigured() {
  const user = (process.env.SMTP_USER || "").trim();
  const password = (process.env.SMTP_PASS || "").trim();
  return Boolean(user && password && password !== "your_titan_mailbox_password");
}

export async function verifyTitanSmtp() {
  if (!isTitanSmtpConfigured()) {
    throw new Error("Titan SMTP is not configured.");
  }
  await getTransporter().verify();
  return true;
}

async function sendMailSafely(options) {
  try {
    await getTransporter().sendMail(options);
    return { sent: true };
  } catch (error) {
    console.error("Sun Dental House email delivery failed:", error instanceof Error ? error.message : error);
    return { sent: false, error };
  }
}

export async function sendClinicContactEmail({ name, phone, email, subject, message, clinic }) {
  const primarySettings = await getClinicSettings();
  const contacts = clinic
    ? {
        ...primarySettings,
        ...clinic,
        clinicName: primarySettings.clinicName,
      }
    : primarySettings;
  const clinicEmail = contacts.clinicEmail;
  const result = await sendMailSafely({
    ...senderOptions(clinicEmail, contacts.clinicName),
    to: clinicEmail,
    replyTo: email || clinicEmail,
    subject: `Website inquiry: ${subject}`,
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:620px;margin:auto;padding:28px;background:#fff;border:1px solid #e2e8f0;border-radius:14px"><p style="color:#0288d1;font-weight:bold;text-transform:uppercase">New website inquiry</p><h1 style="font-size:22px">Patient contact request</h1><p><strong>Name:</strong> ${escapeHtml(name)}<br><strong>Phone:</strong> ${escapeHtml(phone || "Not provided")}<br><strong>Email:</strong> ${escapeHtml(email || "Not provided")}</p><h2 style="font-size:16px">${escapeHtml(subject)}</h2><p style="white-space:pre-wrap;color:#475569">${escapeHtml(message)}</p></main></body></html>`,
  });

  if (result.sent && email) {
    const result = await sendMailSafely({
      ...senderOptions(clinicEmail, contacts.clinicName),
      to: email,
      subject: `We received your inquiry — ${contacts.clinicName}`,
      html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:620px;margin:auto;padding:28px;background:#fff;border:1px solid #e2e8f0;border-radius:14px"><p style="color:#0288d1;font-weight:bold;text-transform:uppercase">${escapeHtml(contacts.clinicName)}</p><h1 style="font-size:22px">Thank you, ${escapeHtml(name)}</h1><p style="color:#475569">We received your inquiry and the clinic team will respond as soon as possible.</p><p style="color:#475569"><strong>Your subject:</strong> ${escapeHtml(subject)}</p><p style="color:#475569">For urgent assistance, call <a href="tel:${escapeHtml(contacts.phoneDisplay)}">${escapeHtml(clinicPhone(contacts))}</a>.</p></main></body></html>`,
    });
  }
  return result;
}

export async function sendDoctorToPatientEmail({ patientEmail, patientName, subject, message }) {
  const contacts = await getClinicSettings();
  return sendMailSafely({
    ...senderOptions(contacts.clinicEmail, contacts.clinicName),
    to: patientEmail,
    replyTo: contacts.clinicEmail,
    subject,
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:620px;margin:auto;padding:28px;background:#fff;border:1px solid #e2e8f0;border-radius:14px"><p style="color:#0288d1;font-weight:bold;text-transform:uppercase">${escapeHtml(contacts.clinicName)}</p><h1 style="font-size:22px">Hello ${escapeHtml(patientName || "Patient")}</h1><div style="color:#475569;line-height:1.7;white-space:pre-wrap">${escapeHtml(message)}</div><hr style="border:0;border-top:1px solid #e2e8f0;margin:24px 0"><p style="color:#475569"><strong>${escapeHtml(contacts.clinicName)}</strong><br>${escapeHtml(clinicAddress(contacts))}<br><a href="tel:${escapeHtml(contacts.phoneDisplay)}">${escapeHtml(clinicPhone(contacts))}</a> · <a href="mailto:${escapeHtml(contacts.clinicEmail)}">${escapeHtml(contacts.clinicEmail)}</a></p></main></body></html>`,
  });
}

export async function sendPortalOtpEmail({ email, name, otp, role = "Portal" }) {
  if (!isTitanSmtpConfigured()) {
    if (isLocalDevelopment()) return logDevelopmentOtpFallback(email, otp, false);
    return {
      sent: false,
      smtpConfigured: false,
      deliveryMode: "console_unconfigured",
      error: new Error("Titan SMTP settings are incomplete."),
    };
  }
  const contacts = await getClinicSettings();
  const clinicEmail = getPortalOtpFromAddress();
  return sendPortalOtpWithFallback({
    email,
    otp,
    sendMail: () => getTransporter().sendMail({
      from: `"Sun Dental House" <${clinicEmail}>`,
      replyTo: clinicEmail,
      to: email,
      subject: `Your Sun Dental House Portal Login OTP: ${otp}`,
      text: `Hello ${name},\n\nYour Sun Dental House Portal Login OTP is ${otp}.\nRole: ${role}\nThis code expires in 10 minutes and can be used once.\n\nSun Dental House`,
      html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:560px;margin:auto;padding:28px;background:#fff;border:1px solid #e2e8f0;border-radius:14px"><p style="color:#0288d1;font-weight:bold;text-transform:uppercase">${escapeHtml(contacts.clinicName || "Sun Dental House")}</p><h1 style="font-size:22px">Portal Login Verification</h1><p>Hello ${escapeHtml(name)},</p><p style="color:#475569">Your ${escapeHtml(role)} login verification code is:</p><p style="padding:16px;text-align:center;background:#eff6ff;border-radius:10px;font-size:38px;font-weight:800;letter-spacing:8px">${escapeHtml(otp)}</p><p style="color:#475569">This code expires in <strong>10 minutes</strong> and can only be used once.</p><p style="color:#64748b;font-size:13px">If you did not request this code, please ignore this email.</p></main></body></html>`,
    }),
  });
}

function emailTableRow(label, value) {
  return `<tr><th align="left" style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;width:180px">${escapeHtml(label)}</th><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px">${escapeHtml(value || "Not provided")}</td></tr>`;
}

async function getClinicContacts(appointment = {}) {
  const primarySettings = await getClinicSettings();
  const settings = {
    ...primarySettings,
    branchName: appointment.clinicBranchName || primarySettings.branchName,
    addressLine1: appointment.clinicAddressLine1 || primarySettings.addressLine1,
    addressLine2: appointment.clinicAddressLine2 || primarySettings.addressLine2,
    phoneDisplay: appointment.clinicPhone || primarySettings.phoneDisplay,
    clinicEmail: appointment.clinicEmail || primarySettings.clinicEmail,
    plusCode: appointment.clinicPlusCode || primarySettings.plusCode,
  };
  return {
    phone: settings.phoneDisplay.replace(/[^\d+]/g, ""),
    phoneDisplay: clinicPhone(settings),
    email: settings.clinicEmail,
    clinicName: settings.clinicName,
    branchName: settings.branchName,
    address: clinicAddress(settings),
    location: clinicLocation(settings),
    plusCode: settings.plusCode,
    settings,
  };
}

export async function sendClinicAppointmentEmail(appointment) {
  const contacts = await getClinicContacts(appointment);
  const clinicEmail = contacts.email;

  const dashboardUrl = new URL(
    "/doctor-portal",
    process.env.APP_BASE_URL || "http://localhost:5173",
  ).toString();
  const patientName = appointment.patientName.replace(/[\r\n]+/g, " ");
  const service = appointment.service.replace(/[\r\n]+/g, " ");
  const rows = [
    emailTableRow("E-Token Number", appointment.eToken),
    emailTableRow("Patient Name", appointment.patientName),
    emailTableRow("Mobile Number", appointment.phone),
    emailTableRow("Age", appointment.age === undefined ? "Not provided" : appointment.age),
    emailTableRow("Requested Treatment", appointment.service),
    emailTableRow("Clinic Branch", appointment.clinicBranchName || contacts.branchName || contacts.clinicName),
    emailTableRow("Clinic Location", `${appointment.clinicAddressLine1 || contacts.settings.addressLine1} ${appointment.clinicAddressLine2 || contacts.settings.addressLine2}`),
    emailTableRow("Reported Symptoms", appointment.symptomsNote),
    emailTableRow(
      "Preferred Date / Time",
      `${appointment.preferredDate} · ${appointment.preferredSlot}`,
    ),
  ].join("");

  await sendMailSafely({
    ...senderOptions(clinicEmail, contacts.clinicName),
    to: clinicEmail,
    subject: `New Appointment Request [Token: ${appointment.eToken}] - ${patientName} (${service})`,
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:680px;margin:auto;padding:28px;background:#fff;border:1px solid #e2e8f0;border-radius:14px"><p style="margin:0 0 8px;color:#0288d1;font-size:12px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase">${escapeHtml(contacts.clinicName)} · New request</p><h1 style="margin:0 0 20px;font-size:22px">Appointment request received</h1><table style="width:100%;border-collapse:collapse">${rows}</table><p style="margin:22px 0 0"><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:12px 18px;border-radius:24px;background:#0288d1;color:#fff;text-decoration:none;font-weight:bold">Open Doctor Dashboard</a></p><p style="margin:20px 0 0;color:#64748b;font-size:12px">The patient is waiting for the clinic to confirm an exact appointment slot.</p></main></body></html>`,
  });
}

export async function sendPatientConfirmationEmail(appointment) {
  if (!appointment.email) return false;
  const contacts = await getClinicContacts(appointment);
  const phoneDigits = contacts.phone.replace(/[^\d+]/g, "");
  const phoneDisplay = contacts.phone.replace(/^\+?91([6-9]\d{9})$/, "+91 $1").replace(/^(\+91 \d{5})(\d{5})$/, "$1 $2");
  const calendarUrl = buildGoogleCalendarUrl(appointment, contacts.settings);
  const calendarIcs = buildAppointmentIcs(appointment, "REQUEST", appointment.calendarSequence ?? 1, contacts.settings);
  const appointmentTime = formatISTDateTime(appointment.assignedSlotAt) || appointment.assignedDateTime;
  const result = await sendMailSafely({
    ...senderOptions(contacts.email, contacts.clinicName),
    to: appointment.email,
    subject: `${contacts.clinicName} appointment confirmed [${appointment.eToken}]`,
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:620px;margin:auto;padding:28px;background:#fff;border:1px solid #e2e8f0;border-radius:14px"><p style="margin:0 0 8px;color:#0288d1;font-size:12px;font-weight:bold;text-transform:uppercase">${escapeHtml(contacts.clinicName)}</p><h1 style="margin:0 0 14px;font-size:22px">Your appointment is confirmed</h1><p style="color:#475569">Hello ${escapeHtml(appointment.patientName)}, your appointment has been confirmed.</p><p><strong>E-Token:</strong> ${escapeHtml(appointment.eToken)}<br><strong>Treatment:</strong> ${escapeHtml(appointment.service)}<br><strong>Appointment:</strong> ${escapeHtml(appointmentTime)}</p><p style="margin:20px 0"><a href="${escapeHtml(calendarUrl)}" style="display:inline-block;padding:12px 18px;border-radius:24px;background:#0288d1;color:#fff;text-decoration:none;font-weight:bold">Add to Google Calendar</a></p><p style="color:#475569">For questions, call <a href="tel:${escapeHtml(phoneDigits)}">${escapeHtml(phoneDisplay)}</a> or email <a href="mailto:${escapeHtml(contacts.email)}">${escapeHtml(contacts.email)}</a>.</p><p>${escapeHtml(contacts.address)}</p></main></body></html>`,
    ...(calendarIcs ? {
      icalEvent: {
        filename: "sun-dental-appointment.ics",
        method: "REQUEST",
        content: calendarIcs,
      },
    } : {}),
  });
  return result.sent;
}

async function sendPatientAppointmentUpdate(appointment, { subject, subjectLine, title, message, detailLabel, detailValue, calendarMethod = "REQUEST", showGreeting = true, withCalendar = true }) {
  if (!appointment.email) return false;
  const contacts = await getClinicContacts(appointment);
  const phoneDigits = contacts.phone.replace(/[^\d+]/g, "");
  const phoneDisplay = contacts.phone.replace(/^\+?91([6-9]\d{9})$/, "+91 $1").replace(/^(\+91 \d{5})(\d{5})$/, "$1 $2");
  const calendarUrl = withCalendar ? buildGoogleCalendarUrl(appointment, contacts.settings) : "";
  const calendarIcs = withCalendar
    ? buildAppointmentIcs(appointment, calendarMethod, appointment.calendarSequence ?? 1, contacts.settings)
    : null;
  const appointmentTime = formatISTDateTime(appointment.assignedSlotAt) || appointment.assignedDateTime;
  const dynamicTitle = (title || "").replace(/Sun Dental House/g, contacts.clinicName);
  const dynamicMessage = (message || "").replace(/Sun Dental House/g, contacts.clinicName);
  const result = await sendMailSafely({
    ...senderOptions(contacts.email, contacts.clinicName),
    to: appointment.email,
    subject: subjectLine || `${contacts.clinicName} ${subject} [${appointment.eToken}]`,
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:620px;margin:auto;padding:28px;background:#fff;border:1px solid #e2e8f0;border-radius:14px"><p style="margin:0 0 8px;color:#0288d1;font-size:12px;font-weight:bold;text-transform:uppercase">${escapeHtml(contacts.clinicName)}</p><h1 style="margin:0 0 14px;font-size:22px">${escapeHtml(dynamicTitle)}</h1>${showGreeting ? `<p style="color:#475569">Hello ${escapeHtml(appointment.patientName)},</p>` : ""}<p style="color:#475569">${escapeHtml(dynamicMessage)}</p><p><strong>E-Token:</strong> ${escapeHtml(appointment.eToken)}<br><strong>Treatment:</strong> ${escapeHtml(appointment.service)}${appointmentTime ? `<br><strong>Appointment:</strong> ${escapeHtml(appointmentTime)}` : ""}${detailLabel ? `<br><strong>${escapeHtml(detailLabel)}:</strong> ${escapeHtml(detailValue || "Not provided")}` : ""}</p>${withCalendar && calendarMethod !== "CANCEL" ? `<p style="margin:20px 0"><a href="${escapeHtml(calendarUrl)}" style="display:inline-block;padding:12px 18px;border-radius:24px;background:#0288d1;color:#fff;text-decoration:none;font-weight:bold">Add to Google Calendar</a></p>` : ""}<p style="color:#475569">For questions, call <a href="tel:${escapeHtml(phoneDigits)}" style="color:#0288d1">${escapeHtml(phoneDisplay)}</a> or email <a href="mailto:${escapeHtml(contacts.email)}" style="color:#0288d1">${escapeHtml(contacts.email)}</a>.</p><p style="color:#64748b;font-size:12px">${escapeHtml(contacts.clinicName)} · ${escapeHtml(contacts.address)}</p></main></body></html>`,
    ...(calendarIcs ? {
      icalEvent: {
        filename: "sun-dental-appointment.ics",
        method: calendarMethod,
        content: calendarIcs,
      },
    } : {}),
  });
  return result.sent;
}

export async function sendPatientRescheduleEmail(appointment) {
  return sendPatientAppointmentUpdate(appointment, {
    subject: "appointment rescheduled",
    title: "Your appointment has been rescheduled",
    message: "The clinic has updated your appointment time. Please review the new details below.",
    detailLabel: "Reason",
    detailValue: appointment.rescheduleReason,
    calendarMethod: "REQUEST",
  });
}

export async function sendPatientCompletionEmail(appointment) {
  return sendPatientAppointmentUpdate(appointment, {
    subject: "treatment completed",
    title: "Thank you for visiting Sun Dental House",
    message: "Your dental treatment at Sun Dental House has been completed today.",
    detailLabel: "Post-care instructions / doctor remarks",
    detailValue: appointment.doctorRemarks,
  });
}

export async function sendPatientStatusEmail(appointment) {
  return sendPatientAppointmentUpdate(appointment, {
    subject: "appointment update",
    title: "Your appointment has been cancelled",
    message: "The clinic has cancelled this appointment. Please contact us if you would like to arrange another time.",
    detailLabel: "Doctor remarks",
    detailValue: appointment.doctorRemarks,
    calendarMethod: "CANCEL",
  });
}

export async function sendPatientMissedVisitEmail(appointment) {
  const contacts = await getClinicContacts(appointment);
  const appointmentTime = formatISTDateTime(appointment.assignedSlotAt) || appointment.assignedDateTime || "your scheduled time";
  return sendPatientAppointmentUpdate(appointment, {
    subjectLine: `We missed seeing you today – ${contacts.clinicName} (E-Token #${appointment.eToken})`,
    title: "We missed seeing you today",
    message: `Warm greetings from ${contacts.clinicName}, ${appointment.patientName}. We noticed you couldn't make it for your appointment (Token #${appointment.eToken}) on ${appointmentTime}. We hope everything is well with you! Whenever you're ready, simply reply here or call ${contacts.phoneDisplay} and we will gladly arrange a comfortable new time for your visit with Dr. Diwakar Rao Pathangay.`,
    detailLabel: "Treatment",
    detailValue: appointment.service,
    showGreeting: false,
    withCalendar: false,
  });
}

export async function sendPatientFollowUpEmail(appointment) {
  return sendPatientAppointmentUpdate(appointment, {
    subject: "follow-up visit reminder",
    title: "Your next follow-up visit",
    message: "We have scheduled your next visit at Sun Dental House. We look forward to seeing you and continuing your care.",
    detailLabel: "Doctor's note",
    detailValue: appointment.doctorRemarks,
    calendarMethod: "REQUEST",
  });
}

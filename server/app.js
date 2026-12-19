import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import Appointment, {
  appointmentStatuses,
} from "../models/Appointment.js";
import AppointmentChallenge from "../models/AppointmentChallenge.js";
import BlogPost from "../models/BlogPost.js";
import ClinicLocation from "../models/ClinicLocation.js";
import ClinicalCase from "../models/ClinicalCase.js";
import DailyTokenCounter from "../models/DailyTokenCounter.js";
import Treatment from "../models/Treatment.js";
import {
  requireAdmin,
  requireAuth,
} from "./adminAuth.js";
import { connectToDatabase } from "./database.js";
import { ensureClinicLocations } from "./clinicSettings.js";
import {
  sendPatientCompletionEmail,
  sendClinicAppointmentEmail,
  sendPatientConfirmationEmail,
  sendPatientRescheduleEmail,
  sendPatientStatusEmail,
  sendPatientMissedVisitEmail,
  sendPatientFollowUpEmail,
  sendClinicContactEmail,
  sendDoctorToPatientEmail,
  isTitanSmtpConfigured,
} from "./mailer.js";
import {
  hasSupportedImageSignature,
  MAX_TREATMENT_IMAGE_BYTES,
  normalizeImageMimeType,
} from "./treatmentImage.js";
import {
  getClinicDateKey,
  normalizeTrackingIdentifier,
  validateAppointment,
} from "./validation.js";
import cmsRouter from "./routes/cms.js";
import catalogRouter from "./routes/catalog.js";
import portalAuthRouter from "./routes/auth.js";
import {
  formatISTDateTime,
  parseISTDateTime,
  syncAppointmentToGoogleCalendar,
} from "./calendar.js";

const app = express();
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const videoDirectory = path.join(projectRoot, "server", "uploads", "videos");
const treatmentImageDirectory = path.join(projectRoot, "public", "uploads", "treatments");
const statuses = new Set(appointmentStatuses);
const allowedOrigins = new Set([
  "https://sundentalhouse.co.in",
  "https://www.sundentalhouse.co.in",
]);
const challengeLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many verification requests. Please try again later." },
});
const bookingLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many appointment requests. Please try again later or call the clinic." },
});
const trackingLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many tracking requests. Please try again later." },
});
const adminAttemptLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many dashboard attempts. Please try again later." },
});
const contactLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many inquiries. Please call the clinic or try again later." },
});

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((request, response, next) => {
  const origin = request.get("origin");
  const isLocalDevelopmentOrigin = origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (origin && (allowedOrigins.has(origin) || isLocalDevelopmentOrigin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Methods", "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
    response.setHeader("Access-Control-Max-Age", "600");
  }
  if (request.method === "OPTIONS") {
    response.status(origin && !(allowedOrigins.has(origin) || isLocalDevelopmentOrigin) ? 403 : 204).end();
    return;
  }
  next();
});
app.use("/api", (_request, response, next) => {
  response.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });
  next();
});
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      frameSrc: ["https://maps.google.com", "https://www.google.com", "https://www.youtube-nocookie.com"],
      imgSrc: ["'self'", "data:", "https:"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    },
  },
}));
app.use(express.json({ limit: "10mb" }));

async function createEToken() {
  const dateKey = getClinicDateKey();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const counter = await DailyTokenCounter.findOneAndUpdate(
        { dateKey },
        { $inc: { sequence: 1 } },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      );
      return `SDH-${dateKey}-${String(counter.sequence).padStart(3, "0")}`;
    } catch (error) {
      if (error?.code !== 11000 || attempt === 2) throw error;
    }
  }
  throw new Error("Unable to allocate a daily E-Token.");
}

function logFailure(label, error) {
  console.error(label, error instanceof Error ? error.name : "UnknownError");
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function matchesHash(actual, expected) {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

function getAssignedSlotFromRequest(body) {
  const input = typeof body?.assignedSlotAt === "string"
    ? body.assignedSlotAt.trim()
    : typeof body?.assignedDateTime === "string"
      ? body.assignedDateTime.trim()
      : "";
  const date = parseISTDateTime(input);
  if (date) {
    return { assignedSlotAt: date, assignedDateTime: formatISTDateTime(date) };
  }
  if (typeof body?.assignedSlotAt === "string" || input.length > 120) return null;
  return input ? { assignedSlotAt: null, assignedDateTime: input } : null;
}

function normalizeLegacyAppointmentStatus(appointment) {
  if (appointment.status === "No-Show / Follow-up Needed") {
    return { ...appointment, status: "Did Not Visit" };
  }
  return appointment;
}

app.get("/api/health", async (_request, response) => {
  try {
    await connectToDatabase();
    await mongoose.connection.db.command({ ping: 1 });
    response.json({
      ok: true,
      status: "healthy",
      smtpConfigured: isTitanSmtpConfigured(),
    });
  } catch (error) {
    logFailure("MongoDB health check failed:", error);
    response.status(503).json({
      ok: false,
      status: "unhealthy",
      smtpConfigured: isTitanSmtpConfigured(),
    });
  }
});

app.post("/api/contact", contactLimit, async (request, response) => {
  const name = typeof request.body?.name === "string" ? request.body.name.trim() : "";
  const phone = typeof request.body?.phone === "string" ? request.body.phone.trim() : "";
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const subject = typeof request.body?.subject === "string" ? request.body.subject.trim() : "";
  const message = typeof request.body?.message === "string" ? request.body.message.trim() : "";
  const clinicId = typeof request.body?.clinicId === "string" ? request.body.clinicId.trim() : "";
  if (name.length < 2 || name.length > 100 || subject.length < 2 || subject.length > 150 || message.length < 10 || message.length > 3000) {
    response.status(400).json({ message: "Enter a valid name, subject, and message." });
    return;
  }
  if (phone && !/^(?:\+91[\s-]?)?[6-9]\d{9}$/.test(phone)) {
    response.status(400).json({ message: "Enter a valid 10-digit Indian mobile number." });
    return;
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    response.status(400).json({ message: "Enter a valid email address." });
    return;
  }
  if (clinicId && clinicId !== "primary" && !mongoose.isValidObjectId(clinicId)) {
    response.status(400).json({ message: "Choose a valid clinic location." });
    return;
  }
  try {
    await connectToDatabase();
    const clinics = await ensureClinicLocations();
    const clinic = clinicId && clinicId !== "primary"
      ? await ClinicLocation.findById(clinicId).lean()
      : clinics.find((item) => item.isPrimary) || clinics[0];
    if (!clinic) {
      response.status(400).json({ message: "Choose an available clinic location." });
      return;
    }
    const result = await sendClinicContactEmail({ name, phone, email, subject, message, clinic });
    response.json({
      success: true,
      message: "Your inquiry was received.",
      clinicEmailNotification: result.sent ? "sent" : "failed",
    });
  } catch (error) {
    logFailure("Clinic contact inquiry failed:", error);
    response.status(503).json({ message: "Your inquiry could not be sent. Please call the clinic." });
  }
});

app.post(["/api/admin/send-email", "/api/doctor/send-email"], adminAttemptLimit, requireAdmin, async (request, response) => {
  const patientEmail = typeof request.body?.patientEmail === "string" ? request.body.patientEmail.trim().toLowerCase() : "";
  const patientName = typeof request.body?.patientName === "string" ? request.body.patientName.trim() : "";
  const subject = typeof request.body?.subject === "string" ? request.body.subject.trim() : "";
  const message = typeof request.body?.message === "string" ? request.body.message.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(patientEmail) || subject.length < 2 || subject.length > 150 || message.length < 2 || message.length > 5000) {
    response.status(400).json({ message: "Enter a valid patient email, subject, and message." });
    return;
  }
  const result = await sendDoctorToPatientEmail({ patientEmail, patientName, subject, message });
  response.json({
    success: result.sent,
    message: result.sent ? "Email sent to the patient." : "The email could not be sent because the Titan SMTP service is unavailable.",
  });
});

app.get(["/api/appointments/challenge", "/api/verification", "/api/captcha"], challengeLimit, async (_request, response) => {
  const left = Math.floor(Math.random() * 9) + 2;
  const right = Math.floor(Math.random() * 8) + 2;
  try {
    await connectToDatabase();
    const challenge = await AppointmentChallenge.create({
      answerHash: hash(String(left + right)),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    response.json({ challengeId: challenge.id, question: `What is ${left} + ${right}?` });
  } catch (error) {
    logFailure("Appointment verification could not be created:", error);
    response.status(503).json({ message: "Booking verification is temporarily unavailable." });
  }
});

app.post("/api/appointments", bookingLimit, async (request, response) => {
  if (typeof request.body?.website !== "string" || request.body.website.trim()) {
    response.status(400).json({ message: "We couldn't verify this request. Reload the form and try again." });
    return;
  }
  const challengeId = typeof request.body?.challengeId === "string" ? request.body.challengeId : "";
  const challengeAnswer = typeof request.body?.challengeAnswer === "string"
    ? request.body.challengeAnswer.trim()
    : "";
  if (!mongoose.isValidObjectId(challengeId) || !/^\d{1,2}$/.test(challengeAnswer)) {
    response.status(400).json({ message: "Complete the quick verification question before booking." });
    return;
  }
  const validation = validateAppointment(request.body);
  if (validation.error) {
    response.status(400).json({ message: validation.error });
    return;
  }
  if (
    validation.value.clinicId &&
    validation.value.clinicId !== "primary" &&
    !mongoose.isValidObjectId(validation.value.clinicId)
  ) {
    response.status(400).json({ message: "Choose an available clinic location." });
    return;
  }

  try {
    await connectToDatabase();
    const challenge = await AppointmentChallenge.findByIdAndDelete(challengeId);
    if (!challenge || challenge.expiresAt <= new Date() || !matchesHash(hash(challengeAnswer), challenge.answerHash)) {
      response.status(400).json({ message: "The verification answer was incorrect or expired. Please try again." });
      return;
    }

    if (!(await Treatment.exists({ name: validation.value.service, published: true }))) {
      response.status(400).json({ message: "Choose an available treatment from the current clinic catalog." });
      return;
    }
    const clinics = await ensureClinicLocations();
    const selectedClinic = validation.value.clinicId && validation.value.clinicId !== "primary"
      ? await ClinicLocation.findById(validation.value.clinicId).lean()
      : clinics.find((clinic) => clinic.isPrimary) || clinics[0];
    if (!selectedClinic) {
      response.status(400).json({ message: "Choose an available clinic location." });
      return;
    }

    const activeSince = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const activeStatuses = ["Pending Doctor Slot", "Confirmed", "Rescheduled"];
    const [phoneBookings, emailBookings, duplicate] = await Promise.all([
      Appointment.countDocuments({ phone: validation.value.phone, status: { $in: activeStatuses }, createdAt: { $gte: activeSince } }),
      validation.value.email
        ? Appointment.countDocuments({ email: validation.value.email, status: { $in: activeStatuses }, createdAt: { $gte: activeSince } })
        : 0,
      Appointment.exists({
        phone: validation.value.phone,
        service: validation.value.service,
        preferredDate: validation.value.preferredDate,
        status: { $ne: "Cancelled" },
      }),
    ]);
    if (phoneBookings >= 2 || emailBookings >= 2) {
      response.status(429).json({ message: "Only two active appointment requests per mobile number or email are allowed within 24 hours. Please call the clinic if you need help." });
      return;
    }
    if (duplicate) {
      response.status(409).json({ message: "An appointment request for this treatment and date already exists for this mobile number." });
      return;
    }

    const dedupeKey = hash([
      validation.value.phone,
      validation.value.service.toLowerCase(),
      validation.value.preferredDate,
    ].join("|"));
    const appointment = await Appointment.create({
      ...validation.value,
      clinicId: String(selectedClinic._id),
      clinicBranchName: selectedClinic.branchName,
      clinicAddressLine1: selectedClinic.addressLine1,
      clinicAddressLine2: selectedClinic.addressLine2,
      clinicPhone: selectedClinic.phoneDisplay,
      clinicWhatsAppNumber: selectedClinic.whatsappNumber,
      clinicEmail: selectedClinic.clinicEmail,
      clinicPlusCode: selectedClinic.plusCode,
      dedupeKey,
      eToken: await createEToken(),
    });

    let emailNotification = "sent";
    try {
      await sendClinicAppointmentEmail(appointment);
    } catch (error) {
      emailNotification = "failed";
      logFailure("Clinic appointment email failed:", error);
    }

    response.status(201).json({
      appointment: Object.fromEntries(
        Object.entries(appointment.toObject()).filter(([key]) => key !== "dedupeKey"),
      ),
      emailNotification,
    });
  } catch (error) {
    if (error?.code === 11000) {
      response.status(409).json({ message: "An appointment request for this treatment and date already exists." });
      return;
    }
    logFailure("Appointment request could not be saved:", error);
    response.status(503).json({
      message: "We couldn't save your request right now. Please try again or call the clinic.",
    });
  }
});

app.get("/api/appointments/track/:identifier", trackingLimit, async (request, response) => {
  const identifier = request.params.identifier.trim();
  if (identifier.length < 8 || identifier.length > 40) {
    response.status(400).json({ message: "Enter a valid E-Token or Indian phone number." });
    return;
  }
  try {
    await connectToDatabase();
    const query = normalizeTrackingIdentifier(identifier);
    const appointment = await Appointment.findOne(query)
      .select("eToken service status preferredDate preferredSlot assignedDateTime assignedSlotAt rescheduleReason")
      .sort({ createdAt: -1 })
      .lean();
    if (!appointment) {
      response.status(404).json({ message: "No appointment request matched that E-Token or phone number." });
      return;
    }
    response.json(normalizeLegacyAppointmentStatus(appointment));
  } catch (error) {
    logFailure("Appointment status lookup failed:", error);
    response.status(503).json({ message: "Appointment tracking is temporarily unavailable." });
  }
});

app.get("/api/doctor/appointments", adminAttemptLimit, requireAuth, async (_request, response) => {
  try {
    await connectToDatabase();
    const today = getClinicDateKey();
    const dayStart = new Date(`${today}T00:00:00+05:30`);
    const nextDay = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const documents = await Appointment.find({
      $or: [
        { preferredDate: today },
        { assignedSlotAt: { $gte: dayStart, $lt: nextDay } },
        { assignedDateTime: { $regex: `^${today}` } },
      ],
      status: { $nin: ["Cancelled"] },
    }).sort({ assignedSlotAt: 1, preferredDate: 1, createdAt: 1 }).limit(300).lean();
    const appointments = documents.flatMap((raw) => {
      const appointment = normalizeLegacyAppointmentStatus(raw);
      const visitStatus = ["Pending", "Pending Doctor Slot"].includes(appointment.status)
        ? "Pending"
        : ["Confirmed", "Rescheduled"].includes(appointment.status)
          ? "Confirmed"
          : appointment.status === "Completed"
            ? "Visited/Completed"
            : ["Follow-up Needed", "Did Not Visit"].includes(appointment.status)
              ? appointment.status
              : null;
      if (!visitStatus) return [];
      return [{
        eToken: appointment.eToken,
        patientName: appointment.patientName,
        age: appointment.age,
        treatment: appointment.service,
        assignedSlotAt: appointment.assignedSlotAt ?? null,
        assignedDateTime: appointment.assignedDateTime ?? "",
        visitType: appointment.visitType ?? "New Patient",
        priority: appointment.priority ?? "Normal",
        visitStatus,
      }];
    });
    response.json({ appointments });
  } catch (error) {
    logFailure("Read-only doctor queue failed:", error);
    response.status(503).json({ message: "Today's reception queue is temporarily unavailable." });
  }
});

app.get("/api/admin/appointments", adminAttemptLimit, requireAdmin, async (request, response) => {
  const { status, date, search } = request.query;
  if (status && status !== "All" && !statuses.has(status)) {
    response.status(400).json({ message: "Choose a valid appointment status." });
    return;
  }
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    response.status(400).json({ message: "Choose a valid preferred date." });
    return;
  }
  if (search && (typeof search !== "string" || search.length > 100)) {
    response.status(400).json({ message: "Search text must be 100 characters or fewer." });
    return;
  }
  try {
    await connectToDatabase();
    const filter = {};
    if (status && status !== "All") {
      filter.status = status === "Did Not Visit"
        ? { $in: ["Did Not Visit", "No-Show / Follow-up Needed"] }
        : status;
    }
    if (date) filter.preferredDate = date;
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { eToken: { $regex: escaped, $options: "i" } },
        { patientName: { $regex: escaped, $options: "i" } },
        { phone: { $regex: escaped, $options: "i" } },
        { preferredDate: { $regex: escaped, $options: "i" } },
      ];
    }
    const appointmentDocuments = await Appointment.find(filter)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    const appointments = appointmentDocuments.map((rawAppointment) => {
      const appointment = normalizeLegacyAppointmentStatus(rawAppointment);
      return {
      ...appointment,
      assignedDateTime: appointment.assignedDateTime ?? "",
      assignedSlotAt: appointment.assignedSlotAt ?? null,
      doctorRemarks: appointment.doctorRemarks ?? "",
      rescheduleReason: appointment.rescheduleReason ?? "",
      priority: appointment.priority ?? "Normal",
      visitType: appointment.visitType ?? "New Patient",
      };
    });
    response.json({ appointments });
  } catch (error) {
    logFailure("Doctor appointment list failed:", error);
    response.status(503).json({ message: "The doctor dashboard is temporarily unavailable." });
  }
});

app.get("/api/admin/summary", adminAttemptLimit, requireAdmin, async (_request, response) => {
  try {
    await connectToDatabase();
    const today = getClinicDateKey();
    const [pendingETokens, confirmedToday, publishedCases, publishedBlogs] = await Promise.all([
      Appointment.countDocuments({ status: "Pending Doctor Slot" }),
      Appointment.countDocuments({ status: "Confirmed", confirmedDate: today }),
      ClinicalCase.countDocuments({ published: true, patientConsent: true }),
      BlogPost.countDocuments(),
    ]);
    response.json({ pendingETokens, confirmedToday, publishedCases, publishedBlogs });
  } catch (error) {
    logFailure("Doctor dashboard summary failed:", error);
    response.status(503).json({ message: "Dashboard counters are temporarily unavailable." });
  }
});

app.patch("/api/admin/appointments/:id/confirm", adminAttemptLimit, requireAdmin, async (request, response) => {
  const assignedSlot = getAssignedSlotFromRequest(request.body);
  const doctorRemarks =
    typeof request.body?.doctorRemarks === "string"
      ? request.body.doctorRemarks.trim()
      : "";
  if (!assignedSlot || doctorRemarks.length > 1000) {
    response.status(400).json({ message: "Choose an exact appointment date and time and enter valid optional remarks." });
    return;
  }
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({ message: "Invalid appointment id." });
    return;
  }

  try {
    await connectToDatabase();
    const appointment = await Appointment.findByIdAndUpdate(
      request.params.id,
      { $set: {
        ...assignedSlot,
        doctorRemarks,
        status: "Confirmed",
        missedAlertSent: false,
        confirmedDate: getClinicDateKey(),
      }, $inc: { calendarSequence: 1 } },
      { new: true, runValidators: true },
    );
    if (!appointment) {
      response.status(404).json({ message: "Appointment was not found." });
      return;
    }

    const googleEventId = await syncAppointmentToGoogleCalendar(appointment);
    if (googleEventId && googleEventId !== appointment.googleEventId) {
      appointment.googleEventId = googleEventId;
      await appointment.save();
    }

    let patientEmailNotification = "not_requested";
    if (appointment.email) {
      try {
        patientEmailNotification = await sendPatientConfirmationEmail(appointment) ? "sent" : "failed";
      } catch (error) {
        patientEmailNotification = "failed";
        logFailure("Patient confirmation email failed:", error);
      }
    }
    response.json({ appointment: appointment.toObject(), patientEmailNotification });
  } catch (error) {
    logFailure("Appointment confirmation failed:", error);
    response.status(503).json({ message: "The appointment could not be updated." });
  }
});

app.patch("/api/admin/appointments/:id/status", adminAttemptLimit, requireAdmin, async (request, response) => {
  const requestedStatus = request.body?.status;
  const status = requestedStatus === "No-Show / Follow-up Needed" ? "Did Not Visit" : requestedStatus;
  const { notifyPatient } = request.body ?? {};
  const doctorRemarks = typeof request.body?.doctorRemarks === "string"
    ? request.body.doctorRemarks.trim()
    : "";
  const assignedSlot = status === "Follow-up Needed" ? getAssignedSlotFromRequest(request.body) : null;
  if (
    !["Completed", "Cancelled", "Did Not Visit", "Follow-up Needed"].includes(status) ||
    doctorRemarks.length > 1000 ||
    (status === "Follow-up Needed" && !assignedSlot?.assignedSlotAt)
  ) {
    response.status(400).json({ message: "Choose a valid status update." });
    return;
  }
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({ message: "Invalid appointment id." });
    return;
  }
  try {
    await connectToDatabase();
    const update = {
      status,
      doctorRemarks,
      ...(status === "Follow-up Needed" ? { ...assignedSlot, missedAlertSent: false } : {}),
      ...(["Confirmed", "Rescheduled"].includes(status) ? { missedAlertSent: false } : {}),
    };
    const appointment = await Appointment.findByIdAndUpdate(
      request.params.id,
      {
        $set: update,
        ...(status === "Cancelled" ? { $unset: { dedupeKey: 1 } } : {}),
        ...(["Cancelled", "Follow-up Needed"].includes(status) ? { $inc: { calendarSequence: 1 } } : {}),
      },
      { new: true, runValidators: true },
    );
    if (!appointment) {
      response.status(404).json({ message: "Appointment was not found." });
      return;
    }
    let missedVisitEmailNotification = "not_requested";
    if (status === "Cancelled" || status === "Did Not Visit") {
      await syncAppointmentToGoogleCalendar(appointment, "delete");
      if (appointment.googleEventId) {
        appointment.googleEventId = "";
        await appointment.save();
      }
    } else if (status === "Completed" || status === "Follow-up Needed") {
      const googleEventId = await syncAppointmentToGoogleCalendar(appointment);
      if (googleEventId && googleEventId !== appointment.googleEventId) {
        appointment.googleEventId = googleEventId;
        await appointment.save();
      }
    }
    let patientEmailNotification = "not_requested";
    if (status === "Did Not Visit") {
      const alertClaim = await Appointment.findOneAndUpdate(
        { _id: appointment._id, missedAlertSent: { $ne: true } },
        { $set: { missedAlertSent: true } },
        { new: true },
      );
      if (alertClaim?.email) {
        try {
          const sent = await sendPatientMissedVisitEmail(alertClaim);
          patientEmailNotification = sent ? "sent" : "failed";
          missedVisitEmailNotification = sent ? "sent" : "failed";
        } catch (error) {
          patientEmailNotification = "failed";
          missedVisitEmailNotification = "failed";
          logFailure("Patient missed-visit email failed:", error);
        }
      } else if (alertClaim) {
        missedVisitEmailNotification = "no_email";
      } else {
        missedVisitEmailNotification = "already_sent";
      }
    } else if (appointment.email && (status === "Completed" || status === "Follow-up Needed" || notifyPatient === true)) {
      try {
        const sent = status === "Completed"
          ? await sendPatientCompletionEmail(appointment)
          : status === "Follow-up Needed"
            ? await sendPatientFollowUpEmail(appointment)
            : await sendPatientStatusEmail(appointment);
        patientEmailNotification = sent ? "sent" : "failed";
      } catch (error) {
        patientEmailNotification = "failed";
        logFailure("Patient status email failed:", error);
      }
    }
    response.json({ appointment: appointment.toObject(), patientEmailNotification, missedVisitEmailNotification });
  } catch (error) {
    logFailure("Appointment status update failed:", error);
    response.status(503).json({ message: "The appointment status could not be updated." });
  }
});

app.patch("/api/admin/appointments/:id/reschedule", adminAttemptLimit, requireAdmin, async (request, response) => {
  const assignedSlot = getAssignedSlotFromRequest(request.body);
  const reason = typeof request.body?.reason === "string" ? request.body.reason.trim() : "";
  const doctorRemarks = typeof request.body?.doctorRemarks === "string" ? request.body.doctorRemarks.trim() : "";
  if (!assignedSlot || !reason || reason.length > 500 || doctorRemarks.length > 1000) {
    response.status(400).json({ message: "Enter the new date and time, reschedule reason, and valid remarks." });
    return;
  }
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({ message: "Invalid appointment id." });
    return;
  }
  try {
    await connectToDatabase();
    const appointment = await Appointment.findByIdAndUpdate(
      request.params.id,
      { $set: {
        ...assignedSlot,
        rescheduleReason: reason,
        doctorRemarks,
        status: "Rescheduled",
        missedAlertSent: false,
      }, $inc: { calendarSequence: 1 } },
      { new: true, runValidators: true },
    );
    if (!appointment) {
      response.status(404).json({ message: "Appointment was not found." });
      return;
    }
    const googleEventId = await syncAppointmentToGoogleCalendar(appointment);
    if (googleEventId && googleEventId !== appointment.googleEventId) {
      appointment.googleEventId = googleEventId;
      await appointment.save();
    }
    let patientEmailNotification = "not_requested";
    if (appointment.email) {
      try {
        patientEmailNotification = await sendPatientRescheduleEmail(appointment) ? "sent" : "failed";
      } catch (error) {
        patientEmailNotification = "failed";
        logFailure("Patient reschedule email failed:", error);
      }
    }
    response.json({ appointment: appointment.toObject(), patientEmailNotification });
  } catch (error) {
    logFailure("Appointment reschedule failed:", error);
    response.status(503).json({ message: "The appointment could not be rescheduled." });
  }
});

app.patch("/api/admin/appointments/:id/metadata", adminAttemptLimit, requireAdmin, async (request, response) => {
  const { priority, visitType } = request.body ?? {};
  if (!["Normal", "Emergency"].includes(priority) || !["New Patient", "Follow-Up"].includes(visitType)) {
    response.status(400).json({ message: "Choose a valid priority and visit type." });
    return;
  }
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({ message: "Invalid appointment id." });
    return;
  }
  try {
    await connectToDatabase();
    const appointment = await Appointment.findByIdAndUpdate(
      request.params.id,
      { priority, visitType },
      { new: true, runValidators: true },
    ).lean();
    if (!appointment) {
      response.status(404).json({ message: "Appointment was not found." });
      return;
    }
    response.json({ appointment });
  } catch (error) {
    logFailure("Appointment metadata update failed:", error);
    response.status(503).json({ message: "Appointment details could not be updated." });
  }
});

app.delete("/api/admin/appointments/:id", adminAttemptLimit, requireAdmin, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({ message: "Invalid appointment id." });
    return;
  }
  try {
    await connectToDatabase();
    const appointment = await Appointment.findById(request.params.id);
    if (!appointment) {
      response.status(404).json({ message: "Appointment was not found." });
      return;
    }
    await syncAppointmentToGoogleCalendar(appointment, "delete");
    await appointment.deleteOne();
    response.status(204).end();
  } catch (error) {
    logFailure("Appointment deletion failed:", error);
    response.status(503).json({ message: "The appointment could not be removed." });
  }
});

app.post(
  "/api/admin/videos",
  adminAttemptLimit,
  requireAdmin,
  (request, response, next) => {
    if (!["video/mp4", "video/webm"].includes(request.get("content-type"))) {
      response.status(415).json({ message: "Upload an MP4 or WebM video." });
      return;
    }
    next();
  },
  express.raw({ type: ["video/mp4", "video/webm"], limit: "15mb" }),
  async (request, response) => {
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
      response.status(400).json({ message: "Choose a non-empty MP4 or WebM video." });
      return;
    }
    const extension = request.get("content-type") === "video/mp4" ? "mp4" : "webm";
    const fileName = `${randomUUID()}.${extension}`;
    try {
      await mkdir(videoDirectory, { recursive: true });
      await writeFile(path.join(videoDirectory, fileName), request.body, { flag: "wx" });
      response.status(201).json({ videoUrl: `/media/videos/${fileName}` });
    } catch (error) {
      logFailure("Clinic video upload failed:", error);
      response.status(503).json({ message: "The video could not be stored. Please try again." });
    }
  },
);

app.post(
  "/api/doctor/upload-treatment-image",
  adminAttemptLimit,
  requireAdmin,
  (request, response, next) => {
    const contentType = normalizeImageMimeType(request.get("content-type"));
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
      response.status(415).json({ message: "Upload a JPEG, PNG, or WebP image." });
      return;
    }
    request.treatmentImageMimeType = contentType;
    next();
  },
  express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "2mb" }),
  async (request, response) => {
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
      response.status(400).json({ message: "Choose a non-empty treatment image." });
      return;
    }
    const contentType = request.treatmentImageMimeType;
    if (
      request.body.length > MAX_TREATMENT_IMAGE_BYTES ||
      !hasSupportedImageSignature(request.body, contentType)
    ) {
      response.status(400).json({ message: "The image file is invalid or exceeds the 2 MB limit." });
      return;
    }
    const url = `data:${contentType};base64,${request.body.toString("base64")}`;
    response.status(201).json({ url });
  },
);

app.use("/api", portalAuthRouter);
app.use("/api", catalogRouter);
app.use("/api", cmsRouter);
app.use("/media/videos", express.static(videoDirectory, {
  fallthrough: true,
  index: false,
  maxAge: "1d",
  immutable: true,
}));
app.use("/uploads/treatments", express.static(treatmentImageDirectory, {
  fallthrough: true,
  index: false,
  maxAge: "1d",
}));

app.use((error, request, response, next) => {
  if (request.path === "/api/admin/videos" && error?.type === "entity.too.large") {
    response.status(413).type("application/json").json({ message: "Videos must be 15 MB or smaller." });
    return;
  }
  if (request.path === "/api/doctor/upload-treatment-image" && error?.type === "entity.too.large") {
    response.status(413).type("application/json").json({ message: "Treatment images must be 2 MB or smaller." });
    return;
  }
  if (request.path === "/api" || request.path.startsWith("/api/")) {
    logFailure("API request failed:", error);
    response.status(500).type("application/json").json({ message: "The service could not complete this request." });
    return;
  }
  next(error);
});

app.use("/api", (_request, response) => {
  response.status(404).type("application/json").json({
    error: "API endpoint not found",
    message: "API endpoint not found",
  });
});

const distDirectory = path.join(projectRoot, "dist");
if (process.env.NODE_ENV === "production" && existsSync(path.join(distDirectory, "index.html"))) {
  app.use(express.static(distDirectory, { index: false }));
  app.get("*", (request, response, next) => {
    if (request.path === "/api" || request.path.startsWith("/api/")) {
      next();
      return;
    }
    response.sendFile(path.join(distDirectory, "index.html"));
  });
}

export default app;

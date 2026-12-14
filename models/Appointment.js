import mongoose from "mongoose";

const appointmentStatuses = [
  "Pending Doctor Slot",
  "Confirmed",
  "Rescheduled",
  "Completed",
  "Cancelled",
  "Did Not Visit",
  "Follow-up Needed",
];

const preferredSlots = ["Morning", "Afternoon", "Evening"];

const appointmentSchema = new mongoose.Schema(
  {
    eToken: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    patientName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    phone: {
      type: String,
      required: true,
      match: /^\+91[6-9]\d{9}$/,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
      maxlength: 254,
      match: [/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address."],
    },
    age: {
      type: Number,
      min: 0,
      max: 120,
    },
    service: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    clinicId: { type: String, trim: true, default: "" },
    clinicBranchName: { type: String, trim: true, default: "", maxlength: 160 },
    clinicAddressLine1: { type: String, trim: true, default: "", maxlength: 200 },
    clinicAddressLine2: { type: String, trim: true, default: "", maxlength: 200 },
    clinicPhone: { type: String, trim: true, default: "", maxlength: 24 },
    clinicWhatsAppNumber: { type: String, trim: true, default: "", maxlength: 15 },
    clinicEmail: { type: String, trim: true, lowercase: true, default: "", maxlength: 254 },
    clinicPlusCode: { type: String, trim: true, default: "", maxlength: 120 },
    dedupeKey: { type: String, select: false, sparse: true, unique: true },
    priority: { type: String, enum: ["Normal", "Emergency"], default: "Normal" },
    visitType: { type: String, enum: ["New Patient", "Follow-Up"], default: "New Patient" },
    rescheduleReason: { type: String, trim: true, default: "", maxlength: 500 },
    symptomsNote: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    preferredDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    preferredSlot: {
      type: String,
      required: true,
      enum: preferredSlots,
    },
    status: {
      type: String,
      enum: appointmentStatuses,
      default: "Pending Doctor Slot",
    },
    confirmedDate: {
      type: String,
      default: "",
      match: /^\d{0}$|^\d{8}$/,
    },
    assignedDateTime: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    assignedSlotAt: {
      type: Date,
      default: null,
    },
    missedAlertSent: {
      type: Boolean,
      default: false,
    },
    doctorRemarks: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    googleEventId: {
      type: String,
      trim: true,
      default: "",
      maxlength: 300,
    },
    calendarSequence: {
      type: Number,
      min: 0,
      default: 0,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false },
);

appointmentSchema.index({ createdAt: -1 });
appointmentSchema.index({ phone: 1 });
appointmentSchema.index({ status: 1, createdAt: -1 });

const Appointment =
  mongoose.models.Appointment || mongoose.model("Appointment", appointmentSchema);

export { appointmentStatuses, preferredSlots };
export default Appointment;

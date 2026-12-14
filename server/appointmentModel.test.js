import assert from "node:assert/strict";
import test from "node:test";
import Appointment, { appointmentStatuses } from "../models/Appointment.js";
import AppointmentChallenge from "../models/AppointmentChallenge.js";

test("appointment schema supports rescheduling, visit metadata, and permanent dedupe", () => {
  const appointment = new Appointment();
  assert.equal(appointment.priority, "Normal");
  assert.equal(appointment.visitType, "New Patient");
  assert.ok(appointmentStatuses.includes("Rescheduled"));
  assert.ok(appointmentStatuses.includes("Did Not Visit"));
  assert.ok(appointmentStatuses.includes("Follow-up Needed"));
  assert.ok(Appointment.schema.path("dedupeKey").options.unique);
  assert.ok(Appointment.schema.path("rescheduleReason"));
  assert.ok(Appointment.schema.path("clinicId"));
  assert.ok(Appointment.schema.path("clinicBranchName"));
  assert.equal(Appointment.schema.path("completedDate"), undefined);
  assert.equal(Appointment.schema.path("completionEmailSentAt"), undefined);
  assert.equal(Appointment.schema.path("completionEmailClaimedAt"), undefined);
});

test("booking challenges expire automatically", () => {
  assert.equal(AppointmentChallenge.schema.path("expiresAt").options.index.expires, 0);
});

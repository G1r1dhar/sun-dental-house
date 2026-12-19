import test from "node:test";
import assert from "node:assert/strict";
import {
  getClinicDateKey,
  getClinicDateString,
  normalizeTrackingIdentifier,
  validateAppointment,
} from "./validation.js";

const validAppointment = {
  patientName: "Ananya Rao",
  phone: "+919876543214",
  email: "ananya@example.com",
  age: 30,
  service: "Consultation",
  symptomsNote: "Sensitivity",
  preferredDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  preferredSlot: "Morning",
};

test("accepts valid appointment details and trims the patient's name", () => {
  const result = validateAppointment({ ...validAppointment, patientName: "  Ananya Rao  ", clinicId: "branch-id" });

  assert.equal(result.error, undefined);
  assert.equal(result.value.patientName, "Ananya Rao");
  assert.equal(result.value.email, "ananya@example.com");
  assert.equal(result.value.clinicId, "branch-id");
});

test("rejects malformed or past appointment dates", () => {
  assert.match(validateAppointment({ ...validAppointment, preferredDate: "2026-02-31" }).error, /date/i);
  assert.match(validateAppointment({ ...validAppointment, preferredDate: "2000-01-01" }).error, /date/i);
});

test("rejects invalid Indian phone numbers, ages, and preferred slots", () => {
  assert.match(validateAppointment({ ...validAppointment, phone: "+911234567890" }).error, /phone/i);
  assert.match(validateAppointment({ ...validAppointment, phone: "+919999999999" }).error, /phone/i);
  assert.match(validateAppointment({ ...validAppointment, phone: "+919876543210" }).error, /phone/i);
  assert.match(validateAppointment({ ...validAppointment, preferredSlot: "11:00 AM" }).error, /time/i);
  assert.match(validateAppointment({ ...validAppointment, age: 121 }).error, /age/i);
});

test("normalizes E-Token and phone tracking identifiers", () => {
  assert.deepEqual(normalizeTrackingIdentifier("sdh-20261127-001"), {
    eToken: "SDH-20261127-001",
  });
  assert.deepEqual(normalizeTrackingIdentifier("+91 98765 43210"), {
    phone: "+919876543210",
  });
});

test("uses the Asia/Kolkata date for daily token sequence keys", () => {
  assert.equal(getClinicDateKey(new Date("2026-11-27T20:00:00Z")), "20261128");
  assert.equal(getClinicDateString(new Date("2026-11-27T20:00:00Z")), "2026-11-28");
});

test("rejects missing and malformed requests", () => {
  assert.match(validateAppointment(null).error, /valid appointment/i);
  assert.match(validateAppointment({ ...validAppointment, patientName: " " }).error, /name/i);
});

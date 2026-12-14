import test from "node:test";
import assert from "node:assert/strict";
import { buildAppointmentIcs, getAppointmentCalendarRange, parseISTDateTime } from "./calendar.js";

test("parses structured appointment times as India Standard Time and creates 30-minute slots", () => {
  const assignedSlotAt = parseISTDateTime("2026-12-12T10:30");
  assert.equal(assignedSlotAt.toISOString(), "2026-12-12T05:00:00.000Z");

  const range = getAppointmentCalendarRange({
    eToken: "SDH-20261212-001",
    assignedSlotAt,
  });
  assert.equal(range.start.toISOString(), "2026-12-12T05:00:00.000Z");
  assert.equal(range.end.toISOString(), "2026-12-12T05:30:00.000Z");
});

test("calendar invitation has the IST event details and both reminder alarms", () => {
  const invite = buildAppointmentIcs({
    eToken: "SDH-20261212-001",
    patientName: "Test Patient",
    service: "Root Canal",
    assignedSlotAt: new Date("2026-12-12T05:00:00.000Z"),
  });

  test("calendar invitation uses the selected clinic branch details", () => {
    const invite = buildAppointmentIcs({
      eToken: "SDH-20261212-002",
      patientName: "Test Patient",
      service: "Consultation",
      assignedSlotAt: new Date("2026-12-12T05:00:00.000Z"),
    }, "REQUEST", 0, {
      branchName: "Sun Dental House – Visakhapatnam",
      addressLine1: "Beach Road",
      addressLine2: "Visakhapatnam, Andhra Pradesh",
      phoneDisplay: "+91 98765 43214",
      plusCode: "Waltair Uplands",
    });
    assert.match(invite, /Visakhapatnam/);
    assert.match(invite, /Beach Road/);
    assert.match(invite, /98765 43214/);
  });
  assert.match(invite, /METHOD:REQUEST/);
  assert.match(invite, /Asia\/Kolkata/);
  assert.match(invite, /Dr\. Diwakar Rao Pathangay/);
  assert.equal((invite.match(/BEGIN:VALARM/g) || []).length, 2);
});

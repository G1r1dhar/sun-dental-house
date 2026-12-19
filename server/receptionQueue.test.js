import assert from "node:assert/strict";
import test from "node:test";
import app from "./app.js";
import {
  buildReceptionQueueDateQuery,
  safeQueueErrorDetails,
  toReceptionQueueItem,
} from "./receptionQueue.js";

test("queue date query uses the IST calendar day and a valid inclusive-exclusive range", () => {
  const beforeMidnight = buildReceptionQueueDateQuery(new Date("2026-12-18T18:29:59.999Z"));
  const afterMidnight = buildReceptionQueueDateQuery(new Date("2026-12-18T18:30:00.000Z"));

  assert.equal(beforeMidnight.$or[0].preferredDate, "2026-12-18");
  assert.equal(afterMidnight.$or[0].preferredDate, "2026-12-19");
  assert.equal(afterMidnight.$or[1].assignedSlotAt.$gte.toISOString(), "2026-12-18T18:30:00.000Z");
  assert.equal(afterMidnight.$or[1].assignedSlotAt.$lt.toISOString(), "2026-12-19T18:30:00.000Z");
  assert.match(afterMidnight.$or[2].assignedDateTime.$regex, /2026-12-19/);
  assert.equal(afterMidnight.$or[3].assignedDateTime.$in[0], "");
});

test("reception queue items contain only the E-token, status, and approximate time", () => {
  const item = toReceptionQueueItem({
    eToken: "SDH-20261219-001",
    patientName: "Private Patient",
    age: 42,
    phone: "+919876543210",
    email: "private@example.com",
    symptomsNote: "Private clinical note",
    service: "Root Canal",
    visitType: "New Patient",
    priority: "Emergency",
    status: "Confirmed",
    assignedSlotAt: new Date("2026-12-19T04:30:00.000Z"),
  });

  assert.deepEqual(Object.keys(item).sort(), ["approximateTime", "eToken", "visitStatus"]);
  assert.equal(item.eToken, "SDH-20261219-001");
  assert.equal(item.visitStatus, "Confirmed");
  assert.match(item.approximateTime, /10:00\s*am/i);
});

test("queue diagnostics report safe error details without credentials", () => {
  const error = Object.assign(
    new Error("Cannot connect to mongodb+srv://user:password@cluster.example/db; JWT_SECRET=private"),
    { code: "ETIMEDOUT", status: 503 },
  );
  const details = safeQueueErrorDetails(error);

  assert.equal(details.status, 503);
  assert.equal(details.code, "ETIMEDOUT");
  assert.doesNotMatch(details.message, /user:password|private/);
  assert.match(details.message, /REDACTED_MONGODB_URI/);
  assert.match(details.message, /JWT_SECRET=\[REDACTED\]/);
});

test("queue statuses map to sections and cancelled visits are omitted", () => {
  assert.equal(toReceptionQueueItem({ status: "Pending Doctor Slot" }).visitStatus, "Pending");
  assert.equal(toReceptionQueueItem({ status: "Completed" }).visitStatus, "Visited/Completed");
  assert.equal(toReceptionQueueItem({ status: "No-Show / Follow-up Needed" }).visitStatus, "Did Not Visit");
  assert.equal(toReceptionQueueItem({ status: "Cancelled" }), null);
});

test("reception queue endpoint is uncached and requires a portal session", async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise((resolve) => server.once("listening", resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/doctor/appointments`);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

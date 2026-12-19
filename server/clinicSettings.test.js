import assert from "node:assert/strict";
import test from "node:test";
import app from "./app.js";
import ClinicLocation from "../models/ClinicLocation.js";
import { deduplicateClinicLocations } from "./clinicSettings.js";

const mainClinic = {
  _id: "main",
  branchName: "Sun Dental House – Vizianagaram (Main Clinic)",
  cityLabel: "Vizianagaram",
  isPrimary: false,
  addressLine1: "Jidduvari Veedhi",
  addressLine2: "Vizianagaram",
  timingsDays: "Monday – Sunday",
  timingsHours: "9:30 AM – 9:00 PM",
  statusBadge: "Open daily",
  phoneDisplay: "+91 86868 14004",
  whatsappNumber: "918686814004",
  clinicEmail: "contact@sundentalhouse.co.in",
  plusCode: "4C67+9R",
  googleMapsUrl: "https://www.google.com/maps/search/?api=1",
  mapEmbedUrl: "",
  displayOrder: 0,
};

test("clinic deduplication retains the primary record and removes exact duplicates only", () => {
  const duplicate = { ...mainClinic, _id: "duplicate", isPrimary: true, displayOrder: 1 };
  const separateContact = { ...mainClinic, _id: "separate", phoneDisplay: "+91 98765 43210" };
  const result = deduplicateClinicLocations([mainClinic, duplicate, separateContact]);

  assert.deepEqual(result.clinics.map((clinic) => clinic._id).sort(), ["duplicate", "separate"]);
  assert.deepEqual(result.duplicateIds, ["main"]);
});

test("clinic seed key has a unique sparse index for cross-instance seeding", () => {
  const seedIndex = ClinicLocation.schema.indexes().find(([fields]) => fields.seedKey === 1);
  assert.ok(seedIndex);
  assert.equal(seedIndex[1].unique, true);
  assert.equal(seedIndex[1].sparse, true);
});

test("API responses explicitly disable caching", async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise((resolve) => server.once("listening", resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/cache-control-probe`);
  assert.equal(response.status, 404);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(response.headers.get("pragma"), "no-cache");
});

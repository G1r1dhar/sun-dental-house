import assert from "node:assert/strict";
import test from "node:test";
import PortalUser from "../models/PortalUser.js";
import {
  blockStaffViewerAppointmentWrite,
  hashPassword,
  requireAuth,
  requireReceptionQueueRole,
  requireRootAdmin,
  verifyPassword,
} from "./adminAuth.js";

function responseRecorder() {
  let statusCode = 200;
  let body;
  return {
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      body = value;
    },
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
  };
}

test("portal users have role-scoped accounts and private credential fields", () => {
  const user = new PortalUser({
    name: "Reception",
    email: "RECEPTION@example.com",
    role: "STAFF_VIEWER",
    passwordHash: "bcrypt-hash",
  });
  assert.equal(user.email, "reception@example.com");
  assert.equal(user.isActive, true);
  assert.equal(user.otpAttempts, 0);
  assert.equal(PortalUser.schema.path("passwordHash").options.select, false);
  assert.equal(PortalUser.schema.path("otpHash").options.select, false);
  assert.ok(PortalUser.schema.path("pendingAdminEmail"));
  assert.ok(PortalUser.schema.path("pendingAdminEmailOtpHash"));
  assert.ok(user.validateSync() === undefined);
  const invalid = new PortalUser({ name: "Invalid", email: "invalid@example.com", role: "OWNER", passwordHash: "x" });
  assert.ok(invalid.validateSync());
});

test("portal password hashes verify only the matching password", async () => {
  const encoded = await hashPassword("test-password");
  assert.notEqual(encoded, "test-password");
  assert.equal(await verifyPassword("test-password", encoded), true);
  assert.equal(await verifyPassword("wrong-password", encoded), false);
});

test("portal and root-admin guards reject requests without a bearer token", async () => {
  for (const guard of [requireAuth, requireRootAdmin]) {
    let statusCode = 0;
    let result;
    const response = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(value) {
        result = value;
      },
    };
    await guard({ get: () => "" }, response, () => {
      throw new Error("Unauthenticated request must not continue.");
    });
    assert.equal(statusCode, 401);
    assert.match(result.message, /sign in/i);
  }
});

test("reception queue reads are limited to root admins and view-only staff", () => {
  for (const role of ["ROOT_ADMIN", "STAFF_VIEWER"]) {
    let continued = false;
    const response = responseRecorder();
    requireReceptionQueueRole({ user: { role } }, response, () => { continued = true; });
    assert.equal(continued, true);
  }
  const response = responseRecorder();
  requireReceptionQueueRole({ user: { role: "UNKNOWN" } }, response, () => {
    throw new Error("Unrecognized roles must not read the reception queue.");
  });
  assert.equal(response.statusCode, 403);
});

test("view-only staff cannot mutate appointments", () => {
  const response = responseRecorder();
  blockStaffViewerAppointmentWrite({ user: { role: "STAFF_VIEWER" } }, response, () => {
    throw new Error("View-only staff must not reach appointment writes.");
  });
  assert.equal(response.statusCode, 403);

  let continued = false;
  blockStaffViewerAppointmentWrite({ user: { role: "ROOT_ADMIN" } }, responseRecorder(), () => {
    continued = true;
  });
  assert.equal(continued, true);
});

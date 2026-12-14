import assert from "node:assert/strict";
import test from "node:test";
import PortalUser from "../models/PortalUser.js";
import { hashPassword, requireAuth, requireRootAdmin, verifyPassword } from "./adminAuth.js";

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

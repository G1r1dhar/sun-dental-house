import assert from "node:assert/strict";
import test from "node:test";
import {
  getSmtpTransportOptions,
  sendPortalOtpWithFallback,
} from "./mailer.js";

test("SMTP transport uses the correct security mode and short timeouts", () => {
  assert.deepEqual(getSmtpTransportOptions(465), {
    secure: true,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
  assert.deepEqual(getSmtpTransportOptions(587), {
    secure: false,
    requireTLS: true,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
});

test("local development falls back to console for SMTP network failures", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercel = process.env.VERCEL;
  const originalInfo = console.info;
  const messages = [];
  process.env.NODE_ENV = "development";
  delete process.env.VERCEL;
  console.info = (...values) => messages.push(values.join(" "));

  try {
    for (const code of ["ETIMEDOUT", "ECONNREFUSED", "ESOCKET", "ENOTFOUND"]) {
      const result = await sendPortalOtpWithFallback({
        email: "doctor@example.com",
        otp: "123456",
        sendMail: async () => {
          throw Object.assign(new Error("SMTP connection failed"), { code });
        },
      });
      assert.deepEqual(result, { sent: true, development: true });
    }
  } finally {
    console.info = originalInfo;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }

  assert.equal(messages.length, 4);
  assert.ok(messages.every((message) => message === "[DEV OTP FALLBACK] doctor@example.com: 123456"));
});

test("production and Vercel never accept local OTP fallback", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercel = process.env.VERCEL;
  const originalError = console.error;
  console.error = () => {};

  try {
    process.env.NODE_ENV = "production";
    delete process.env.VERCEL;
    const productionResult = await sendPortalOtpWithFallback({
      email: "doctor@example.com",
      otp: "123456",
      sendMail: async () => {
        throw Object.assign(new Error("SMTP connection failed"), { code: "ETIMEDOUT" });
      },
    });
    assert.equal(productionResult.sent, false);

    process.env.NODE_ENV = "development";
    process.env.VERCEL = "1";
    const vercelResult = await sendPortalOtpWithFallback({
      email: "doctor@example.com",
      otp: "123456",
      sendMail: async () => {
        throw Object.assign(new Error("SMTP connection failed"), { code: "ECONNREFUSED" });
      },
    });
    assert.equal(vercelResult.sent, false);
  } finally {
    console.error = originalError;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  getPortalOtpFromAddress,
  getSafeMailErrorDetails,
  getSmtpTransportOptions,
  isTitanSmtpConfigured,
  sendPortalOtpEmail,
  sendPortalOtpWithFallback,
} from "./mailer.js";

test("SMTP transport uses the correct security mode and short timeouts", () => {
  assert.deepEqual(getSmtpTransportOptions(465), {
    secure: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  assert.deepEqual(getSmtpTransportOptions(587), {
    secure: false,
    requireTLS: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
});

test("portal OTP sender prefers CLINIC_EMAIL and safely logs SMTP errors", () => {
  const previousClinicEmail = process.env.CLINIC_EMAIL;
  const previousSmtpUser = process.env.SMTP_USER;
  const previousSmtpPass = process.env.SMTP_PASS;
  const previousMongoUri = process.env.MONGODB_URI;
  try {
    process.env.SMTP_USER = "contact@sundentalhouse.co.in";
    process.env.CLINIC_EMAIL = "clinic@example.com";
    process.env.SMTP_PASS = "private-test-password";
    process.env.MONGODB_URI = "mongodb://private-test-uri";
    assert.equal(getPortalOtpFromAddress(), "clinic@example.com");
    delete process.env.CLINIC_EMAIL;
    assert.equal(getPortalOtpFromAddress(), "contact@sundentalhouse.co.in");

    const details = getSafeMailErrorDetails(Object.assign(
      new Error("535 private-test-password mongodb://private-test-uri OTP 123456"),
      { code: "EAUTH", responseCode: 535, command: "AUTH PLAIN" },
    ));
    assert.deepEqual(details, {
      code: "EAUTH",
      responseCode: "535",
      command: "AUTH PLAIN",
      message: "535 [REDACTED] [REDACTED] OTP [REDACTED]",
    });
  } finally {
    for (const [key, value] of [
      ["CLINIC_EMAIL", previousClinicEmail],
      ["SMTP_USER", previousSmtpUser],
      ["SMTP_PASS", previousSmtpPass],
      ["MONGODB_URI", previousMongoUri],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("SMTP readiness requires a configured user and non-placeholder password", () => {
  const previousUser = process.env.SMTP_USER;
  const previousPassword = process.env.SMTP_PASS;
  try {
    process.env.SMTP_USER = "contact@sundentalhouse.co.in";
    process.env.SMTP_PASS = "configured-test-password";
    assert.equal(isTitanSmtpConfigured(), true);
    delete process.env.SMTP_USER;
    assert.equal(isTitanSmtpConfigured(), false);
    process.env.SMTP_USER = "contact@sundentalhouse.co.in";
    process.env.SMTP_PASS = "your_titan_mailbox_password";
    assert.equal(isTitanSmtpConfigured(), false);
  } finally {
    if (previousUser === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = previousUser;
    if (previousPassword === undefined) delete process.env.SMTP_PASS;
    else process.env.SMTP_PASS = previousPassword;
  }
});

test("unconfigured SMTP is reported separately from a network fallback", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercel = process.env.VERCEL;
  const previousUser = process.env.SMTP_USER;
  const previousPassword = process.env.SMTP_PASS;
  const originalInfo = console.info;
  const messages = [];

  try {
    process.env.NODE_ENV = "development";
    delete process.env.VERCEL;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    console.info = (...values) => messages.push(values.join(" "));

    const development = await sendPortalOtpEmail({
      email: "doctor@example.com",
      name: "Doctor",
      otp: "123456",
    });
    assert.deepEqual(development, {
      sent: true,
      development: true,
      smtpConfigured: false,
      deliveryMode: "console_unconfigured",
    });

    process.env.NODE_ENV = "production";
    const production = await sendPortalOtpEmail({
      email: "doctor@example.com",
      name: "Doctor",
      otp: "123456",
    });
    assert.equal(production.sent, false);
    assert.equal(production.smtpConfigured, false);
  } finally {
    console.info = originalInfo;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    if (previousUser === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = previousUser;
    if (previousPassword === undefined) delete process.env.SMTP_PASS;
    else process.env.SMTP_PASS = previousPassword;
  }

  assert.equal(messages.length, 1);
  assert.ok(messages[0].startsWith("[DEV OTP FALLBACK] doctor@example.com: "));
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
      assert.deepEqual(result, {
        sent: true,
        development: true,
        smtpConfigured: true,
        deliveryMode: "console_fallback",
      });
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

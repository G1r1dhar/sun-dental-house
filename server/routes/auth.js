import { randomInt } from "node:crypto";
import express from "express";
import rateLimit from "express-rate-limit";
import PortalUser from "../../models/PortalUser.js";
import {
  ensureRootAdmin,
  hashPassword,
  issuePortalToken,
  requireAuth,
  requireRootAdmin,
  requireRootAdminForPasswordChange,
  verifyPassword,
} from "../adminAuth.js";
import { connectToDatabase } from "../database.js";
import { getSafeMailErrorDetails, sendPortalOtpEmail } from "../mailer.js";

const router = express.Router();
const requestOtpLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many sign-in requests. Please wait before trying again." },
});
const verifyOtpLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many verification attempts. Please wait before trying again." },
});
const staffUserLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many staff account changes. Please try again later." },
});
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.get("/auth/session", requireAuth, (request, response) => {
  response.json({ user: request.user });
});

function maskedEmail(email) {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 1)}${"*".repeat(Math.max(2, name.length - 1))}@${domain}`;
}

function otpDeliveryMessage(delivery, email) {
  if (!delivery.smtpConfigured) {
    return `SMTP is not configured. The 6-digit verification code was logged in the API server console${email ? ` for ${maskedEmail(email)}` : ""}.`;
  }
  if (delivery.deliveryMode === "console_fallback") {
    return "Local SMTP network unreachable — 6-digit verification code logged in the local API server console. Live email delivery from contact@sundentalhouse.co.in activates automatically on Vercel.";
  }
  return `A 6-digit verification code was sent to ${maskedEmail(email)}.`;
}

function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: Boolean(user.isActive),
    mustChangePassword: Boolean(user.mustChangePassword),
    createdAt: user.createdAt,
  };
}

router.post("/auth/request-otp", requestOtpLimit, async (request, response) => {
  const enteredEmail = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const email = enteredEmail === "dr001" ? (process.env.ROOT_ADMIN_EMAIL || "diwakarpathangay@gmail.com").trim().toLowerCase() : enteredEmail;
  const password = typeof request.body?.password === "string" ? request.body.password : "";
  if (!emailPattern.test(email) || password.length < 1 || password.length > 128) {
    response.status(400).json({ message: "Enter a valid email address and password or security PIN." });
    return;
  }

  try {
    await ensureRootAdmin();
    const user = enteredEmail === "dr001"
      ? await PortalUser.findOne({ role: "ROOT_ADMIN", isActive: true }).select("+passwordHash +otpHash")
      : await PortalUser.findOne({ email }).select("+passwordHash +otpHash");
    if (!user || !user.isActive || !(await verifyPassword(password, user.passwordHash))) {
      response.status(401).json({ message: "The email or password/PIN is incorrect, or this account is inactive." });
      return;
    }
    const now = new Date();
    const otp = String(randomInt(100_000, 1_000_000));
    const otpHash = await hashPassword(otp);
    const requested = await PortalUser.findOneAndUpdate(
      {
        _id: user._id,
        isActive: true,
        $or: [
          { otpRequestedAt: null },
          { otpRequestedAt: { $lte: new Date(now.getTime() - 30_000) } },
        ],
      },
      {
        $set: {
          otpHash,
          otpExpiresAt: new Date(now.getTime() + 10 * 60 * 1000),
          otpAttempts: 0,
          otpRequestedAt: now,
        },
      },
      { new: true },
    );
    if (!requested) {
      response.status(429).json({ message: "Please wait 30 seconds before requesting another verification code." });
      return;
    }

    const roleLabel = user.role === "ROOT_ADMIN" ? "Root Admin" : "Reception Staff";
    const delivery = await sendPortalOtpEmail({ email: user.email, name: user.name, otp, role: roleLabel });
    if (!delivery.sent && !delivery.development) {
      console.error("Portal OTP delivery failed:", getSafeMailErrorDetails(delivery.error));
      response.status(503).json({ message: "The verification email could not be sent. Please try again or contact the clinic." });
      return;
    }
    const deliveryMode = delivery.deliveryMode;
    response.json({
      ok: true,
      delivery: deliveryMode === "email" ? "email" : "console",
      deliveryMode,
      smtpConfigured: delivery.smtpConfigured,
      success: true,
      maskedEmail: maskedEmail(user.email),
      email: maskedEmail(user.email),
      loginEmail: user.email,
      message: otpDeliveryMessage(delivery, user.email),
      development: Boolean(delivery.development),
    });
  } catch (error) {
    console.error("Portal OTP request failed:", getSafeMailErrorDetails(error));
    response.status(503).json({ message: "Email verification is temporarily unavailable." });
  }
});

router.post("/auth/verify-otp", verifyOtpLimit, async (request, response) => {
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const otp = typeof request.body?.otp === "string" ? request.body.otp.trim() : "";
  if (!emailPattern.test(email) || !/^\d{6}$/.test(otp)) {
    response.status(400).json({ message: "Enter the 6-digit verification code sent to your email." });
    return;
  }
  try {
    await connectToDatabase();
    const user = await PortalUser.findOne({ email }).select("+otpHash");
    const now = new Date();
    if (!user || !user.isActive || !user.otpHash || !user.otpExpiresAt || user.otpExpiresAt <= now || user.otpAttempts >= 5) {
      response.status(401).json({ message: "The verification code is invalid or expired. Request a new code." });
      return;
    }
    if (!(await verifyPassword(otp, user.otpHash))) {
      const attempts = user.otpAttempts + 1;
      const update = { $inc: { otpAttempts: 1 } };
      if (attempts >= 5) update.$set = { otpHash: null, otpExpiresAt: null };
      await PortalUser.updateOne(
        { _id: user._id, otpHash: user.otpHash, otpAttempts: user.otpAttempts },
        update,
      );
      response.status(401).json({
        message: attempts >= 5
          ? "Too many incorrect codes. Request a new verification code."
          : `The verification code is incorrect. ${5 - attempts} attempt${5 - attempts === 1 ? "" : "s"} remaining.`,
      });
      return;
    }
    const consumed = await PortalUser.findOneAndUpdate(
      { _id: user._id, otpHash: user.otpHash, otpExpiresAt: { $gt: now }, otpAttempts: { $lt: 5 }, isActive: true },
      { $set: { otpHash: null, otpExpiresAt: null, otpAttempts: 0 } },
      { new: true },
    );
    if (!consumed) {
      response.status(401).json({ message: "The verification code was already used or expired. Request a new code." });
      return;
    }
    response.json({
      token: issuePortalToken(consumed),
      user: publicUser(consumed),
      mustChangePassword: Boolean(consumed.mustChangePassword),
    });
  } catch (error) {
    console.error("Portal OTP verification failed:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Email verification is temporarily unavailable." });
  }
});

router.post("/doctor/change-password", staffUserLimit, requireRootAdminForPasswordChange, async (request, response) => {
  const currentPassword = typeof request.body?.currentPassword === "string" ? request.body.currentPassword : "";
  const newPassword = typeof request.body?.newPassword === "string" ? request.body.newPassword : "";
  const confirmPassword = typeof request.body?.confirmPassword === "string" ? request.body.confirmPassword : "";
  try {
    const user = await PortalUser.findById(request.user.userId).select("+passwordHash");
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      response.status(401).json({ message: "Current password/PIN is incorrect." });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      response.status(400).json({ message: "New password/PIN must be between 6 and 128 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      response.status(400).json({ message: "New password/PIN and confirmation do not match." });
      return;
    }
    if (await verifyPassword(newPassword, user.passwordHash)) {
      response.status(400).json({ message: "Choose a password/PIN different from the current one." });
      return;
    }
    user.passwordHash = await hashPassword(newPassword);
    user.mustChangePassword = false;
    await user.save();
    response.json({ success: true, user: publicUser(user) });
  } catch (error) {
    console.error("Portal password could not be changed:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The password/PIN could not be updated." });
  }
});

router.post("/doctor/change-admin-email", staffUserLimit, requireRootAdmin, async (request, response) => {
  const action = request.body?.action === "confirm" ? "confirm" : "request";
  try {
    await connectToDatabase();
    const user = await PortalUser.findById(request.user.userId).select(
      "+passwordHash +pendingAdminEmail +pendingAdminEmailOtpHash +pendingAdminEmailOtpExpiresAt +pendingAdminEmailOtpAttempts",
    );
    if (!user || user.role !== "ROOT_ADMIN") {
      response.status(403).json({ message: "Only the Root Admin can change the login email." });
      return;
    }

    if (action === "request") {
      const newEmail = typeof request.body?.newEmail === "string" ? request.body.newEmail.trim().toLowerCase() : "";
      const currentPassword = typeof request.body?.currentPassword === "string" ? request.body.currentPassword : "";
      if (!emailPattern.test(newEmail)) {
        response.status(400).json({ message: "Enter a valid new admin email address." });
        return;
      }
      if (!(await verifyPassword(currentPassword, user.passwordHash))) {
        response.status(401).json({ message: "Current password/PIN is incorrect." });
        return;
      }
      if (newEmail === user.email) {
        response.status(400).json({ message: "Enter a new email address different from the current login email." });
        return;
      }
      if (await PortalUser.exists({ email: newEmail })) {
        response.status(409).json({ message: "This email is already used by another portal account." });
        return;
      }
      const otp = String(randomInt(100_000, 1_000_000));
      user.pendingAdminEmail = newEmail;
      user.pendingAdminEmailOtpHash = await hashPassword(otp);
      user.pendingAdminEmailOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
      user.pendingAdminEmailOtpAttempts = 0;
      await user.save();

      const delivery = await sendPortalOtpEmail({
        email: newEmail,
        name: user.name,
        otp,
        role: "Root Admin",
      });
      if (!delivery.sent && !delivery.development) {
        console.error("Admin email OTP delivery failed:", getSafeMailErrorDetails(delivery.error));
        response.status(503).json({ message: "The verification email could not be sent to the new address." });
        return;
      }
      response.json({
        ok: true,
        delivery: delivery.deliveryMode === "email" ? "email" : "console",
        deliveryMode: delivery.deliveryMode,
        smtpConfigured: delivery.smtpConfigured,
        maskedEmail: maskedEmail(newEmail),
        message: otpDeliveryMessage(delivery, newEmail),
      });
      return;
    }

    const otp = typeof request.body?.otp === "string" ? request.body.otp.trim() : "";
    if (!/^\d{6}$/.test(otp)) {
      response.status(400).json({ message: "Enter the 6-digit verification code sent to the new email." });
      return;
    }
    if (
      !user.pendingAdminEmail ||
      !user.pendingAdminEmailOtpHash ||
      !user.pendingAdminEmailOtpExpiresAt ||
      user.pendingAdminEmailOtpExpiresAt <= new Date() ||
      user.pendingAdminEmailOtpAttempts >= 5
    ) {
      response.status(401).json({ message: "The email verification code is invalid or expired. Request a new code." });
      return;
    }
    if (!(await verifyPassword(otp, user.pendingAdminEmailOtpHash))) {
      user.pendingAdminEmailOtpAttempts += 1;
      if (user.pendingAdminEmailOtpAttempts >= 5) {
        user.pendingAdminEmailOtpHash = null;
        user.pendingAdminEmailOtpExpiresAt = null;
      }
      await user.save();
      response.status(401).json({
        message: user.pendingAdminEmailOtpAttempts >= 5
          ? "Too many incorrect codes. Request a new verification code."
          : "The verification code is incorrect.",
      });
      return;
    }
    if (await PortalUser.exists({ email: user.pendingAdminEmail, _id: { $ne: user._id } })) {
      response.status(409).json({ message: "This email is already used by another portal account." });
      return;
    }
    const updatedEmail = user.pendingAdminEmail;
    user.email = updatedEmail;
    user.pendingAdminEmail = null;
    user.pendingAdminEmailOtpHash = null;
    user.pendingAdminEmailOtpExpiresAt = null;
    user.pendingAdminEmailOtpAttempts = 0;
    await user.save();
    response.json({
      ok: true,
      token: issuePortalToken(user),
      user: publicUser(user),
      maskedEmail: maskedEmail(updatedEmail),
      message: "Root Admin login and OTP email updated successfully.",
    });
  } catch (error) {
    if (error?.code === 11000) {
      response.status(409).json({ message: "This email is already used by another portal account." });
      return;
    }
    console.error("Root Admin email could not be changed:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The Root Admin email could not be updated." });
  }
});

router.get("/doctor/users", requireRootAdmin, async (_request, response) => {
  try {
    await connectToDatabase();
    const users = await PortalUser.find({ role: "STAFF_VIEWER" }).sort({ createdAt: -1 }).lean();
    response.json({ users: users.map(publicUser) });
  } catch (error) {
    console.error("Portal staff users could not be listed:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Staff accounts are temporarily unavailable." });
  }
});

router.post("/doctor/users", staffUserLimit, requireRootAdmin, async (request, response) => {
  const name = typeof request.body?.name === "string" ? request.body.name.trim() : "";
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const password = typeof request.body?.password === "string" ? request.body.password : "";
  if (name.length < 2 || name.length > 100 || !emailPattern.test(email) || password.length < 6 || password.length > 128) {
    response.status(400).json({ message: "Enter a name, valid staff email, and an initial password/PIN of at least 6 characters." });
    return;
  }
  if (email === (process.env.ROOT_ADMIN_EMAIL || "diwakarpathangay@gmail.com").trim().toLowerCase()) {
    response.status(409).json({ message: "The Root Admin email is reserved and cannot be registered as staff." });
    return;
  }
  try {
    await connectToDatabase();
    const user = await PortalUser.create({
      name,
      email,
      role: "STAFF_VIEWER",
      passwordHash: await hashPassword(password),
      isActive: true,
      mustChangePassword: false,
      createdBy: request.user.email,
    });
    response.status(201).json({ user: publicUser(user) });
  } catch (error) {
    if (error?.code === 11000) {
      response.status(409).json({ message: "A portal account with this email already exists." });
      return;
    }
    console.error("Portal staff user could not be created:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The staff account could not be created." });
  }
});

router.put("/doctor/users/:id", staffUserLimit, requireRootAdmin, async (request, response) => {
  const { id } = request.params;
  const name = typeof request.body?.name === "string" ? request.body.name.trim() : undefined;
  const isActive = typeof request.body?.isActive === "boolean" ? request.body.isActive : undefined;
  const password = typeof request.body?.password === "string" ? request.body.password : undefined;
  if (!/^[a-f\d]{24}$/i.test(id)) {
    response.status(400).json({ message: "Choose a valid staff account." });
    return;
  }
  if (name !== undefined && (name.length < 2 || name.length > 100)) {
    response.status(400).json({ message: "Staff name must contain 2 to 100 characters." });
    return;
  }
  if (password !== undefined && (password.length < 6 || password.length > 128)) {
    response.status(400).json({ message: "New password/PIN must contain 6 to 128 characters." });
    return;
  }
  try {
    await connectToDatabase();
    const user = await PortalUser.findOne({ _id: id, role: "STAFF_VIEWER" });
    if (!user) {
      response.status(404).json({ message: "Staff account not found." });
      return;
    }
    if (name !== undefined) user.name = name;
    if (isActive !== undefined) user.isActive = isActive;
    if (password !== undefined) {
      user.passwordHash = await hashPassword(password);
      user.mustChangePassword = false;
      user.otpHash = null;
      user.otpExpiresAt = null;
      user.otpAttempts = 0;
    }
    await user.save();
    response.json({ user: publicUser(user) });
  } catch (error) {
    console.error("Portal staff account could not be updated:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The staff account could not be updated." });
  }
});

router.delete("/doctor/users/:id", staffUserLimit, requireRootAdmin, async (request, response) => {
  if (!/^[a-f\d]{24}$/i.test(request.params.id)) {
    response.status(400).json({ message: "Choose a valid staff account." });
    return;
  }
  try {
    await connectToDatabase();
    const user = await PortalUser.findOne({ _id: request.params.id, role: "STAFF_VIEWER" });
    if (!user || user.email === (process.env.ROOT_ADMIN_EMAIL || "diwakarpathangay@gmail.com").trim().toLowerCase()) {
      response.status(404).json({ message: "Staff account not found." });
      return;
    }
    await user.deleteOne();
    response.status(204).end();
  } catch (error) {
    console.error("Portal staff account could not be deleted:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The staff account could not be deleted." });
  }
});

export default router;

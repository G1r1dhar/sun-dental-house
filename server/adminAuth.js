import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import PortalUser from "../models/PortalUser.js";
import { connectToDatabase } from "./database.js";

export function getRootAdminEmail() {
  return (process.env.ROOT_ADMIN_EMAIL || "diwakarpathangay@gmail.com").trim().toLowerCase();
}

function jwtSecret() {
  if (process.env.PORTAL_JWT_SECRET) return process.env.PORTAL_JWT_SECRET;
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Set PORTAL_JWT_SECRET before starting in production.");
  }
  return "local-development-only-sun-dental-house-portal-secret";
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password, passwordHash) {
  if (typeof password !== "string" || typeof passwordHash !== "string") return false;
  return bcrypt.compare(password, passwordHash);
}

export async function ensureRootAdmin() {
  await connectToDatabase();
  const email = getRootAdminEmail();
  let root = await PortalUser.findOne({ role: "ROOT_ADMIN" }).select("+passwordHash");
  if (!root && process.env.ROOT_ADMIN_EMAIL) {
    root = await PortalUser.findOne({ email }).select("+passwordHash");
  }
  if (root) {
    let changed = false;
    if (root.role !== "ROOT_ADMIN") {
      root.role = "ROOT_ADMIN";
      changed = true;
    }
    if (!root.isActive) {
      root.isActive = true;
      changed = true;
    }
    if (changed) await root.save();
    return root;
  }

  const passwordHash = await hashPassword("123456");
  try {
    return await PortalUser.create({
      name: "Dr. Diwakar Rao Pathangay",
      email,
      role: "ROOT_ADMIN",
      passwordHash,
      isActive: true,
      mustChangePassword: true,
      createdBy: "system",
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return PortalUser.findOne({ email }).select("+passwordHash");
  }
}

export function issuePortalToken(user) {
  return jwt.sign(
    { userId: String(user._id), email: user.email, name: user.name, role: user.role },
    jwtSecret(),
    { expiresIn: "8h", issuer: "sun-dental-house" },
  );
}

export async function requireAuth(request, response, next) {
  const authorization = request.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) {
    response.status(401).json({ message: "Sign in to access the doctor portal." });
    return;
  }
  try {
    const payload = jwt.verify(match[1], jwtSecret(), { issuer: "sun-dental-house" });
    if (typeof payload !== "object" || typeof payload.userId !== "string") {
      response.status(401).json({ message: "Your portal session is invalid. Please sign in again." });
      return;
    }
    await connectToDatabase();
    const user = await PortalUser.findById(payload.userId).select("name email role isActive mustChangePassword");
    if (!user || !user.isActive) {
      response.status(401).json({ message: "Your portal account is inactive or your session has expired." });
      return;
    }
    request.user = {
      userId: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    };
    next();
  } catch (error) {
    if (error?.name === "JsonWebTokenError" || error?.name === "TokenExpiredError") {
      response.status(401).json({ message: "Your portal session has expired. Please sign in again." });
      return;
    }
    console.error("Doctor portal authentication failed:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Doctor authentication is temporarily unavailable." });
  }
}

function rootAdminGuard({ allowInitialPasswordChange = false } = {}) {
  return function requireRootAdminRole(request, response, next) {
    return requireAuth(request, response, (error) => {
      if (error) return next(error);
      if (request.user?.role !== "ROOT_ADMIN") {
        response.status(403).json({ message: "Root Admin access is required for this action." });
        return;
      }
      if (request.user.mustChangePassword && !allowInitialPasswordChange) {
        response.status(428).json({ message: "Change the initial password/PIN before using the doctor portal." });
        return;
      }
      next();
    });
  };
}

export const requireRootAdmin = rootAdminGuard();
export const requireRootAdminForPasswordChange = rootAdminGuard({ allowInitialPasswordChange: true });
export const requireAdmin = requireRootAdmin;

export function requireReceptionQueueRole(request, response, next) {
  if (["ROOT_ADMIN", "STAFF_VIEWER"].includes(request.user?.role)) {
    next();
    return;
  }
  response.status(403).json({ message: "Reception queue access is not available for this account." });
}

export function blockStaffViewerAppointmentWrite(request, response, next) {
  if (request.user?.role === "STAFF_VIEWER") {
    response.status(403).json({ message: "View-Only Staff Access cannot change appointments." });
    return;
  }
  next();
}

import mongoose from "mongoose";

const portalUserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    role: { type: String, enum: ["ROOT_ADMIN", "STAFF_VIEWER"], required: true },
    passwordHash: { type: String, required: true, select: false },
    isActive: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    otpHash: { type: String, default: null, select: false },
    otpExpiresAt: { type: Date, default: null },
    otpAttempts: { type: Number, default: 0 },
    otpRequestedAt: { type: Date, default: null },
    pendingAdminEmail: { type: String, default: null, lowercase: true, trim: true, select: false },
    pendingAdminEmailOtpHash: { type: String, default: null, select: false },
    pendingAdminEmailOtpExpiresAt: { type: Date, default: null, select: false },
    pendingAdminEmailOtpAttempts: { type: Number, default: 0, select: false },
    createdBy: { type: String, default: "system", maxlength: 254 },
  },
  { timestamps: true, versionKey: false },
);

const PortalUser = mongoose.models.PortalUser || mongoose.model("PortalUser", portalUserSchema);

export default PortalUser;

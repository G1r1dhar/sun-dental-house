import mongoose from "mongoose";

const adminSettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "primary" },
    adminPinHash: { type: String, required: true, select: false },
    pinSalt: { type: String, required: true, select: false },
    isDefaultPin: { type: Boolean, default: true },
  },
  { versionKey: false, timestamps: true },
);

const AdminSettings =
  mongoose.models.AdminSettings || mongoose.model("AdminSettings", adminSettingsSchema);

export default AdminSettings;

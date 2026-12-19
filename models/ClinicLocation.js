import mongoose from "mongoose";

const clinicLocationSchema = new mongoose.Schema(
  {
    branchName: { type: String, required: true, trim: true, maxlength: 160 },
    cityLabel: { type: String, required: true, trim: true, maxlength: 100 },
    seedKey: { type: String, select: false },
    isPrimary: { type: Boolean, default: false },
    addressLine1: { type: String, required: true, trim: true, maxlength: 200 },
    addressLine2: { type: String, required: true, trim: true, maxlength: 200 },
    timingsDays: { type: String, required: true, trim: true, maxlength: 100 },
    timingsHours: { type: String, required: true, trim: true, maxlength: 100 },
    statusBadge: { type: String, required: true, trim: true, maxlength: 80 },
    phoneDisplay: { type: String, required: true, trim: true, maxlength: 24 },
    whatsappNumber: { type: String, required: true, trim: true, maxlength: 15 },
    clinicEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    plusCode: { type: String, required: true, trim: true, maxlength: 120 },
    googleMapsUrl: { type: String, required: true, trim: true, maxlength: 1000 },
    mapEmbedUrl: { type: String, default: "", trim: true, maxlength: 2000 },
    displayOrder: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false },
);

clinicLocationSchema.index({ displayOrder: 1, createdAt: 1 });
clinicLocationSchema.index({ isPrimary: 1 });
clinicLocationSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

const ClinicLocation =
  mongoose.models.ClinicLocation || mongoose.model("ClinicLocation", clinicLocationSchema);

export default ClinicLocation;

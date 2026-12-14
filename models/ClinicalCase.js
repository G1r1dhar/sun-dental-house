import mongoose from "mongoose";

const clinicalCaseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    surgeryType: { type: String, required: true, trim: true, maxlength: 80 },
    patientSummary: { type: String, default: "", trim: true, maxlength: 500 },
    procedureDetails: { type: String, default: "", trim: true, maxlength: 5000 },
    outcome: { type: String, default: "", trim: true, maxlength: 2000 },
    imageUrl: { type: String, default: "", maxlength: 4_200_000 },
    beforeImageUrl: { type: String, default: "", maxlength: 4_200_000 },
    duration: { type: String, default: "", trim: true, maxlength: 100 },
    patientConsent: { type: Boolean, default: false },
    published: { type: Boolean, default: false },
    featured: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

clinicalCaseSchema.index({ createdAt: -1 });

const ClinicalCase =
  mongoose.models.ClinicalCase || mongoose.model("ClinicalCase", clinicalCaseSchema);

export default ClinicalCase;

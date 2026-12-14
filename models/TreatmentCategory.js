import mongoose from "mongoose";

const treatmentCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80, unique: true },
    description: { type: String, default: "", trim: true, maxlength: 500 },
    whatIsIt: { type: String, default: "", trim: true, maxlength: 1600 },
    symptoms: { type: [{ type: String, trim: true, maxlength: 300 }], default: [] },
    beforeCare: { type: [{ type: String, trim: true, maxlength: 300 }], default: [] },
    afterCare: { type: [{ type: String, trim: true, maxlength: 300 }], default: [] },
    order: { type: Number, default: 0, min: 0 },
  },
  { versionKey: false, timestamps: true },
);

const TreatmentCategory =
  mongoose.models.TreatmentCategory ||
  mongoose.model("TreatmentCategory", treatmentCategorySchema);

export default TreatmentCategory;

import mongoose from "mongoose";

const caseCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80, unique: true },
    order: { type: Number, default: 0, min: 0 },
  },
  { versionKey: false, timestamps: true },
);

const CaseCategory =
  mongoose.models.CaseCategory || mongoose.model("CaseCategory", caseCategorySchema);

export default CaseCategory;

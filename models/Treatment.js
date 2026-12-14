import mongoose from "mongoose";

const treatmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120, unique: true },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, required: true, trim: true, maxlength: 500 },
    whatIsIt: { type: String, default: "", trim: true, maxlength: 1600 },
    symptoms: { type: [{ type: String, trim: true, maxlength: 300 }], default: [] },
    beforeCare: { type: [{ type: String, trim: true, maxlength: 300 }], default: [] },
    afterCare: { type: [{ type: String, trim: true, maxlength: 300 }], default: [] },
    icon: { type: String, default: "tooth", trim: true, maxlength: 40 },
    imageUrl: { type: String, default: "", trim: true, maxlength: 4_200_000 },
    published: { type: Boolean, default: true },
    order: { type: Number, default: 0, min: 0 },
  },
  { versionKey: false, timestamps: true },
);

treatmentSchema.index({ category: 1, order: 1, name: 1 });

const Treatment =
  mongoose.models.Treatment || mongoose.model("Treatment", treatmentSchema);

export default Treatment;

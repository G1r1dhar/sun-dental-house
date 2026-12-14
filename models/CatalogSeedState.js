import mongoose from "mongoose";

const catalogSeedStateSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seededAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

const CatalogSeedState =
  mongoose.models.CatalogSeedState ||
  mongoose.model("CatalogSeedState", catalogSeedStateSchema);

export default CatalogSeedState;

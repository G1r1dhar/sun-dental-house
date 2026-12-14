import mongoose from "mongoose";

const CatalogUndoSchema = new mongoose.Schema({
  action: { type: String, required: true, maxlength: 60 },
  payload: { type: mongoose.Schema.Types.Mixed, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
}, { timestamps: true });

export default mongoose.models.CatalogUndo || mongoose.model("CatalogUndo", CatalogUndoSchema);

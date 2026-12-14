import mongoose from "mongoose";

const dailyTokenCounterSchema = new mongoose.Schema(
  {
    dateKey: {
      type: String,
      required: true,
      unique: true,
    },
    sequence: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { versionKey: false },
);

const DailyTokenCounter =
  mongoose.models.DailyTokenCounter ||
  mongoose.model("DailyTokenCounter", dailyTokenCounterSchema);

export default DailyTokenCounter;

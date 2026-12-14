import mongoose from "mongoose";

const appointmentChallengeSchema = new mongoose.Schema(
  {
    answerHash: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true, versionKey: false },
);

const AppointmentChallenge =
  mongoose.models.AppointmentChallenge ||
  mongoose.model("AppointmentChallenge", appointmentChallengeSchema);

export default AppointmentChallenge;

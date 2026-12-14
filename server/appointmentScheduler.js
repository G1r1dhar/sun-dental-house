import Appointment from "../models/Appointment.js";
import { connectToDatabase } from "./database.js";
import { sendPatientMissedVisitEmail } from "./mailer.js";
import { syncAppointmentToGoogleCalendar } from "./calendar.js";

const overdueStatuses = ["Confirmed", "Pending Doctor Slot"];
const overdueAfterMs = 2 * 60 * 60 * 1000;

export async function processOverdueAppointments() {
  await connectToDatabase();
  const cutoff = new Date(Date.now() - overdueAfterMs);
  const candidates = await Appointment.find({
    status: { $in: overdueStatuses },
    assignedSlotAt: { $lte: cutoff },
    missedAlertSent: { $ne: true },
  })
    .select("_id")
    .limit(50)
    .lean();

  for (const candidate of candidates) {
    const appointment = await Appointment.findOneAndUpdate(
      {
        _id: candidate._id,
        status: { $in: overdueStatuses },
        assignedSlotAt: { $lte: cutoff },
        missedAlertSent: { $ne: true },
      },
      { $set: { status: "Did Not Visit", missedAlertSent: true } },
      { new: true },
    );
    if (!appointment) continue;

    await syncAppointmentToGoogleCalendar(appointment, "delete");
    if (!appointment.email) continue;
    try {
      await sendPatientMissedVisitEmail(appointment);
    } catch (error) {
      console.error(
        "Automated missed-visit email failed:",
        error instanceof Error ? error.message : error,
      );
    }
  }
}

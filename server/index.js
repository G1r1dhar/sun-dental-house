import "dotenv/config";
import app from "./app.js";
import { ensureRootAdmin } from "./adminAuth.js";
import { processOverdueAppointments } from "./appointmentScheduler.js";
import { disconnectFromDatabase } from "./database.js";

const port = Number(process.env.PORT) || 5000;
const smtpHost = (process.env.SMTP_HOST || "smtp.titan.email").trim();
const smtpPort = Number((process.env.SMTP_PORT || "465").trim());
const smtpUser = (process.env.SMTP_USER || "contact@sundentalhouse.co.in").trim();
const smtpPass = (process.env.SMTP_PASS || "").trim();
const smtpReady = Boolean(smtpPass) && smtpPass !== "your_titan_mailbox_password";
if (smtpReady) {
  console.log(`Titan SMTP ready: ${smtpUser} via ${smtpHost}:${smtpPort}`);
} else {
  console.log(`Titan SMTP waiting for SMTP_PASS in .env; console OTP delivery is active for ${smtpUser}.`);
}
const server = app.listen(port, () => {
  console.log(`Sun Dental House API listening on port ${port}`);
});
void ensureRootAdmin().catch((error) => {
  console.error("Root Admin account could not be initialized:", error instanceof Error ? error.message : error);
});
const overdueCheck = () => {
  void processOverdueAppointments().catch((error) => {
    console.error("Overdue appointment check failed:", error instanceof Error ? error.message : error);
  });
};
overdueCheck();
const overdueCheckTimer = setInterval(overdueCheck, 5 * 60 * 1000);
overdueCheckTimer.unref();

async function shutdown() {
  clearInterval(overdueCheckTimer);
  server.close(async () => {
    await disconnectFromDatabase();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  CircleAlert,
  Clock3,
  LogOut,
  Mail,
  MessageCircle,
  Phone,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { DoctorCmsTabs } from "./DoctorCmsTabs";
import { TreatmentManager } from "./TreatmentManager";
import { formatClinicPhone, sanitizeWhatsAppNumber, useClinicProfile } from "./ClinicProfileContext";
import { SunDentalLogo } from "./SunDentalLogo";
import { buildGoogleCalendarUrl } from "../utils/calendar";
import {
  clinicDateTimeInputValue,
  clinicDateTimeToIso,
  formatClinicDateTime,
  parseClinicDateTime,
} from "../utils/clinicTime";

type Appointment = {
  _id: string;
  eToken: string;
  patientName: string;
  phone: string;
  email: string;
  age?: number;
  service: string;
  symptomsNote: string;
  preferredDate: string;
  preferredSlot: string;
  status: string;
  assignedDateTime: string;
  assignedSlotAt?: string | null;
  missedAlertSent?: boolean;
  doctorRemarks: string;
  rescheduleReason: string;
  priority: "Normal" | "Emergency";
  visitType: "New Patient" | "Follow-Up";
  createdAt: string;
};

type AppointmentDraft = {
  assignedSlotAt: string;
  doctorRemarks: string;
  rescheduleDateTime: string;
  rescheduleReason: string;
  followUpSlotAt: string;
};

type PortalTab = "appointments" | "profile" | "cases" | "blogs" | "treatments" | "security";

type DashboardSummary = {
  pendingETokens: number;
  confirmedToday: number;
  publishedCases: number;
  publishedBlogs: number;
};

type OtpDeliveryStatus = {
  deliveryMode?: string;
  smtpConfigured?: boolean;
  maskedEmail?: string;
};

function otpDeliveryStatusMessage(status: OtpDeliveryStatus) {
  if (status.smtpConfigured === false) {
    return `SMTP is not configured. The 6-digit verification code was logged in the API server console${status.maskedEmail ? ` for ${status.maskedEmail}` : ""}.`;
  }
  if (status.deliveryMode === "console_fallback") {
    return "Local SMTP network unreachable — 6-digit verification code logged in the local API server console. Live email delivery from contact@sundentalhouse.co.in activates automatically on Vercel.";
  }
  return `6-digit verification code sent to ${status.maskedEmail || "your email"}.`;
}

type PortalUser = {
  id: string;
  name: string;
  email: string;
  role: "ROOT_ADMIN" | "STAFF_VIEWER";
  mustChangePassword: boolean;
};

type ReceptionAppointment = {
  eToken: string;
  patientName: string;
  age?: number;
  treatment: string;
  assignedSlotAt: string | null;
  assignedDateTime: string;
  visitType: string;
  priority: string;
  visitStatus: string;
};

const preferredSlotTimes: Record<string, string> = {
  Morning: "10:00",
  Afternoon: "14:00",
  Evening: "18:00",
};

function initialSlotInput(appointment?: Pick<Appointment, "assignedSlotAt" | "assignedDateTime" | "preferredDate" | "preferredSlot">) {
  if (!appointment) return "";
  const savedSlot = clinicDateTimeInputValue(appointment.assignedSlotAt || appointment.assignedDateTime);
  if (savedSlot) return savedSlot;
  return /^\d{4}-\d{2}-\d{2}$/.test(appointment.preferredDate)
    ? `${appointment.preferredDate}T${preferredSlotTimes[appointment.preferredSlot] || "10:00"}`
    : "";
}

const SESSION_TOKEN_KEY = "sdh-portal-session-token";
const ROOT_ADMIN_EMAIL = "diwakarpathangay@gmail.com";
const emptySummary: DashboardSummary = {
  pendingETokens: 0,
  confirmedToday: 0,
  publishedCases: 0,
  publishedBlogs: 0,
};

function formatCreatedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

function SecuritySettings({
  token,
  mustChangePassword,
  currentAdminEmail,
  onChanged,
  onAdminEmailChanged,
}: {
  token: string;
  mustChangePassword: boolean;
  currentAdminEmail: string;
  onChanged: () => Promise<void>;
  onAdminEmailChanged: (token: string, email: string) => void;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [staffUsers, setStaffUsers] = useState<Array<{ id: string; name: string; email: string; isActive: boolean }>>([]);
  const [staffDraft, setStaffDraft] = useState({ name: "", email: "", password: "" });
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({});
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpMasked, setEmailOtpMasked] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const loadStaffUsers = async () => {
    const response = await fetch("/api/doctor/users", { headers: { Authorization: `Bearer ${token}` } });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Unable to load staff users.");
    setStaffUsers(result.users);
  };

  useEffect(() => {
    if (mustChangePassword) return;
    void loadStaffUsers().catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Unable to load staff users."));
  }, [token, mustChangePassword]);

  const updatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 6 || newPassword.length > 128) {
      setError("New password/PIN must contain 6 to 128 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password/PIN and confirmation do not match.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/doctor/change-password", {
        method: "POST",
        headers,
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to update the password/PIN.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice("Password/PIN updated successfully.");
      await onChanged();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update the password/PIN.");
    } finally {
      setSaving(false);
    }
  };

  const requestAdminEmailOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const response = await fetch("/api/doctor/change-admin-email", {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "request",
          newEmail: newAdminEmail,
          currentPassword,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to send the email verification OTP.");
      setEmailOtpSent(true);
      setEmailOtpMasked(result.maskedEmail);
      setEmailOtp("");
      setNotice(otpDeliveryStatusMessage(result));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to send the email verification OTP.");
    } finally {
      setSaving(false);
    }
  };

  const confirmAdminEmailOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const response = await fetch("/api/doctor/change-admin-email", {
        method: "POST",
        headers,
        body: JSON.stringify({ action: "confirm", otp: emailOtp }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to confirm the new admin email.");
      onAdminEmailChanged(result.token, result.user.email);
      setEmailOtp("");
      setEmailOtpSent(false);
      setNewAdminEmail("");
      setNotice(`Root Admin login and OTP email updated to ${result.maskedEmail}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to confirm the new admin email.");
    } finally {
      setSaving(false);
    }
  };

  const createStaffUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const response = await fetch("/api/doctor/users", {
        method: "POST",
        headers,
        body: JSON.stringify(staffDraft),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to create staff account.");
      setStaffDraft({ name: "", email: "", password: "" });
      setNotice(`Staff account created for ${result.user.email}.`);
      await loadStaffUsers();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to create staff account.");
    } finally {
      setSaving(false);
    }
  };

  const updateStaffUser = async (id: string, update: { isActive?: boolean; password?: string }) => {
    setError("");
    setSaving(true);
    try {
      const response = await fetch(`/api/doctor/users/${id}`, {
        method: "PUT",
        headers,
        body: JSON.stringify(update),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to update staff account.");
      setResetPasswords((current) => ({ ...current, [id]: "" }));
      setNotice(update.password ? `Password reset for ${result.user.email}.` : `${result.user.email} ${result.user.isActive ? "enabled" : "disabled"}.`);
      await loadStaffUsers();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update staff account.");
    } finally {
      setSaving(false);
    }
  };

  const deleteStaffUser = async (user: (typeof staffUsers)[number]) => {
    if (!window.confirm(`Remove the staff account for ${user.email}?`)) return;
    setError("");
    try {
      const response = await fetch(`/api/doctor/users/${user.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      const result = response.status === 204 ? {} : await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to remove staff account.");
      setNotice(`Staff account removed for ${user.email}.`);
      await loadStaffUsers();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to remove staff account.");
    }
  };

  return (
    <section className="cms-editor-card security-card">
      <div className="cms-editor-heading">
        <div>
          <span className="security-icon"><ShieldCheck size={19} /></span>
          <h3>Root Admin Security</h3>
          <p>Manage the owner password and view-only reception accounts.</p>
        </div>
      </div>
      {mustChangePassword && (
        <div className="security-warning" role="status">
          You are using the initial password/PIN. Change it before managing clinic content.
        </div>
      )}
      <form className="security-form" onSubmit={updatePassword}>
        <label className="form-field"><span>Current password / PIN</span><input autoComplete="current-password" onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} /></label>
        <label className="form-field"><span>New password / PIN (minimum 6 characters)</span><input autoComplete="new-password" minLength={6} onChange={(event) => setNewPassword(event.target.value)} required type="password" value={newPassword} /></label>
        <label className="form-field"><span>Confirm new password / PIN</span><input autoComplete="new-password" minLength={6} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} /></label>
        {error && <p className="portal-error" role="alert"><CircleAlert size={16} /> {error}</p>}
        {notice && <p className="portal-notice" role="status"><Check size={16} /> {notice}</p>}
        <button className="button button-primary" disabled={saving} type="submit">
          <ShieldCheck size={16} /> {saving ? "Saving…" : "Change Password / PIN"}
        </button>
      </form>

      {!mustChangePassword && (
        <section className="admin-email-card">
          <div className="cms-editor-heading">
            <div>
              <h3>Root Admin Login &amp; OTP Email</h3>
              <p>Current login email: <strong>{currentAdminEmail}</strong></p>
            </div>
          </div>
          {!emailOtpSent ? (
            <form className="admin-email-form" onSubmit={requestAdminEmailOtp}>
              <label className="form-field"><span>New Admin Email</span><input autoComplete="email" onChange={(event) => setNewAdminEmail(event.target.value)} required type="email" value={newAdminEmail} /></label>
              <label className="form-field"><span>Confirm with Current Password / PIN</span><input autoComplete="current-password" onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} /></label>
              <button className="button button-primary" disabled={saving || !newAdminEmail.trim() || !currentPassword} type="submit"><Mail size={16} /> Send Verification OTP to New Email</button>
            </form>
          ) : (
            <form className="admin-email-form" onSubmit={confirmAdminEmailOtp}>
              <p className="portal-notice" role="status">Verification code sent to <strong>{emailOtpMasked}</strong>.</p>
              <label className="form-field"><span>6-digit verification code</span><input autoComplete="one-time-code" inputMode="numeric" maxLength={6} onChange={(event) => setEmailOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} pattern="[0-9]{6}" required type="text" value={emailOtp} /></label>
              <div className="portal-otp-actions">
                <button className="workflow-subtle-action" disabled={saving} onClick={() => {
                  setEmailOtpSent(false);
                  setEmailOtp("");
                }} type="button">Back</button>
                <button className="button button-primary" disabled={saving || emailOtp.length !== 6} type="submit">Confirm &amp; Update Admin Email</button>
              </div>
            </form>
          )}
        </section>
      )}

      {!mustChangePassword && <div className="staff-user-manager">
        <h3>Staff &amp; Reception Users</h3>
        <form className="staff-user-create-form" onSubmit={(event) => void createStaffUser(event)}>
          <label className="form-field"><span>Name</span><input autoComplete="name" onChange={(event) => setStaffDraft((current) => ({ ...current, name: event.target.value }))} required value={staffDraft.name} /></label>
          <label className="form-field"><span>Staff email (OTP destination)</span><input autoComplete="email" onChange={(event) => setStaffDraft((current) => ({ ...current, email: event.target.value }))} required type="email" value={staffDraft.email} /></label>
          <label className="form-field"><span>Initial password / PIN</span><input autoComplete="new-password" minLength={6} onChange={(event) => setStaffDraft((current) => ({ ...current, password: event.target.value }))} required type="password" value={staffDraft.password} /></label>
          <button className="button button-primary" disabled={saving} type="submit"><UserRound size={16} /> Add Staff User</button>
        </form>
        <div className="staff-user-list">
          {staffUsers.length === 0 ? <p>No staff accounts have been added.</p> : staffUsers.map((user) => (
            <article className="staff-user-row" key={user.id}>
              <div><strong>{user.name}</strong><span>{user.email}</span><small>{user.isActive ? "Active · View-only" : "Disabled"}</small></div>
              <div className="staff-user-actions">
                <button className="button button-secondary" disabled={saving} onClick={() => void updateStaffUser(user.id, { isActive: !user.isActive })} type="button">{user.isActive ? "Disable" : "Enable"}</button>
                <input aria-label={`New password for ${user.email}`} minLength={6} onChange={(event) => setResetPasswords((current) => ({ ...current, [user.id]: event.target.value }))} placeholder="New password/PIN" type="password" value={resetPasswords[user.id] ?? ""} />
                <button className="button button-secondary" disabled={saving || (resetPasswords[user.id] ?? "").length < 6} onClick={() => void updateStaffUser(user.id, { password: resetPasswords[user.id] })} type="button">Reset password</button>
                <button className="workflow-subtle-action" disabled={saving} onClick={() => void deleteStaffUser(user)} type="button">Remove</button>
              </div>
            </article>
          ))}
        </div>
      </div>}
    </section>
  );
}
function ReceptionQueueBoard({
  appointments,
  loading,
  error,
}: {
  appointments: ReceptionAppointment[];
  loading: boolean;
  error: string;
}) {
  const confirmed = appointments
    .filter((appointment) => appointment.visitStatus === "Confirmed")
    .sort((left, right) => {
      const leftTime = new Date(left.assignedSlotAt || left.assignedDateTime || 0).getTime();
      const rightTime = new Date(right.assignedSlotAt || right.assignedDateTime || 0).getTime();
      return leftTime - rightTime;
    });
  const visited = appointments.filter((appointment) =>
    ["Visited/Completed", "Follow-up Needed"].includes(appointment.visitStatus),
  );
  const pending = appointments.filter((appointment) =>
    ["Pending", "Did Not Visit"].includes(appointment.visitStatus),
  );
  const groups = [
    { title: "Up Next / In Line Now", items: confirmed, accent: "reception-confirmed" },
    { title: "Arrived / Completed & Follow-ups", items: visited, accent: "reception-visited" },
    { title: "Pending Confirmation / Did Not Visit", items: pending, accent: "reception-pending" },
  ];

  return (
    <section className="reception-board">
      <header className="reception-board-heading">
        <div><span className="portal-overline"><Clock3 size={15} /> Today's live E-Token line</span><h1>Reception Desk</h1><p>Read-only view for today's clinic queue. Patient details and appointment controls are hidden.</p></div>
        <span className="staff-view-only-badge">View-Only Staff Access</span>
      </header>
      {error && <p className="portal-error" role="alert"><CircleAlert size={16} /> {error}</p>}
      {loading && appointments.length === 0 ? <div className="portal-empty"><span className="small-loader" /> Loading today's queue…</div> : (
        <div className="reception-queue-groups">
          {groups.map((group) => (
            <section className={`reception-queue-section ${group.accent}`} key={group.title}>
              <header><h2>{group.title}</h2><span>{group.items.length}</span></header>
              {group.items.length === 0 ? <p className="reception-empty">No patients in this section.</p> : (
                <div className="reception-queue-list">
                  {group.items.map((appointment, index) => (
                    <article className={`reception-queue-card ${group.accent} ${group.title.startsWith("Up Next") && index === 0 ? "reception-next-patient" : ""}`} key={appointment.eToken}>
                      <span className="admin-token">{appointment.eToken}</span>
                      <div className="reception-patient-info">
                        <strong>{appointment.patientName}{appointment.age !== undefined ? ` · ${appointment.age} yrs` : ""}</strong>
                        <span>{appointment.treatment}</span>
                      </div>
                      <div className="reception-slot-info">
                        <strong>{formatClinicDateTime(appointment.assignedSlotAt || appointment.assignedDateTime) || "Time not assigned"}</strong>
                        <span>{appointment.visitType} · {appointment.priority} priority</span>
                      </div>
                      <span className={`status-pill status-${appointment.visitStatus.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{appointment.visitStatus}</span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

export function DoctorPortal() {
  const clinicProfile = useClinicProfile();
  const { clinicPhone, clinicName, phoneDisplay, whatsappNumber, addressLine1, addressLine2 } = clinicProfile;
  const displayClinicPhone = formatClinicPhone(phoneDisplay || clinicPhone);
  const [activeTab, setActiveTab] = useState<PortalTab>("appointments");
  const [loginEmail, setLoginEmail] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpEmail, setOtpEmail] = useState("");
  const [otpMaskedEmail, setOtpMaskedEmail] = useState("");
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<"email" | "console_fallback" | "console_unconfigured">("console_unconfigured");
  const [otpSmtpConfigured, setOtpSmtpConfigured] = useState(false);
  const [loginStep, setLoginStep] = useState<"credentials" | "otp">("credentials");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [adminPin, setAdminPin] = useState("");
  const [portalUser, setPortalUser] = useState<PortalUser | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [sessionChecking, setSessionChecking] = useState(
    () => Boolean(sessionStorage.getItem(SESSION_TOKEN_KEY)),
  );
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [receptionQueue, setReceptionQueue] = useState<ReceptionAppointment[]>([]);
  const [summary, setSummary] = useState<DashboardSummary>(emptySummary);
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, AppointmentDraft>>({});
  const [notifyPatient, setNotifyPatient] = useState<Record<string, boolean>>({});
  const [rescheduleOpenId, setRescheduleOpenId] = useState("");
  const [followUpOpenId, setFollowUpOpenId] = useState("");
  const [visitOutcomeOpenId, setVisitOutcomeOpenId] = useState("");
  const [moreOptionsOpenId, setMoreOptionsOpenId] = useState("");
  const [reopenOpenId, setReopenOpenId] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState("");
  const [deleteCandidate, setDeleteCandidate] = useState<Appointment | null>(null);
  const [emailCandidate, setEmailCandidate] = useState<Appointment | null>(null);
  const [emailDraft, setEmailDraft] = useState({ subject: "", message: "" });
  const [emailSending, setEmailSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAppointments = async (
    pin: string,
    date = dateFilter,
    status = statusFilter,
    query = search,
  ) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (date) params.set("date", date);
      if (status === "Pending") params.set("status", "Pending Doctor Slot");
      else if (status !== "All" && status !== "Confirmed") params.set("status", status);
      if (query.trim()) params.set("search", query.trim());
      const response = await fetch(`/api/admin/appointments?${params.toString()}`, {
        headers: { Authorization: `Bearer ${pin}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to load appointments.");
      setAppointments(result.appointments as Appointment[]);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "The doctor dashboard is temporarily unavailable.",
      );
      throw requestError;
    } finally {
      setLoading(false);
    }
  };

  const loadSummary = async (pin: string) => {
    const response = await fetch("/api/admin/summary", {
      headers: { Authorization: `Bearer ${pin}` },
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Dashboard counters are unavailable.");
    setSummary(result as DashboardSummary);
  };

  const loadDashboard = async (pin: string) => {
    try {
      await Promise.all([loadAppointments(pin), loadSummary(pin)]);
      setError("");
    } catch (requestError) {
      if (requestError instanceof Error) setError(requestError.message);
    }
  };

  const loadReceptionQueue = async (token: string) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/doctor/appointments", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to load today's reception queue.");
      setReceptionQueue(result.appointments as ReceptionAppointment[]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Today's reception queue is unavailable.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!adminPin) return;
    const refresh = () => {
      if (portalUser?.role === "STAFF_VIEWER") {
        void loadReceptionQueue(adminPin);
      } else {
        void Promise.all([loadAppointments(adminPin, "", "All", ""), loadSummary(adminPin)]).catch(() => undefined);
      }
    };
    window.addEventListener("sdh-catalog-update", refresh);
    const timer = window.setInterval(refresh, portalUser?.role === "STAFF_VIEWER" ? 30_000 : 60_000);
    return () => {
      window.removeEventListener("sdh-catalog-update", refresh);
      window.clearInterval(timer);
    };
  }, [adminPin, portalUser?.role]);

  useEffect(() => {
    sessionStorage.removeItem("sdh-doctor-session-pin");
    sessionStorage.removeItem("sdh-doctor-session-id");
    const savedToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!savedToken) {
      setSessionChecking(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/auth/session", {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Your portal session has expired.");
        if (!active) return;
        setAdminPin(savedToken);
        setPortalUser(result.user as PortalUser);
        setMustChangePassword(Boolean(result.user.mustChangePassword));
        if (result.user.role === "ROOT_ADMIN" && result.user.mustChangePassword) {
          setActiveTab("security");
        } else if (result.user.role === "STAFF_VIEWER") {
          await loadReceptionQueue(savedToken);
        } else {
          await loadDashboard(savedToken);
        }
      } catch {
        if (active) {
          sessionStorage.removeItem(SESSION_TOKEN_KEY);
          setAdminPin("");
          setError("Your portal session has expired. Please sign in again.");
        }
      } finally {
        if (active) setSessionChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!resendCooldown) return;
    const timer = window.setTimeout(() => setResendCooldown((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const requestOtp = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    const enteredEmail = loginEmail.trim().toLowerCase();
    const normalizedEmail = enteredEmail === "dr001" ? ROOT_ADMIN_EMAIL : enteredEmail;
    try {
      const response = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, password: passwordInput }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to send the verification code.");
      setOtpEmail(result.loginEmail || normalizedEmail);
      setOtpMaskedEmail(result.maskedEmail || result.email);
      setOtpDeliveryMode(result.deliveryMode || (result.delivery === "email" ? "email" : "console_unconfigured"));
      setOtpSmtpConfigured(Boolean(result.smtpConfigured));
      setOtpInput("");
      setLoginStep("otp");
      setResendCooldown(30);
      setNotice(otpDeliveryStatusMessage({
        ...result,
        maskedEmail: result.maskedEmail || result.email,
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Email verification is unavailable.");
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: otpEmail, otp: otpInput }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "The verification code was not accepted.");
      sessionStorage.setItem(SESSION_TOKEN_KEY, result.token);
      setAdminPin(result.token);
      setPortalUser(result.user as PortalUser);
      setPasswordInput("");
      setOtpInput("");
      setMustChangePassword(Boolean(result.mustChangePassword));
      setLoginStep("credentials");
      if (result.user.role === "ROOT_ADMIN" && result.mustChangePassword) {
        setActiveTab("security");
        setNotice("Initial password/PIN accepted. Change it now to unlock the dashboard.");
      } else if (result.user.role === "STAFF_VIEWER") {
        setActiveTab("appointments");
        await loadReceptionQueue(result.token);
      } else {
        setActiveTab("appointments");
        await loadDashboard(result.token);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Email verification is unavailable.");
    } finally {
      setLoading(false);
    }
  };

  const updateDraft = (id: string, field: "assignedSlotAt" | "doctorRemarks", value: string) => {
    const appointment = appointments.find((item) => item._id === id);
    setDrafts((current) => ({
      ...current,
      [id]: {
        assignedSlotAt:
          field === "assignedSlotAt"
            ? value
            : current[id]?.assignedSlotAt ?? initialSlotInput(appointment),
        doctorRemarks:
          field === "doctorRemarks"
            ? value
            : current[id]?.doctorRemarks ?? appointment?.doctorRemarks ?? "",
        rescheduleDateTime: current[id]?.rescheduleDateTime ?? initialSlotInput(appointment),
        rescheduleReason: current[id]?.rescheduleReason ?? appointments.find((item) => item._id === id)?.rescheduleReason ?? "",
        followUpSlotAt: current[id]?.followUpSlotAt ?? "",
      },
    }));
  };

  const updateRescheduleDraft = (id: string, field: "rescheduleDateTime" | "rescheduleReason", value: string) => {
    setDrafts((current) => ({
      ...current,
      [id]: {
        assignedSlotAt: current[id]?.assignedSlotAt ?? initialSlotInput(appointments.find((item) => item._id === id)),
        doctorRemarks: current[id]?.doctorRemarks ?? appointments.find((item) => item._id === id)?.doctorRemarks ?? "",
        rescheduleDateTime: field === "rescheduleDateTime" ? value : current[id]?.rescheduleDateTime ?? "",
        rescheduleReason: field === "rescheduleReason" ? value : current[id]?.rescheduleReason ?? "",
        followUpSlotAt: current[id]?.followUpSlotAt ?? "",
      },
    }));
  };

  const updateFollowUpDraft = (id: string, value: string) => {
    setDrafts((current) => ({
      ...current,
      [id]: {
        assignedSlotAt: current[id]?.assignedSlotAt ?? "",
        doctorRemarks: current[id]?.doctorRemarks ?? appointments.find((item) => item._id === id)?.doctorRemarks ?? "",
        rescheduleDateTime: current[id]?.rescheduleDateTime ?? "",
        rescheduleReason: current[id]?.rescheduleReason ?? "",
        followUpSlotAt: value,
      },
    }));
  };

  const openPatientEmail = (appointment: Appointment) => {
    setEmailCandidate(appointment);
    setEmailDraft({
      subject: `Sun Dental House appointment update [${appointment.eToken}]`,
      message: `Hello ${appointment.patientName},\n\n`,
    });
  };

  const applyEmailTemplate = (template: "confirmation" | "care" | "follow-up") => {
    if (!emailCandidate) return;
    if (template === "confirmation") {
      setEmailDraft({
        subject: `Sun Dental House appointment confirmation [${emailCandidate.eToken}]`,
        message: `Hello ${emailCandidate.patientName},\n\nYour Sun Dental House appointment details have been updated. Please contact the clinic if you need any changes.\n\nE-Token: ${emailCandidate.eToken}\nTreatment: ${emailCandidate.service}\n`,
      });
    } else if (template === "care") {
      setEmailDraft({
        subject: `Post-procedure care instructions [${emailCandidate.eToken}]`,
        message: `Hello ${emailCandidate.patientName},\n\nPlease follow these post-treatment care instructions:\n\n• Avoid hard or very hot food as advised.\n• Take medicines exactly as prescribed.\n• Contact the clinic if you have severe pain, swelling, bleeding, or fever.\n\nWarm regards,\nSun Dental House`,
      });
    } else {
      setEmailDraft({
        subject: `Follow-up reminder [${emailCandidate.eToken}]`,
        message: `Hello ${emailCandidate.patientName},\n\nThis is a gentle reminder to schedule or attend your follow-up visit at ${clinicName}.\n\nCall ${displayClinicPhone} for assistance.\n\nWarm regards,\n${clinicName}`,
      });
    }
  };

  const sendPatientEmail = async () => {
    if (!emailCandidate) return;
    setEmailSending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/doctor/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminPin}` },
        body: JSON.stringify({
          patientEmail: emailCandidate.email,
          patientName: emailCandidate.patientName,
          subject: emailDraft.subject,
          message: emailDraft.message,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to send the patient email.");
      if (!result.success) throw new Error(result.message || "The patient email could not be sent.");
      setNotice(`Email sent to ${emailCandidate.patientName}.`);
      setEmailCandidate(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to send the patient email.");
    } finally {
      setEmailSending(false);
    }
  };

  const confirmAppointment = async (appointment: Appointment) => {
    const draft = drafts[appointment._id] ?? {
      assignedSlotAt: initialSlotInput(appointment),
      doctorRemarks: appointment.doctorRemarks,
      rescheduleDateTime: initialSlotInput(appointment),
      rescheduleReason: appointment.rescheduleReason ?? "",
      followUpSlotAt: "",
    };
    const assignedSlotAt = clinicDateTimeToIso(draft.assignedSlotAt);
    if (!assignedSlotAt) {
      setError("Choose the confirmed appointment date and time first.");
      return;
    }
    setSavingId(appointment._id);
    setError("");
    try {
      const response = await fetch(`/api/admin/appointments/${appointment._id}/confirm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminPin}` },
        body: JSON.stringify({ assignedSlotAt, doctorRemarks: draft.doctorRemarks }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to confirm this appointment.");
      await Promise.all([loadAppointments(adminPin, "", "All", ""), loadSummary(adminPin)]);
      setReopenOpenId("");
      setRescheduleOpenId("");
      setNotice(
        result.patientEmailNotification === "failed"
          ? `${appointment.eToken} confirmed. Patient email could not be sent.`
          : `${appointment.eToken} confirmed.`,
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update this appointment.");
    } finally {
      setSavingId("");
    }
  };

  const rescheduleAppointment = async (appointment: Appointment) => {
    const draft = drafts[appointment._id];
    const assignedSlotAt = clinicDateTimeToIso(draft?.rescheduleDateTime ?? "");
    if (!assignedSlotAt || !draft?.rescheduleReason.trim()) {
      setError("Choose the new assigned date and time and enter a reschedule reason.");
      return;
    }
    setSavingId(appointment._id);
    setError("");
    try {
      const response = await fetch(`/api/admin/appointments/${appointment._id}/reschedule`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminPin}` },
        body: JSON.stringify({
          assignedSlotAt,
          reason: draft.rescheduleReason,
          doctorRemarks: draft.doctorRemarks,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to reschedule this appointment.");
      setRescheduleOpenId("");
      await Promise.all([loadAppointments(adminPin, "", "All", ""), loadSummary(adminPin)]);
      setNotice(result.patientEmailNotification === "failed"
        ? `${appointment.eToken} rescheduled. Patient email could not be sent.`
        : `${appointment.eToken} rescheduled.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to reschedule this appointment.");
    } finally {
      setSavingId("");
    }
  };

  const updateStatus = async (
    appointment: Appointment,
    status: "Completed" | "Cancelled" | "Did Not Visit" | "Follow-up Needed",
    nextSlotInput?: string,
  ) => {
    const assignedSlotAt = nextSlotInput ? clinicDateTimeToIso(nextSlotInput) : "";
    if (status === "Follow-up Needed" && !assignedSlotAt) {
      setError("Choose the date and time for the next follow-up visit.");
      return;
    }
    setSavingId(appointment._id);
    setError("");
    try {
      const response = await fetch(`/api/admin/appointments/${appointment._id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminPin}` },
        body: JSON.stringify({
          status,
          ...(assignedSlotAt ? { assignedSlotAt } : {}),
          doctorRemarks: drafts[appointment._id]?.doctorRemarks ?? appointment.doctorRemarks,
          notifyPatient: notifyPatient[appointment._id] === true,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to update this appointment.");
      await Promise.all([loadAppointments(adminPin, "", "All", ""), loadSummary(adminPin)]);
      setNotifyPatient((current) => ({ ...current, [appointment._id]: false }));
      setFollowUpOpenId("");
      setVisitOutcomeOpenId("");
      setNotice(result.patientEmailNotification === "failed"
        ? `${appointment.eToken} updated, but its patient email could not be sent.`
        : `${appointment.eToken} marked ${status.toLowerCase()}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update this appointment.");
    } finally {
      setSavingId("");
    }
  };

  const updateMetadata = async (
    appointment: Appointment,
    field: "priority" | "visitType",
    value: "Normal" | "Emergency" | "New Patient" | "Follow-Up",
  ) => {
    const priority = field === "priority" ? value : appointment.priority;
    const visitType = field === "visitType" ? value : appointment.visitType;
    try {
      const response = await fetch(`/api/admin/appointments/${appointment._id}/metadata`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminPin}` },
        body: JSON.stringify({ priority, visitType }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to update appointment details.");
      setAppointments((current) => current.map((item) => item._id === appointment._id ? result.appointment : item));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update appointment details.");
    }
  };

  const deleteAppointment = async (appointment: Appointment) => {
    setSavingId(appointment._id);
    setError("");
    try {
      const response = await fetch(`/api/admin/appointments/${appointment._id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminPin}` },
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || "Unable to remove this E-Token.");
      }
      await Promise.all([loadAppointments(adminPin, "", "All", ""), loadSummary(adminPin)]);
      setDeleteCandidate(null);
      setNotice(`${appointment.eToken} permanently removed.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to remove this E-Token.");
    } finally {
      setSavingId("");
    }
  };

  const printSlip = (appointment: Appointment) => {
    document.body.classList.add("print-etoken");
    const printNode = document.getElementById(`etoken-slip-${appointment._id}`);
    printNode?.classList.add("print-etoken-active");
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove("print-etoken");
        printNode?.classList.remove("print-etoken-active");
      }, 500);
    }, 0);
  };

  const updatePasswordSession = async () => {
    setMustChangePassword(false);
    setPortalUser((current) => current ? { ...current, mustChangePassword: false } : current);
    setNotice("Password/PIN updated successfully.");
    setActiveTab("appointments");
    await loadDashboard(adminPin);
  };

  const updateAdminEmailSession = (token: string, email: string) => {
    sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    setAdminPin(token);
    setPortalUser((current) => current ? { ...current, email, mustChangePassword: false } : current);
  };

  const logOut = () => {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem("sdh-doctor-session-pin");
    sessionStorage.removeItem("sdh-doctor-session-id");
    setAdminPin("");
    setPortalUser(null);
    setPasswordInput("");
    setOtpInput("");
    setLoginEmail("");
    setOtpEmail("");
    setOtpMaskedEmail("");
    setLoginStep("credentials");
    setResendCooldown(0);
    setAppointments([]);
    setReceptionQueue([]);
    setSummary(emptySummary);
    setDrafts({});
    setError("");
    setNotice("");
    setMustChangePassword(false);
    setActiveTab("appointments");
  };

  const visibleAppointments = useMemo(() => {
    const query = search.trim().toLowerCase();
    return appointments.filter(
      (appointment) =>
        (!query || appointment.eToken.toLowerCase().includes(query) ||
          appointment.patientName.toLowerCase().includes(query) ||
          appointment.phone.replace(/\s/g, "").toLowerCase().includes(query.replace(/\s/g, ""))) &&
        (!dateFilter || appointment.preferredDate === dateFilter) &&
        (statusFilter === "All" ||
          (statusFilter === "Pending" && ["Pending", "Pending Doctor Slot"].includes(appointment.status)) ||
          (statusFilter === "Confirmed" && ["Confirmed", "Rescheduled"].includes(appointment.status)) ||
          appointment.status === statusFilter),
    );
  }, [appointments, dateFilter, search, statusFilter]);

  const tabs: Array<[PortalTab, string, string]> = [
    ["appointments", "Patient Queue (E-Tokens)", "Review patient requests, confirm appointment slots, and manage follow-ups."],
    ["profile", "Doctor Profile", "Update the public doctor profile, clinic details, and credentials."],
    ["cases", "Cases & Surgeries", "Manage consent-based care journeys and case categories."],
    ["treatments", "Treatments", "Edit treatment information and service categories."],
    ["blogs", "News & Blogs", "Publish clinic articles, videos, and patient education."],
    ["security", "Staff & Security", "Manage the Root Admin password and view-only staff accounts."],
  ];

  return (
    <main className="doctor-portal-page">
      <header className="doctor-workspace-header">
        <div className="doctor-workspace-brand">
          <Link aria-label="Sun Dental House home" className="doctor-workspace-logo" to="/#home">
            <SunDentalLogo className="doctor-workspace-mark" markOnly />
          </Link>
          <span className="doctor-workspace-clinic">SUN DENTAL HOUSE</span>
          <span className="doctor-workspace-divider" />
          <span className="doctor-workspace-badge">Doctor Portal</span>
          <strong>{portalUser?.name || "Dr. Diwakar Rao Pathangay"}</strong>
        </div>
        <div className="doctor-workspace-actions">
          {portalUser?.role === "ROOT_ADMIN" && !mustChangePassword && (
            <>
              <button className="workspace-kpi" onClick={() => setActiveTab("appointments")} type="button">Pending: <strong>{summary.pendingETokens}</strong></button>
              <button className="workspace-kpi" onClick={() => setActiveTab("appointments")} type="button">Confirmed Today: <strong>{summary.confirmedToday}</strong></button>
            </>
          )}
          {portalUser?.role === "ROOT_ADMIN" && !mustChangePassword && (
            <button className="workspace-action workspace-security-action" onClick={() => setActiveTab("security")} type="button"><ShieldCheck size={16} /><span>Security</span></button>
          )}
          <a className="workspace-action" href="/#doctor" rel="noreferrer" target="_blank"><ArrowUpRight size={16} /><span>View Live Site</span></a>
          {portalUser?.role === "STAFF_VIEWER" && <span className="workspace-action staff-view-only-badge">View-Only Staff Access</span>}
          {adminPin && (
            <>
              <button aria-label="Refresh queue" className="workspace-action workspace-icon-action" disabled={loading} onClick={() => portalUser?.role === "STAFF_VIEWER" ? void loadReceptionQueue(adminPin) : void loadDashboard(adminPin)} type="button"><RefreshCw className={loading ? "spin-loader" : ""} size={17} /><span>Refresh</span></button>
              <button className="workspace-action workspace-icon-action" onClick={logOut} type="button"><LogOut size={17} /><span>Logout</span></button>
            </>
          )}
        </div>
      </header>

      <section className="container portal-content">
        <AnimatePresence mode="wait" initial={false}>
          {sessionChecking ? (
            <motion.div
              animate={{ opacity: 1 }}
              className="portal-empty"
              exit={{ opacity: 0 }}
              initial={{ opacity: 0 }}
              key="checking"
            >
              <span className="small-loader" /> Verifying your doctor session…
            </motion.div>
          ) : !adminPin ? (
            <motion.form
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className="portal-login-card branded-login-card"
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              key="login"
              onSubmit={loginStep === "otp" ? verifyOtp : requestOtp}
              transition={{ duration: 0.24 }}
            >
              <SunDentalLogo className="portal-login-logo" />
              <span className="portal-login-icon"><ShieldCheck size={22} /></span>
              <h2>{loginStep === "otp" ? "Email verification" : "Doctor Portal sign-in"}</h2>
              <p>{loginStep === "otp"
                ? otpDeliveryStatusMessage({
                  deliveryMode: otpDeliveryMode,
                  smtpConfigured: otpSmtpConfigured,
                  maskedEmail: otpMaskedEmail,
                })
                : "Sign in with your registered email and password/PIN. A one-time code will be sent or logged according to the server SMTP configuration."}</p>
              {loginStep === "credentials" ? (
                <>
                  <label className="form-field">
                    <span>Email</span>
                    <input
                      autoComplete="username"
                      onChange={(event) => setLoginEmail(event.target.value)}
                      placeholder="diwakarpathangay@gmail.com"
                      required
                      inputMode="email"
                      type="text"
                      value={loginEmail}
                    />
                  </label>
                  <label className="form-field">
                    <span>Password / Security PIN</span>
                    <input autoComplete="current-password" onChange={(event) => setPasswordInput(event.target.value)} required type="password" value={passwordInput} />
                  </label>
                </>
              ) : (
                <>
                  <label className="form-field">
                    <span>6-digit verification code</span>
                    <input
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      maxLength={6}
                      onChange={(event) => setOtpInput(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      pattern="[0-9]{6}"
                      required
                      type="text"
                      value={otpInput}
                    />
                  </label>
                  <div className="portal-otp-actions">
                    <button className="workflow-subtle-action" disabled={loading} onClick={() => {
                      setLoginStep("credentials");
                      setOtpInput("");
                      setError("");
                    }} type="button">Back</button>
                    <button className="workflow-subtle-action" disabled={loading || resendCooldown > 0} onClick={() => void requestOtp()} type="button">
                      {resendCooldown ? `Resend OTP in ${resendCooldown}s` : "Resend OTP"}
                    </button>
                  </div>
                </>
              )}
              {error && <p className="portal-error" role="alert"><CircleAlert size={16} /> {error}</p>}
              {notice && <p className="portal-notice" role="status"><Check size={16} /> {notice}</p>}
              <button className="button button-primary" disabled={loading} type="submit">
                {loading
                  ? loginStep === "otp" ? "Verifying…" : "Sending code…"
                  : loginStep === "otp" ? "Confirm OTP & Sign In" : "Verify & Send Email OTP"}
              </button>
            </motion.form>
          ) : (
            <motion.div
              animate={{ opacity: 1, y: 0 }}
              className="portal-dashboard"
              exit={{ opacity: 0, y: -10 }}
              initial={{ opacity: 0, y: 12 }}
              key="dashboard"
              transition={{ duration: 0.22 }}
            >
              {portalUser?.role === "STAFF_VIEWER" ? (
                <ReceptionQueueBoard appointments={receptionQueue} error={error} loading={loading} />
              ) : (
                <>
              <div aria-label="Doctor portal sections" className="doctor-portal-tabs" role="tablist">
                {tabs.map(([tab, label]) => (
                  <button
                    aria-selected={activeTab === tab}
                    className={activeTab === tab ? "active" : ""}
                    disabled={mustChangePassword}
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    role="tab"
                    type="button"
                  >
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="portal-section-heading">
                <div>
                  <span className="portal-overline"><ShieldCheck size={15} /> Protected clinic workspace</span>
                  <h1>{activeTab === "appointments" ? "Patient Queue" : tabs.find(([tab]) => tab === activeTab)?.[1]}</h1>
                  <p>{tabs.find(([tab]) => tab === activeTab)?.[2] ?? "Manage the clinic workspace."}</p>
                </div>
                {activeTab === "appointments" && <span className="queue-count">{appointments.length} appointments</span>}
              </div>

              {activeTab === "security" ? (
                <SecuritySettings
                  token={adminPin}
                  mustChangePassword={mustChangePassword}
                  currentAdminEmail={portalUser?.email || ROOT_ADMIN_EMAIL}
                  onChanged={updatePasswordSession}
                  onAdminEmailChanged={updateAdminEmailSession}
                />
              ) : mustChangePassword ? (
                <div className="security-warning" role="alert">Change the initial password/PIN to unlock clinic management.</div>
              ) : activeTab === "appointments" ? (
                <>
                  <div className="portal-filters">
                    <label className="form-field">
                      <span>Search</span>
                      <input
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Token, patient name, or mobile..."
                        type="search"
                        value={search}
                      />
                    </label>
                    <label className="form-field">
                      <span>Preferred date</span>
                      <span className="portal-date-input"><CalendarDays size={16} /><input onChange={(event) => setDateFilter(event.target.value)} type="date" value={dateFilter} /></span>
                    </label>
                    <div aria-label="Filter by appointment status" className="queue-status-filters" role="group">
                      {[
                        ["All", "All"],
                        ["Pending", "Pending (Action Needed)"],
                        ["Confirmed", "Confirmed (Upcoming)"],
                        ["Follow-up Needed", "Follow-up Needed"],
                        ["Completed", "Completed (Closed)"],
                        ["Did Not Visit", "Did Not Visit"],
                        ["Cancelled", "Cancelled"],
                      ].map(([status, label]) => (
                        <button aria-pressed={statusFilter === status} className={statusFilter === status ? "active" : ""} key={status} onClick={() => setStatusFilter(status)} type="button">{label}</button>
                      ))}
                    </div>
                    <button className="queue-clear-button" onClick={() => {
                      setSearch("");
                      setDateFilter("");
                      setStatusFilter("All");
                      void loadAppointments(adminPin, "", "All", "");
                    }} type="button">Clear</button>
                  </div>

                  {error && <p className="portal-error" role="alert"><CircleAlert size={16} /> {error}</p>}
                  {notice && <p className="portal-notice" role="status"><Check size={16} /> {notice}</p>}

                  {loading ? (
                    <div className="portal-empty"><span className="small-loader" /> Loading appointment requests…</div>
                  ) : visibleAppointments.length === 0 ? (
                    <div className="portal-empty">
                      <CalendarDays size={25} />
                      <strong>{search ? "No requests match this search" : "No appointment requests found"}</strong>
                      <span>Try a different E-Token, phone number, date, or status filter.</span>
                    </div>
                  ) : (
                    <div className="appointment-admin-list">
                      {visibleAppointments.map((appointment) => {
                        const draft = drafts[appointment._id] ?? {
                          assignedSlotAt: initialSlotInput(appointment),
                          doctorRemarks: appointment.doctorRemarks,
                          rescheduleDateTime: clinicDateTimeInputValue(appointment.assignedSlotAt || appointment.assignedDateTime),
                          rescheduleReason: appointment.rescheduleReason,
                          followUpSlotAt: "",
                        };
                        const saving = savingId === appointment._id;
                        const localPhoneDigits = appointment.phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
                        const phoneDigits = sanitizeWhatsAppNumber(whatsappNumber) || `91${localPhoneDigits}`;
                        const appointmentTime = formatClinicDateTime(appointment.assignedSlotAt || appointment.assignedDateTime) || `${appointment.preferredDate} · ${appointment.preferredSlot}`;
                        const isMissedVisit = appointment.status === "Did Not Visit";
                        const isFollowUp = appointment.status === "Follow-up Needed";
                        const isPending = ["Pending", "Pending Doctor Slot"].includes(appointment.status);
                        const isConfirmed = ["Confirmed", "Rescheduled"].includes(appointment.status);
                        const isTerminal = ["Completed", "Did Not Visit", "Cancelled"].includes(appointment.status);
                        const alertMessage = isMissedVisit
                          ? `Warm greetings from ${clinicName}, ${appointment.patientName}. We noticed you couldn't make it for your appointment (Token #${appointment.eToken}) on ${appointmentTime}. We hope everything is well with you! Whenever you're ready, simply reply here or call ${displayClinicPhone} and we will gladly arrange a comfortable new time for your visit with Dr. Diwakar Rao Pathangay.`
                          : isFollowUp
                            ? `Hello ${appointment.patientName}, your next follow-up visit at ${clinicName} is scheduled for ${appointmentTime}. E-Token: ${appointment.eToken}. We look forward to seeing you with Dr. Diwakar Rao Pathangay at ${addressLine1} ${addressLine2}. Call ${displayClinicPhone} if you need help.`
                            : isTerminal
                              ? `Warm greetings from ${clinicName}, ${appointment.patientName}. We are contacting you about E-Token ${appointment.eToken} (${appointment.status.toLowerCase()}). Please call ${displayClinicPhone} if you would like to discuss your appointment or arrange another visit with Dr. Diwakar Rao Pathangay.`
                              : `Warm greetings from ${clinicName}, ${appointment.patientName}. Your appointment with Dr. Diwakar Rao Pathangay is confirmed for ${appointmentTime}. E-Token: ${appointment.eToken}. Location: ${addressLine1} ${addressLine2}. Call ${displayClinicPhone} if you need any help.`;
                        const whatsappMessage = encodeURIComponent(alertMessage);
                        const smsPhone = `+${phoneDigits}`;
                        const slotDate = parseClinicDateTime(appointment.assignedSlotAt || appointment.assignedDateTime);
                        const slotPassed = isConfirmed && Boolean(slotDate && slotDate.getTime() < Date.now());
                        const googleCalendarUrl = buildGoogleCalendarUrl(appointment, clinicProfile);
                        return (
                          <article className="admin-appointment-card" key={appointment._id}>
                            <header className="admin-card-header">
                              <div>
                                <span className="admin-token">{appointment.eToken}</span>
                                <strong className={`status-pill status-${appointment.status.toLowerCase().replace(/ /g, "-")}`}>{appointment.status}</strong>
                                <small>Requested {formatCreatedAt(appointment.createdAt)}</small>
                              </div>
                              <button aria-label={`Delete ${appointment.eToken}`} className="appointment-delete-button" disabled={saving} onClick={() => setDeleteCandidate(appointment)} title="Delete E-Token" type="button"><Trash2 size={17} /></button>
                            </header>
                            <div className="admin-patient-grid">
                              <section className="queue-summary-column">
                                <span className="queue-column-label">Patient</span>
                                <div className="admin-patient-main">
                                  <h3><UserRound size={17} /> {appointment.patientName} {appointment.age !== undefined && <span>· {appointment.age} yrs</span>}</h3>
                                  <a href={`tel:${appointment.phone}`}><Phone size={14} /> {appointment.phone}</a>
                                  {appointment.email && <a href={`mailto:${appointment.email}`}><Mail size={14} /> {appointment.email}</a>}
                                </div>
                              </section>
                              <section className="queue-summary-column">
                                <span className="queue-column-label">Visit details</span>
                                <div className="queue-visit-details">
                                  <div className="queue-detail-line"><small>Treatment</small><strong>{appointment.service}</strong></div>
                                  <div className="queue-detail-line"><small>Preferred</small><strong>{appointment.preferredDate} · {appointment.preferredSlot}</strong></div>
                                  <div className="appointment-meta-tags">
                                    <span className={`priority-pill ${appointment.priority !== "Emergency" ? "priority-normal" : ""}`}>{appointment.priority || "Normal"} priority</span>
                                    <span className="visit-pill">{appointment.visitType || "New Patient"}</span>
                                    <button aria-expanded={moreOptionsOpenId === appointment._id} className="more-options-toggle" onClick={() => setMoreOptionsOpenId((current) => current === appointment._id ? "" : appointment._id)} type="button">
                                      {moreOptionsOpenId === appointment._id ? "Hide options" : "More options"}
                                    </button>
                                  </div>
                                  {moreOptionsOpenId === appointment._id && <div className="queue-inline-selects">
                                    <label className="form-field compact-admin-field"><span>Priority</span><select onChange={(event) => void updateMetadata(appointment, "priority", event.target.value as "Normal" | "Emergency")} value={appointment.priority || "Normal"}><option>Normal</option><option>Emergency</option></select></label>
                                    <label className="form-field compact-admin-field"><span>Visit type</span><select onChange={(event) => void updateMetadata(appointment, "visitType", event.target.value as "New Patient" | "Follow-Up")} value={appointment.visitType || "New Patient"}><option>New Patient</option><option>Follow-Up</option></select></label>
                                  </div>}
                                </div>
                              </section>
                              <section className="queue-summary-column queue-clinical-column">
                                <span className="queue-column-label">Clinical notes &amp; slot</span>
                                <div className="admin-symptoms">
                                  <p>{appointment.symptomsNote || "No symptoms noted"}</p>
                                </div>
                                {appointment.doctorRemarks && <p className="doctor-note-summary"><strong>Doctor note:</strong> {appointment.doctorRemarks}</p>}
                              </section>
                            </div>
                            {isPending && (
                              <section className="clinical-step step-assign">
                                <div className="clinical-step-heading"><span>STEP 1</span><div><h4>Assign &amp; Confirm Slot</h4><p>Choose an exact time to confirm this request and notify the patient.</p></div></div>
                                <div className="clinical-step-fields">
                                  <label className="form-field"><span><Clock3 size={14} /> Assigned date &amp; time</span><input onChange={(event) => updateDraft(appointment._id, "assignedSlotAt", event.target.value)} type="datetime-local" value={draft.assignedSlotAt} /></label>
                                  <label className="form-field"><span>Doctor note <small>Optional</small></span><textarea maxLength={1000} onChange={(event) => updateDraft(appointment._id, "doctorRemarks", event.target.value)} placeholder="Instructions or remarks" rows={2} value={draft.doctorRemarks} /></label>
                                </div>
                                <div className="clinical-step-actions">
                                  <button className="button button-primary" disabled={saving || !draft.assignedSlotAt} onClick={() => void confirmAppointment(appointment)} type="button"><Check size={16} /> {saving ? "Saving…" : "Confirm Slot & Notify Patient"}</button>
                                  <button className="workflow-subtle-action" disabled={saving} onClick={() => {
                                    if (window.confirm(`Cancel ${appointment.eToken} as a cancelled or dummy entry?`)) void updateStatus(appointment, "Cancelled");
                                  }} type="button">Cancel / Dummy Entry</button>
                                  <label className="admin-notify-checkbox"><input checked={notifyPatient[appointment._id] === true} onChange={(event) => setNotifyPatient((current) => ({ ...current, [appointment._id]: event.target.checked }))} type="checkbox" /> Email patient about cancellation</label>
                                </div>
                              </section>
                            )}
                            {isConfirmed && (
                              <>
                                <div className="confirmed-slot-banner"><CalendarDays size={17} /><strong>Confirmed for {appointmentTime}</strong></div>
                                <section className="clinical-step step-outcome">
                                  <div className="clinical-step-heading"><span>STEP 2</span><div><h4>Visit Outcome — Did the patient visit?</h4><p>Choose the next clinical action for this appointment.</p></div></div>
                                  {visitOutcomeOpenId === appointment._id ? (
                                    <div className="visit-outcome-subactions">
                                      <button className="visit-complete-button" disabled={saving} onClick={() => void updateStatus(appointment, "Completed")} type="button">Close Case (Completed)</button>
                                      <button className="visit-followup-button" disabled={saving} onClick={() => setFollowUpOpenId((current) => current === appointment._id ? "" : appointment._id)} type="button">Needs Follow-up</button>
                                      <button className="workflow-subtle-action" onClick={() => setVisitOutcomeOpenId("")} type="button">Back</button>
                                    </div>
                                  ) : (
                                    <div className="visit-outcome-actions">
                                      <button className="visit-complete-button" disabled={saving} onClick={() => setVisitOutcomeOpenId(appointment._id)} type="button">✓ Yes, Patient Visited</button>
                                      <button className="visit-missed-button" disabled={saving} onClick={() => void updateStatus(appointment, "Did Not Visit")} type="button">✕ No, Did Not Visit</button>
                                      <button className="workflow-subtle-action" disabled={saving} onClick={() => {
                                        if (window.confirm(`Cancel ${appointment.eToken}?`)) void updateStatus(appointment, "Cancelled");
                                      }} type="button">Cancel Case</button>
                                    </div>
                                  )}
                                </section>
                              </>
                            )}
                            {isFollowUp && (
                              <>
                                <div className="confirmed-slot-banner follow-up-slot-banner"><CalendarDays size={17} /><strong>Follow-up scheduled for {appointmentTime}</strong></div>
                                <section className="clinical-step step-followup">
                                  <div className="clinical-step-heading"><span>STEP 3</span><div><h4>Did the patient visit for follow-up?</h4><p>Close the treatment plan or schedule the next sitting.</p></div></div>
                                  <div className="visit-outcome-actions">
                                    <button className="visit-complete-button" disabled={saving} onClick={() => void updateStatus(appointment, "Completed")} type="button">Close Case (Completed)</button>
                                    <button className="visit-followup-button" disabled={saving} onClick={() => setFollowUpOpenId((current) => current === appointment._id ? "" : appointment._id)} type="button">Schedule Another Follow-up</button>
                                    <button className="visit-missed-button" disabled={saving} onClick={() => void updateStatus(appointment, "Did Not Visit")} type="button">Did Not Visit</button>
                                  </div>
                                </section>
                              </>
                            )}
                            {isTerminal && (
                              <section className="terminal-outcome-summary">
                                <div><span>Final outcome</span><strong className={`status-pill status-${appointment.status.toLowerCase().replace(/ /g, "-")}`}>{appointment.status}</strong></div>
                                {reopenOpenId === appointment._id ? (
                                  <div className="reopen-slot-row">
                                    <label className="form-field"><span>New appointment date &amp; time</span><input onChange={(event) => updateDraft(appointment._id, "assignedSlotAt", event.target.value)} type="datetime-local" value={draft.assignedSlotAt} /></label>
                                    <button className="button button-primary" disabled={saving || !draft.assignedSlotAt} onClick={() => void confirmAppointment(appointment)} type="button">Reopen &amp; Send New Confirmation</button>
                                  </div>
                                ) : <button className="workflow-subtle-action" disabled={saving} onClick={() => {
                                  updateDraft(appointment._id, "assignedSlotAt", "");
                                  setReopenOpenId(appointment._id);
                                }} type="button">Reopen / Reschedule</button>}
                              </section>
                            )}
                            {slotPassed && (
                              <div className="overdue-slot-alert" role="status">
                                <span>Slot time has passed · Please record the visit outcome below.</span>
                              </div>
                            )}
                            {rescheduleOpenId === appointment._id && (
                              <div className="admin-assignment reschedule-form">
                                <label className="form-field"><span>New assigned date &amp; time</span><input type="datetime-local" onChange={(event) => updateRescheduleDraft(appointment._id, "rescheduleDateTime", event.target.value)} value={draft.rescheduleDateTime} /></label>
                                <label className="form-field"><span>Reschedule reason</span><input maxLength={500} onChange={(event) => updateRescheduleDraft(appointment._id, "rescheduleReason", event.target.value)} placeholder="Emergency priority slot available" value={draft.rescheduleReason} /></label>
                                <button className="button button-primary" disabled={saving || !draft.rescheduleDateTime || !draft.rescheduleReason.trim()} onClick={() => void rescheduleAppointment(appointment)} type="button">Save Rescheduled Slot</button>
                              </div>
                            )}
                            {followUpOpenId === appointment._id && (
                              <div className="follow-up-schedule-row">
                                <label className="form-field"><span>Next follow-up visit date &amp; time</span><input type="datetime-local" onChange={(event) => updateFollowUpDraft(appointment._id, event.target.value)} value={draft.followUpSlotAt} /></label>
                                <button className="button button-primary" disabled={saving || !draft.followUpSlotAt} onClick={() => void updateStatus(appointment, "Follow-up Needed", draft.followUpSlotAt)} type="button">Save &amp; Notify Follow-up</button>
                              </div>
                            )}
                            {(isConfirmed || isFollowUp || isTerminal) && (
                              <footer className="appointment-action-footer workflow-communication-actions">
                                <div className="queue-quick-actions">
                                  <a className="button button-secondary" href={`https://wa.me/${phoneDigits}?text=${whatsappMessage}`} rel="noopener noreferrer" target="_blank"><MessageCircle size={16} /> {isMissedVisit ? "WhatsApp Gentle Check-in" : "WhatsApp Slot Alert"}</a>
                                  {(isFollowUp || isMissedVisit || isConfirmed) && <a className="button button-secondary" href={`sms:${smsPhone}?body=${whatsappMessage}`}><MessageCircle size={16} /> {isMissedVisit ? "SMS Check-in" : "Copy / Send SMS"}</a>}
                                  {appointment.email ? <button className="button button-secondary" disabled={saving} onClick={() => openPatientEmail(appointment)} type="button"><Mail size={16} /> Email Patient</button> : <span className="patient-email-present">No patient email on file</span>}
                                  {(isConfirmed || isFollowUp) && <a className="button button-secondary" href={googleCalendarUrl} rel="noopener noreferrer" target="_blank"><CalendarDays size={16} /> Add to Google Calendar</a>}
                                  {isConfirmed && <button className="button button-secondary" disabled={saving} onClick={() => setRescheduleOpenId((current) => current === appointment._id ? "" : appointment._id)} type="button">Reschedule Slot</button>}
                                  {isTerminal && <button className="button button-secondary" disabled={saving} onClick={() => printSlip(appointment)} type="button"><Printer size={15} /> Print E-Token Slip</button>}
                                </div>
                              </footer>
                            )}
                            <div className="appointment-slip-print" id={`etoken-slip-${appointment._id}`}>
                              <h1>Sun Dental House</h1><h2>Appointment E-Token</h2><strong>{appointment.eToken}</strong>
                              <p>{appointment.patientName} · {appointment.phone}</p><p>{appointment.service}</p>
                              <p>Requested: {appointment.preferredDate} · {appointment.preferredSlot}</p>
                              <p>Status: {appointment.status}{appointment.assignedSlotAt || appointment.assignedDateTime ? ` · ${appointmentTime}` : ""}</p>
                              <small>Call {displayClinicPhone}</small>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : activeTab === "treatments" ? (
                <TreatmentManager adminPin={adminPin} />
              ) : (
                <DoctorCmsTabs activeTab={activeTab} adminPin={adminPin} />
              )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>
      <AnimatePresence>
        {emailCandidate && (
          <motion.div
            animate={{ opacity: 1 }}
            className="cms-modal-backdrop"
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !emailSending) setEmailCandidate(null);
            }}
          >
            <motion.section
              aria-labelledby="send-patient-email-title"
              aria-modal="true"
              className="patient-email-modal"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              role="dialog"
            >
              <button aria-label="Close send email" className="cms-modal-close" disabled={emailSending} onClick={() => setEmailCandidate(null)} type="button"><X size={18} /></button>
              <span className="eyebrow"><span className="eyebrow-dot" /> Secure patient email</span>
              <h2 id="send-patient-email-title">Send Email to {emailCandidate.patientName}</h2>
              <p>To: <strong>{emailCandidate.email}</strong></p>
              <div className="email-template-buttons">
                <button className="button button-secondary" onClick={() => applyEmailTemplate("confirmation")} type="button">Appointment Confirmation</button>
                <button className="button button-secondary" onClick={() => applyEmailTemplate("care")} type="button">Post-Procedure Care</button>
                <button className="button button-secondary" onClick={() => applyEmailTemplate("follow-up")} type="button">Follow-Up Reminder</button>
              </div>
              <label className="form-field"><span>Subject</span><input maxLength={150} onChange={(event) => setEmailDraft((current) => ({ ...current, subject: event.target.value }))} value={emailDraft.subject} /></label>
              <label className="form-field"><span>Message</span><textarea maxLength={5000} onChange={(event) => setEmailDraft((current) => ({ ...current, message: event.target.value }))} rows={8} value={emailDraft.message} /></label>
              {error && <p className="portal-error" role="alert"><CircleAlert size={16} /> {error}</p>}
              <div className="appointment-delete-actions">
                <button className="button button-secondary" disabled={emailSending} onClick={() => setEmailCandidate(null)} type="button">Cancel</button>
                <button className="button button-primary" disabled={emailSending || !emailDraft.subject.trim() || !emailDraft.message.trim()} onClick={() => void sendPatientEmail()} type="button"><Mail size={16} /> {emailSending ? "Sending…" : "Send Email"}</button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {deleteCandidate && (
          <motion.div
            animate={{ opacity: 1 }}
            className="cms-modal-backdrop"
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !savingId) setDeleteCandidate(null);
            }}
          >
            <motion.section
              aria-labelledby="delete-token-title"
              aria-modal="true"
              className="appointment-delete-modal"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              role="dialog"
              transition={{ duration: 0.18 }}
            >
              <button aria-label="Close delete confirmation" className="cms-modal-close" disabled={Boolean(savingId)} onClick={() => setDeleteCandidate(null)} type="button"><X size={18} /></button>
              <span className="appointment-delete-icon"><Trash2 size={21} /></span>
              <h2 id="delete-token-title">Remove E-Token?</h2>
              <p>Are you sure you want to permanently remove this E-Token? <strong>{deleteCandidate.eToken}</strong> will be deleted from MongoDB.</p>
              <div className="appointment-delete-actions">
                <button className="button button-secondary" disabled={Boolean(savingId)} onClick={() => setDeleteCandidate(null)} type="button">Keep E-Token</button>
                <button className="button button-danger" disabled={Boolean(savingId)} onClick={() => void deleteAppointment(deleteCandidate)} type="button">{savingId === deleteCandidate._id ? "Removing…" : "Permanently Delete"}</button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Clock3, SearchCheck } from "lucide-react";
import { formatClinicDateTime } from "../utils/clinicTime";

type TrackedAppointment = {
  eToken: string;
  service: string;
  status: string;
  preferredDate: string;
  preferredSlot: string;
  assignedDateTime: string;
  assignedSlotAt?: string | null;
  rescheduleReason: string;
};

function formatPreferredDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

export function TrackTokenWidget() {
  const [identifier, setIdentifier] = useState("");
  const [appointment, setAppointment] = useState<TrackedAppointment | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!appointment || !identifier.trim()) return;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/appointments/track/${encodeURIComponent(identifier.trim())}`);
          if (response.ok) setAppointment(await response.json() as TrackedAppointment);
      } catch {
        // Keep the most recent known appointment status visible when polling is temporarily unavailable.
      }
    };
    const timer = window.setInterval(() => void refresh(), 45_000);
    return () => window.clearInterval(timer);
  }, [appointment, identifier]);

  const trackAppointment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = identifier.trim();
    if (!value) return;
    setLoading(true);
    setError("");
    setAppointment(null);
    try {
      const response = await fetch(`/api/appointments/track/${encodeURIComponent(value)}`);
      const result = await response.json();
      if (!response.ok) {
        setError(result.message || "We couldn't find that appointment. Check the E-Token or phone number.");
        return;
      }
      setAppointment(result as TrackedAppointment);
    } catch {
      setError("Appointment tracking is temporarily unavailable. Please call the clinic.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="track-widget" id="track-token">
      <div className="track-widget-title">
        <span className="track-widget-icon"><SearchCheck size={17} /></span>
        <span><strong>Already requested an appointment?</strong><small>Check your E-Token status</small></span>
      </div>
      <form className="track-token-form" onSubmit={trackAppointment}>
        <label className="sr-only" htmlFor="track-token-input">E-Token or phone number</label>
        <input
          autoComplete="off"
          id="track-token-input"
          maxLength={40}
          onChange={(event) => setIdentifier(event.target.value)}
          placeholder="E-Token or +91 phone number"
          value={identifier}
        />
        <button aria-label="Track appointment" disabled={loading} type="submit">
          {loading ? <span className="small-loader" /> : <ArrowRight size={17} />}
        </button>
      </form>
      {error && <p className="track-error" role="alert">{error}</p>}
      {appointment && (
        <div aria-live="polite" className="track-result">
          <div className="track-result-heading">
            <span>{appointment.eToken}</span>
            <strong className={`status-pill status-${appointment.status.toLowerCase().replace(/ /g, "-")}`}>
              {appointment.status}
            </strong>
          </div>
          <p>{appointment.service}</p>
          <div className="track-result-time">
            <Clock3 size={15} />
            <span>
              {appointment.assignedSlotAt || appointment.assignedDateTime
                ? `${appointment.status === "Rescheduled" ? "Updated" : appointment.status === "Confirmed" ? "Confirmed" : appointment.status === "Follow-up Needed" ? "Follow-up visit" : "Appointment"}: ${formatClinicDateTime(appointment.assignedSlotAt || appointment.assignedDateTime)}`
                : `Requested: ${formatPreferredDate(appointment.preferredDate)} · ${appointment.preferredSlot}`}
            </span>
          </div>
          {!appointment.assignedSlotAt && !appointment.assignedDateTime && (
            <small>The clinic team will confirm the exact time shortly.</small>
          )}
          {appointment.status === "Rescheduled" && appointment.rescheduleReason && (
            <small>Update from clinic: {appointment.rescheduleReason}</small>
          )}
        </div>
      )}
    </div>
  );
}

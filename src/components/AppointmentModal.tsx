import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  Download,
  LoaderCircle,
  Phone,
  Printer,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { serviceCategories } from "../data/services";
import { buildGoogleCalendarUrl } from "../utils/calendar";
import { getApiError, readApiJson } from "../utils/api";
import { formatClinicPhone, sanitizeWhatsAppNumber, useClinicLocations, useClinicProfile } from "./ClinicProfileContext";

type TreatmentCategoryOption = { name: string; services: string[] };
const fallbackTreatmentCategories: TreatmentCategoryOption[] = [{
  name: "Popular treatments",
  services: [
    "Consultation",
    "Root Canal Treatment",
    "Dental Implants",
    "Teeth Cleaning & Scaling",
    "Braces & Invisalign",
    "Cosmetic Smile Design",
    "Pediatric Dental Care",
    "Tooth Extraction",
  ],
}];
type AppointmentModalProps = {
  open: boolean;
  initialService: string;
  onClose: () => void;
};

type AppointmentDetails = {
  patientName: string;
  service: string;
  preferredDate: string;
  preferredSlot: string;
  phone: string;
  email: string;
  age?: number;
  symptomsNote: string;
  eToken: string;
  emailNotification: string;
  clinicId: string;
  clinicBranchName: string;
  clinicAddressLine1: string;
  clinicAddressLine2: string;
  clinicPhone: string;
  clinicWhatsAppNumber: string;
  clinicPlusCode: string;
};

function localDateString(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(dateString: string) {
  return new Date(`${dateString}T12:00:00`).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function AppointmentModal({
  open,
  initialService,
  onClose,
}: AppointmentModalProps) {
  const clinicProfile = useClinicProfile();
  const { clinicPhone, phoneDisplay, whatsappNumber, clinicName } = clinicProfile;
  const { clinics, primaryClinic } = useClinicLocations();
  const displayPhone = formatClinicPhone(phoneDisplay || clinicPhone);
  const [submitted, setSubmitted] = useState<AppointmentDetails | null>(null);
  const [service, setService] = useState(initialService || "Consultation");
  const [selectedClinicId, setSelectedClinicId] = useState(primaryClinic.id);
  const [minDate, setMinDate] = useState(() => localDateString(new Date()));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [treatmentCategories, setTreatmentCategories] = useState<TreatmentCategoryOption[]>(
    () => serviceCategories.map(({ name, services }) => ({ name, services })),
  );
  const [challengeId, setChallengeId] = useState("");
  const [challengeQuestion, setChallengeQuestion] = useState("");
  const [challengeError, setChallengeError] = useState("");
  const [challengeAnswer, setChallengeAnswer] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const loadChallenge = async () => {
    setChallengeError("");
    try {
      const response = await fetch("/api/appointments/challenge");
      const result = await readApiJson<{ challengeId?: string; question?: string }>(
        response,
        "Booking verification is temporarily unavailable.",
      );
      if (!result.challengeId || !result.question) throw new Error("Booking verification is temporarily unavailable.");
      setChallengeId(result.challengeId);
      setChallengeQuestion(result.question);
      setChallengeAnswer("");
    } catch (requestError) {
      setChallengeError(getApiError(requestError, "Could not load booking verification."));
    }
  };

  useEffect(() => {
    if (!open) return;
    setService(
      serviceCategories.some((category) => category.services.includes(initialService))
        ? initialService
        : "Consultation",
    );
    setSelectedClinicId(primaryClinic.id);
    setSubmitted(null);
    setSubmitError("");
    setSubmitting(false);
    setCopied(false);
    setCopyError("");
    setCatalogError("");
    void loadChallenge();
    setMinDate(localDateString(new Date()));
    const controller = new AbortController();
    const loadTreatments = async () => {
      try {
        const response = await fetch("/api/treatments", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await readApiJson<{
          categories?: Array<{ name: string }>;
          treatments?: Array<{ name: string; category: string }>;
        }>(response, "The treatment catalog is temporarily unavailable.");
        const services = (result.treatments ?? []).map((item) => item);
        const categories = (result.categories ?? []).map((category) => ({
          name: category.name,
          services: services.filter((item) => item.category === category.name).map((item) => item.name),
        })).filter((category) => category.services.length > 0);
        if (categories.length) {
          setTreatmentCategories(categories);
          setService((current) => categories.some((category) => category.services.includes(current))
            ? current
            : categories.some((category) => category.services.includes(initialService))
              ? initialService
              : categories[0].services[0] ?? "Consultation");
        }
        setCatalogError("");
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        setTreatmentCategories(fallbackTreatmentCategories);
        setService((current) => fallbackTreatmentCategories[0].services.includes(current)
          ? current
          : fallbackTreatmentCategories[0].services[0]);
        setCatalogError(getApiError(requestError, "The treatment catalog is unavailable. Popular treatments are available below."));
      }
    };
    void loadTreatments();
    window.addEventListener("sdh-catalog-update", loadTreatments);
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.classList.add("modal-open");
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("sdh-catalog-update", loadTreatments);
      controller.abort();
      previouslyFocused?.focus();
    };
  }, [initialService, onClose, open, primaryClinic.id]);

  const submitAppointment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const selectedClinic = clinics.find((clinic) => clinic.id === selectedClinicId) || primaryClinic;
    const appointmentDetails = {
      patientName: String(formData.get("patientName")).trim(),
      service,
      clinicId: selectedClinic.id,
      clinicBranchName: selectedClinic.branchName,
      clinicAddressLine1: selectedClinic.addressLine1,
      clinicAddressLine2: selectedClinic.addressLine2,
      clinicPhone: selectedClinic.phoneDisplay,
      clinicWhatsAppNumber: selectedClinic.whatsappNumber,
      clinicPlusCode: selectedClinic.plusCode,
      preferredDate: String(formData.get("preferredDate")),
      preferredSlot: String(formData.get("preferredSlot")),
      phone: String(formData.get("phone")),
      email: String(formData.get("email")).trim(),
      age: formData.get("age") ? Number(formData.get("age")) : undefined,
      symptomsNote: String(formData.get("symptomsNote")).trim(),
      challengeAnswer: String(formData.get("challengeAnswer")).trim(),
      website: String(formData.get("website") ?? ""),
    };

    if (!challengeAnswer || !challengeId) {
      setSubmitError("Complete the quick verification question before booking.");
      return;
    }
    if (appointmentDetails.website) {
      setSubmitError("We couldn't verify this request. Reload the form and try again.");
      return;
    }
    setSubmitting(true);
    setSubmitError("");
    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...appointmentDetails,
          phone: `+91${appointmentDetails.phone}`,
          challengeId,
          challengeAnswer,
        }),
      });
      let result: {
        appointment?: {
          eToken?: string;
          clinicId?: string;
          clinicBranchName?: string;
          clinicAddressLine1?: string;
          clinicAddressLine2?: string;
          clinicPhone?: string;
          clinicWhatsAppNumber?: string;
          clinicPlusCode?: string;
        };
        emailNotification?: string;
      };
      try {
        result = await readApiJson(response, "We couldn't save your request right now. Please try again or call the clinic.");
      } catch (requestError) {
        setSubmitError(getApiError(requestError, "We couldn't save your request right now. Please try again or call the clinic."));
        void loadChallenge();
        return;
      }
      if (!result.appointment?.eToken) {
        setSubmitError("The request was saved, but we couldn't retrieve its E-Token. Please call the clinic.");
        return;
      }
      setSubmitted({
        ...appointmentDetails,
        eToken: result.appointment.eToken,
        emailNotification: result.emailNotification || "unknown",
        clinicId: result.appointment.clinicId || appointmentDetails.clinicId,
        clinicBranchName: result.appointment.clinicBranchName || appointmentDetails.clinicBranchName,
        clinicAddressLine1: result.appointment.clinicAddressLine1 || appointmentDetails.clinicAddressLine1,
        clinicAddressLine2: result.appointment.clinicAddressLine2 || appointmentDetails.clinicAddressLine2,
        clinicPhone: result.appointment.clinicPhone || appointmentDetails.clinicPhone,
        clinicWhatsAppNumber: result.appointment.clinicWhatsAppNumber || appointmentDetails.clinicWhatsAppNumber,
        clinicPlusCode: result.appointment.clinicPlusCode || appointmentDetails.clinicPlusCode,
      });
    } catch {
      setSubmitError("We couldn't reach the appointment service. Please try again or call the clinic.");
    } finally {
      setSubmitting(false);
    }
  };

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(submitted?.eToken ?? "");
      setCopied(true);
      setCopyError("");
    } catch {
      setCopied(false);
      setCopyError("Copy isn't available here. Select the E-Token above to copy it manually.");
    }
  };

  const downloadPass = () => {
    if (!submitted) return;
    const pass = [
      "SUN DENTAL HOUSE — APPOINTMENT E-TOKEN",
      `E-Token: ${submitted.eToken}`,
      `Patient: ${submitted.patientName}`,
      `Treatment: ${submitted.service}`,
      `Preferred date: ${formatDate(submitted.preferredDate)}`,
      `Preferred time: ${submitted.preferredSlot}`,
      "Status: Pending Doctor Slot",
      "The clinic will confirm the exact appointment time.",
      `Call: ${displayPhone}`,
    ].join("\n");
    const objectUrl = URL.createObjectURL(new Blob([pass], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `${submitted.eToken}.txt`;
    link.click();
    URL.revokeObjectURL(objectUrl);
  };

  const whatsappUrl = submitted
    ? `https://wa.me/${sanitizeWhatsAppNumber(submitted.clinicWhatsAppNumber || whatsappNumber)}?text=${encodeURIComponent(
        `Hello ${clinicName}, I am ${submitted.patientName}.\nE-Token: ${submitted.eToken}\nClinic: ${submitted.clinicBranchName}\nLocation: ${submitted.clinicAddressLine1} ${submitted.clinicAddressLine2}\nTreatment: ${submitted.service}\nPreferred date: ${formatDate(submitted.preferredDate)}\nPreferred time: ${submitted.preferredSlot}\nPlease confirm my appointment.`,
      )}`
    : undefined;
  const googleCalendarUrl = submitted ? buildGoogleCalendarUrl(submitted, clinicProfile) : undefined;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          animate={{ opacity: 1 }}
          className="modal-backdrop"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
          transition={{ duration: 0.2 }}
        >
          <motion.div
            animate={{ opacity: 1, y: 0, scale: 1 }}
            aria-labelledby="appointment-title"
            aria-modal="true"
            className="appointment-modal"
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            ref={dialogRef}
            role="dialog"
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            <button
              aria-label="Close appointment form"
              className="modal-close"
              onClick={onClose}
              ref={closeButtonRef}
              type="button"
            >
              <X size={20} />
            </button>
            <AnimatePresence mode="wait" initial={false}>
              {submitted ? (
                <motion.div
                  animate={{ opacity: 1, x: 0 }}
                  className="appointment-success"
                  exit={{ opacity: 0, x: -12 }}
                  initial={{ opacity: 0, x: 12 }}
                  key="success"
                  aria-live="polite"
                  transition={{ duration: 0.2 }}
                >
                  <div className="success-mark"><Check size={30} /></div>
                  <span className="eyebrow"><span className="eyebrow-dot" /> Thanks for reaching out</span>
                  <h2 id="appointment-title">Your request is in, {submitted.patientName.split(" ")[0]}.</h2>
                  <p className="success-intro">
                    The clinic team will confirm your exact appointment time. Keep this E-Token handy.
                  </p>
                  <div className="etoken-pass" id="etoken-pass">
                    <div className="pass-brand"><span className="pass-mark"><Check size={17} /></span><span>SUN DENTAL HOUSE<small>APPOINTMENT E-TOKEN PASS</small></span></div>
                    <span className="pass-label">Your E-Token</span>
                    <strong className="pass-token">{submitted.eToken}</strong>
                    <div className="pass-divider" />
                    <div className="appointment-summary">
                      <div><span>Patient</span><strong>{submitted.patientName}</strong></div>
                      <div><span>Treatment</span><strong>{submitted.service}</strong></div>
                      <div><span>Preferred clinic</span><strong>{submitted.clinicBranchName}</strong></div>
                      <div><span>Preferred date</span><strong>{formatDate(submitted.preferredDate)}</strong></div>
                      <div><span>Preferred time</span><strong>{submitted.preferredSlot}</strong></div>
                      <div><span>Status</span><strong>Pending Doctor Slot</strong></div>
                    </div>
                    <p className="pass-note">Your exact appointment time will be confirmed by the clinic team. Quote this E-Token when you call.</p>
                  </div>
                  <div className="local-confirmation-note">
                    <Sparkles size={17} />
                    <span>
                      {submitted.emailNotification === "sent"
                        ? "Your request was emailed to the clinic. This is not a confirmed appointment."
                        : "Your request is saved. The clinic email alert may be delayed; please call to confirm."}
                    </span>
                  </div>
                  <div className="pass-actions">
                    <button className="button button-primary" onClick={copyToken} type="button">
                      <Copy size={16} /> {copied ? "Copied" : "Copy E-Token"}
                    </button>
                    <button className="button button-secondary" onClick={downloadPass} type="button">
                      <Download size={16} /> Download pass
                    </button>
                    <button className="button button-secondary" onClick={() => window.print()} type="button">
                      <Printer size={16} /> Print
                    </button>
                    <a className="button button-secondary" href={whatsappUrl} rel="noreferrer" target="_blank">
                      <Share2 size={16} /> WhatsApp
                    </a>
                    {googleCalendarUrl && (
                      <a className="button button-secondary" href={googleCalendarUrl} rel="noopener noreferrer" target="_blank">
                        <CalendarDays size={16} /> Add to Google Calendar
                      </a>
                    )}
                  </div>
                  {copyError && <p className="copy-error" role="status">{copyError}</p>}
                  <a className="success-call" href={`tel:${(submitted.clinicPhone || displayPhone).replace(/[^\d+]/g, "")}`}>
                    <Phone size={15} /> Call {formatClinicPhone(submitted.clinicPhone || displayPhone)}
                  </a>
                  <button className="success-back" onClick={onClose} type="button">Done</button>
                </motion.div>
              ) : (
                <motion.div
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  initial={{ opacity: 0, x: 12 }}
                  key="form"
                  transition={{ duration: 0.2 }}
                >
                  <div className="modal-kicker"><span className="modal-kicker-icon"><Clock3 size={17} /></span> Let&apos;s find a time that works</div>
                  <h2 id="appointment-title">Book an appointment</h2>
                  <p className="modal-subtitle">Tell us a little about your visit and preferred time.</p>
                  <form className="appointment-form" onSubmit={submitAppointment}>
                    <label className="form-field form-full">
                      <span>Treatment <i>*</i></span>
                      <select onChange={(event) => setService(event.target.value)} required value={service}>
                        {treatmentCategories.map((category) => (
                          <optgroup key={category.name} label={category.name}>
                            {category.services.map((item) => <option key={item} value={item}>{item}</option>)}
                          </optgroup>
                        ))}
                      </select>
                      {catalogError && <small className="form-error">{catalogError}</small>}
                    </label>
                    {clinics.length > 1 && (
                      <label className="form-field form-full">
                        <span>Preferred clinic branch <i>*</i></span>
                        <select onChange={(event) => setSelectedClinicId(event.target.value)} required value={selectedClinicId}>
                          {clinics.map((clinic) => (
                            <option key={clinic.id} value={clinic.id}>
                              {clinic.cityLabel}{clinic.isPrimary ? " (Main)" : ""} — {clinic.branchName}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="form-field">
                      <span>Preferred date <i>*</i></span>
                      <input min={minDate} name="preferredDate" required type="date" />
                    </label>
                    <label className="form-field">
                      <span>Preferred time of day <i>*</i></span>
                      <select defaultValue="" name="preferredSlot" required>
                        <option disabled value="">Choose a time</option>
                        <option value="Morning">Morning</option>
                        <option value="Afternoon">Afternoon</option>
                        <option value="Evening">Evening</option>
                      </select>
                    </label>
                    <label className="form-field">
                      <span>Your name <i>*</i></span>
                      <input autoComplete="name" maxLength={80} name="patientName" pattern=".*\S.*" placeholder="e.g. Ananya Rao" required />
                    </label>
                    <label className="form-field">
                      <span>Phone number <i>*</i></span>
                      <span className="phone-input">
                        <span className="phone-prefix">+91</span>
                        <input
                          autoComplete="tel-national"
                          inputMode="numeric"
                          maxLength={10}
                          minLength={10}
                          name="phone"
                          pattern="[6-9][0-9]{9}"
                          placeholder="10-digit mobile number"
                          required
                          title="Enter a 10-digit Indian mobile number beginning with 6, 7, 8, or 9."
                          type="tel"
                        />
                      </span>
                    </label>
                    <label className="form-field">
                      <span>Email <small>Optional</small></span>
                      <input autoComplete="email" maxLength={254} name="email" placeholder="you@example.com" type="email" />
                    </label>
                    <label className="form-field">
                      <span>Age <small>Optional</small></span>
                      <input max="120" min="0" name="age" placeholder="Age in years" type="number" />
                    </label>
                    <label className="form-field form-full">
                      <span>Symptoms or concerns <small>Optional</small></span>
                      <textarea maxLength={1000} name="symptomsNote" placeholder="Share a brief note for the clinic (up to 1,000 characters)." rows={3} />
                    </label>
                    <label className="booking-honeypot" aria-hidden="true">
                      Leave this field empty
                      <input autoComplete="off" name="website" tabIndex={-1} />
                    </label>
                    <label className="form-field form-full booking-verification">
                      <span>Quick verification <i>*</i></span>
                      <div className="booking-challenge-row">
                        <strong>{challengeQuestion || "Loading verification…"}</strong>
                        <input
                          autoComplete="off"
                          inputMode="numeric"
                          maxLength={2}
                          name="challengeAnswer"
                          onChange={(event) => setChallengeAnswer(event.target.value.replace(/\D/g, "").slice(0, 2))}
                          placeholder="Answer"
                          required
                          value={challengeAnswer}
                        />
                        <button aria-label="Get a new verification question" onClick={() => void loadChallenge()} type="button">New question</button>
                      </div>
                      {challengeError && <small className="form-error">{challengeError}</small>}
                    </label>
                    {submitError && <p className="form-error" role="alert">{submitError}</p>}
                    <button className="button button-primary modal-submit" disabled={submitting} type="submit">
                      {submitting ? "Saving request..." : "Send appointment request"}
                      {submitting ? <LoaderCircle className="spin-loader" size={17} /> : <ArrowRight size={17} />}
                    </button>
                  </form>
                  <p className="modal-privacy"><ArrowLeft size={13} /> Your details are shared with Sun Dental House so the clinic can follow up.</p>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

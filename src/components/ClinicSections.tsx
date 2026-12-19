import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, animate, motion, useInView, useMotionValue } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Clock3,
  Award,
  GraduationCap,
  Heart,
  MapPin,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { Link } from "react-router-dom";
import { faqs } from "../data/faqs";
import { defaultDoctorProfile, type DoctorProfile as DoctorProfileData } from "../data/cms";
import { Reveal } from "./Reveal";
import { SunDentalLogo } from "./SunDentalLogo";
import { PublishedCases } from "./PublishedCases";
import { TrackTokenWidget } from "./TrackTokenWidget";
import { formatClinicPhone, useClinicLocations, useClinicProfile } from "./ClinicProfileContext";

type BookingAction = {
  onBook: (service?: string) => void;
};

export function Hero({ onBook }: BookingAction) {
  return (
    <section className="hero-section" id="home">
      <div className="hero-backdrop hero-backdrop-one" />
      <div className="hero-backdrop hero-backdrop-two" />
      <div className="container hero-layout">
        <div className="hero-copy">
          <Reveal>
            <h1>
              Advanced dental care <span>under one roof</span> in Vizianagaram
            </h1>
            <p className="hero-description">
              Thoughtful, modern dentistry with Dr. Diwakar Rao Pathangay at Sun Dental House.
              Here for every smile, every step of the way.
            </p>
            <div className="hero-actions">
              <button className="button button-primary button-large" onClick={() => onBook()}>
                Book an appointment <ArrowUpRight size={18} />
              </button>
              <a className="button button-secondary button-large" href="/#services">
                Explore services <ArrowDown size={17} />
              </a>
            </div>
            <div className="hero-proof">
              <div className="proof-icon"><ShieldCheck size={18} /></div>
              <span>Patient-first care <i /> Evidence-led approach <i /> Est. 2012</span>
            </div>
            <TrackTokenWidget />
          </Reveal>
        </div>

        <Reveal className="hero-visual" delay={0.14}>
          <div className="hero-visual-glow" />
          <div className="hero-visual-ring ring-large" />
          <div className="hero-visual-ring ring-small" />
          <div className="hero-logo-frame">
            <SunDentalLogo className="hero-logo" floatCenter />
          </div>
          <div className="hero-sparkle sparkle-one"><Sparkles size={21} /></div>
          <div className="hero-sparkle sparkle-two"><Sparkles size={15} /></div>
        </Reveal>
      </div>
      <a aria-label="Scroll to meet the doctor" className="scroll-cue" href="/#doctor">
        <span>Scroll to discover</span><ArrowDown size={15} />
      </a>
    </section>
  );
}

function Counter({
  value,
  label,
}: {
  value: string;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.6 });
  const motionValue = useMotionValue(0);
  const [displayValue, setDisplayValue] = useState("0");
  const parsedValue = value.match(/^([\d,]+)(.*)$/);
  const numericValue = parsedValue ? Number(parsedValue[1].replace(/,/g, "")) : null;

  useEffect(() => {
    const unsubscribe = motionValue.on("change", (latest) => {
      setDisplayValue(Math.round(latest).toLocaleString("en-IN"));
    });
    return unsubscribe;
  }, [motionValue]);

  useEffect(() => {
    if (isInView && numericValue !== null) {
      const animation = animate(motionValue, numericValue, { duration: 1.8, ease: "easeOut" });
      return () => animation.stop();
    }
  }, [isInView, motionValue, numericValue]);

  return (
    <div className="stat-item" ref={ref}>
      <div className="stat-value">
        {numericValue === null ? value : displayValue}
        {parsedValue && <span>{parsedValue[2]}</span>}
      </div>
      <p>{label}</p>
    </div>
  );
}

export function DoctorAndCases({ onBook }: BookingAction) {
  const [profile, setProfile] = useState<DoctorProfileData>(defaultDoctorProfile);
  const [profileTab, setProfileTab] = useState<"legacy" | "education" | "specialties" | "certifications">("legacy");

  useEffect(() => {
    const controller = new AbortController();
    const loadProfile = async () => {
      try {
        const response = await fetch("/api/doctor-profile", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Unable to load doctor profile.");
        const result: { profile?: DoctorProfileData } = await response.json();
        if (result.profile) setProfile({ ...defaultDoctorProfile, ...result.profile });
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          console.error("Doctor profile request failed.");
        }
      }
    };
    void loadProfile();
    window.addEventListener("sdh-profile-update", loadProfile);
    const refresh = window.setInterval(loadProfile, 30_000);
    return () => {
      window.removeEventListener("sdh-profile-update", loadProfile);
      window.clearInterval(refresh);
      controller.abort();
    };
  }, []);

  const highlightIcons = { heart: Heart, shield: ShieldCheck, sparkles: Sparkles };

  return (
    <>
      <section className="doctor-section section-pad" id="doctor">
        <div className="container">
          <div className="doctor-layout">
            <Reveal className="doctor-art">
              <div className="doctor-art-backdrop" />
              <div className="doctor-emblem">
                <SunDentalLogo className="doctor-logo" />
                {profile.profileImageUrl && (
                  <img
                    alt={profile.name}
                    className="doctor-profile-image"
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                    }}
                    src={profile.profileImageUrl}
                  />
                )}
              </div>
              <div className="doctor-est"><strong>2012</strong><span>Established<br />in Vizianagaram</span></div>
            </Reveal>
            <Reveal className="doctor-copy" delay={0.1}>
              <h2>Meet our chief dental surgeon</h2>
              <h3>{profile.name}</h3>
              <p className="doctor-title">{profile.role}</p>
              <div aria-label="Doctor profile details" className="doctor-profile-tabs" role="tablist">
                {([
                  ["legacy", "About the Doctor", BookOpen],
                  ["education", "Education", GraduationCap],
                  ["specialties", "Specializations", Stethoscope],
                  ["certifications", "Certifications", Award],
                ] as const).map(([id, label, Icon]) => (
                  <button
                    aria-selected={profileTab === id}
                    className={profileTab === id ? "active" : ""}
                    aria-controls="doctor-profile-panel"
                    id={`doctor-profile-tab-${id}`}
                    key={id}
                    onClick={() => setProfileTab(id)}
                    role="tab"
                    type="button"
                  ><Icon size={15} /> {label}</button>
                ))}
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  aria-labelledby={`doctor-profile-tab-${profileTab}`}
                  className="doctor-profile-panel"
                  id="doctor-profile-panel"
                  exit={{ opacity: 0, y: -5 }}
                  initial={{ opacity: 0, y: 6 }}
                  key={profileTab}
                  role="tabpanel"
                  transition={{ duration: 0.18 }}
                >
                  {profileTab === "legacy" && (
                    <>
                      <p className="doctor-description">{profile.bio}</p>
                      <div className="credentials">
                        {profile.badges.map((badge) => (
                          <span key={badge}><Check size={15} /> {badge}</span>
                        ))}
                      </div>
                      <div className="doctor-principles">
                        {profile.highlights
                          .filter((highlight) => highlight.title.trim().toLowerCase() !== "pain-free dentistry")
                          .map((highlight, index) => {
                            const Icon = highlightIcons[highlight.icon as keyof typeof highlightIcons] ?? Sparkles;
                            return (
                              <div key={`${highlight.title}-${index}`}>
                                <span className="principle-icon"><Icon size={17} /></span>
                                <span><strong>{highlight.title}</strong><small>{highlight.subtitle}</small></span>
                              </div>
                            );
                          })}
                      </div>
                      {!!profile.milestones?.length && <ul className="doctor-milestones">
                        {profile.milestones.filter(Boolean).map((milestone, index) => <li key={`${milestone}-${index}`}>{milestone}</li>)}
                      </ul>}
                    </>
                  )}
                  {profileTab === "education" && (
                    <div className="doctor-education-list">
                      {profile.education?.length ? profile.education.map((item, index) => (
                        <article className="doctor-education-card" key={`${item.degree}-${index}`}>
                          <span className="doctor-timeline-marker"><GraduationCap size={17} /></span>
                          <div><h4>{item.degree}</h4>{item.institution && <p>{item.institution}</p>}{item.year && <small>{item.year}</small>}{item.specialization && <p>{item.specialization}</p>}</div>
                        </article>
                      )) : <p className="doctor-profile-empty">Education details have not been added yet.</p>}
                    </div>
                  )}
                  {profileTab === "specialties" && (
                    <div className="doctor-specialty-grid">
                      {profile.specializations?.map((item, index) => (
                        <article className="doctor-specialty-card" key={`${item.title}-${index}`}>
                          <Stethoscope size={17} />
                          <h4>{item.title}</h4>
                          {item.description && <p>{item.description}</p>}
                          {item.treatment && <button className="text-button" onClick={() => onBook(item.treatment)} type="button">Explore treatment <ArrowRight size={14} /></button>}
                        </article>
                      ))}
                      {!profile.specializations?.length && <p className="doctor-profile-empty">Clinical specializations have not been added yet.</p>}
                    </div>
                  )}
                  {profileTab === "certifications" && (
                    <div className="doctor-certification-list">
                      {profile.certifications?.length ? profile.certifications.map((item, index) => (
                        <article className="doctor-certification-card" key={`${item.title}-${index}`}>
                          <Award size={17} />
                          <div><h4>{item.title}</h4>{item.description && <p>{item.description}</p>}</div>
                        </article>
                      )) : <p className="doctor-profile-empty">No additional certifications, fellowships, or memberships have been added yet.</p>}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
              <button className="text-button doctor-cta" onClick={() => onBook("Consultation")} type="button">
                Meet us for a consultation <ArrowRight size={17} />
              </button>
            </Reveal>
          </div>
          <Reveal className="stats-strip">
            {profile.stats.map((stat, index) => (
              <Counter key={`${stat.label}-${index}`} label={stat.label} value={stat.value} />
            ))}
          </Reveal>
        </div>
      </section>
      <PublishedCases onBook={onBook} />
    </>
  );
}

export function Location() {
  const { clinics, primaryClinic } = useClinicLocations();
  const [selectedClinicId, setSelectedClinicId] = useState("");
  const clinic = clinics.find((item) => item.id === selectedClinicId) || primaryClinic;
  const {
    branchName,
    cityLabel,
    addressLine1,
    addressLine2,
    timingsDays,
    timingsHours,
    statusBadge,
    phoneDisplay,
    clinicEmail,
    plusCode,
    googleMapsUrl,
    mapEmbedUrl,
  } = clinic;
  const address = `${addressLine1} ${addressLine2}`.trim();
  const phoneLink = phoneDisplay.replace(/[^\d+]/g, "");
  const mapSource = mapEmbedUrl || `https://maps.google.com/maps?q=${encodeURIComponent(`${branchName}, ${address}`)}&z=17&output=embed`;
  const [contactStatus, setContactStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [contactMessage, setContactMessage] = useState("");
  const submitInquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setContactStatus("sending");
    setContactMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          phone: form.get("phone"),
          email: form.get("email"),
          subject: form.get("subject"),
          message: form.get("message"),
          clinicId: clinic.id,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to send your inquiry.");
      setContactStatus("sent");
      setContactMessage(`Thank you. Your inquiry has been sent to ${branchName}.`);
      event.currentTarget.reset();
    } catch (error) {
      setContactStatus("error");
      setContactMessage(error instanceof Error ? error.message : "Unable to send your inquiry.");
    }
  };
  return (
    <section className="location-section section-pad" id="location">
      <div className="container">
        <Reveal className="section-heading location-heading">
          <div>
            <span className="eyebrow"><span className="eyebrow-dot" /> Find us in {cityLabel}</span>
            <h2>Good care, close to home</h2>
            <p>Drop in or give us a call. We look forward to welcoming you.</p>
          </div>
          <a
            className="button button-secondary directions-button"
            href={googleMapsUrl}
            rel="noreferrer"
            target="_blank"
          >
            Get directions <ArrowUpRight size={17} />
          </a>
        </Reveal>
        {clinics.length > 1 && (
          <div aria-label="Choose a clinic location" className="clinic-public-switcher" role="group">
            {clinics.map((branch) => (
              <button
                aria-pressed={clinic.id === branch.id}
                className={clinic.id === branch.id ? "is-selected" : ""}
                key={branch.id}
                onClick={() => setSelectedClinicId(branch.id)}
                type="button"
              >
                {branch.isPrimary ? `${branch.cityLabel} (Main)` : branch.branchName}
              </button>
            ))}
          </div>
        )}
        <div className="location-grid">
          <Reveal className="location-details">
            <div className="location-info-card">
              <div className="location-info-icon"><MapPin size={20} /></div>
              <div>
                <h3>Visit our clinic</h3>
                <p>{address}</p>
              </div>
            </div>
            <div className="location-info-card">
              <div className="location-info-icon"><Clock3 size={20} /></div>
              <div>
                <h3>Clinic hours</h3>
                <p>{timingsDays}<br />{timingsHours}</p>
              </div>
              <span className="open-badge"><span /> {statusBadge}</span>
            </div>
            <a className="location-info-card location-phone" href={`tel:${phoneLink}`}>
              <div className="location-info-icon"><Phone size={20} /></div>
              <div><h3>Call us</h3><p>{formatClinicPhone(phoneDisplay)}</p></div>
              <ArrowUpRight className="location-arrow" size={18} />
            </a>
            <a className="location-info-card location-phone" href={`mailto:${clinicEmail}`}>
              <div className="location-info-icon"><Mail size={20} /></div>
              <div><h3>Email us</h3><p>{clinicEmail}</p></div>
              <ArrowUpRight className="location-arrow" size={18} />
            </a>
            <div className="location-note">
              <span><MapPin size={16} /></span>
              <p>Google Maps Plus Code: {plusCode}</p>
            </div>
            <form className="clinic-inquiry-form" onSubmit={submitInquiry}>
              <h3>Send Email / Inquiry to Clinic</h3>
              <div className="clinic-inquiry-grid">
                <label className="form-field"><span>Name</span><input name="name" required placeholder="Your name" /></label>
                <label className="form-field"><span>Phone</span><input name="phone" inputMode="tel" placeholder="+91 10-digit mobile" /></label>
                <label className="form-field"><span>Email</span><input name="email" type="email" placeholder="you@example.com" /></label>
                <label className="form-field"><span>Subject</span><input name="subject" required placeholder="Appointment or treatment inquiry" /></label>
              </div>
              <label className="form-field"><span>Message</span><textarea name="message" required minLength={10} maxLength={3000} rows={4} placeholder="Tell us how we can help…" /></label>
              {contactMessage && <p className={contactStatus === "error" ? "portal-error" : "portal-notice"} role="status">{contactMessage}</p>}
              <button className="button button-primary" disabled={contactStatus === "sending"} type="submit"><Mail size={16} /> {contactStatus === "sending" ? "Sending…" : "Send Inquiry"}</button>
            </form>
          </Reveal>
          <Reveal className="map-frame" delay={0.1}>
            <iframe
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={mapSource}
              title={`Map showing ${branchName} at ${address}`}
            />
            <div className="map-label"><MapPin size={16} /><span>{branchName} <small>{plusCode}</small></span></div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export function FAQ() {
  const { clinicPhone, phoneDisplay, addressLine1, addressLine2, plusCode, timingsDays, timingsHours } = useClinicProfile();
  const phoneLink = clinicPhone.replace(/[^\d+]/g, "");
  return (
    <section className="faq-section section-pad" id="faq">
      <div className="container faq-layout">
        <Reveal className="faq-intro">
          <span className="eyebrow"><span className="eyebrow-dot" /> A little more clarity</span>
          <h2>Questions? We've got you.</h2>
          <p>Here are a few things patients often want to know before their visit.</p>
          <a className="faq-call" href={`tel:${phoneLink}`}><Phone size={17} /> Still curious? Call us <ArrowUpRight size={16} /></a>
        </Reveal>
        <div className="faq-list">
          {faqs.map((faq, index) => (
            <Reveal delay={index * 0.04} key={faq.question}>
              <details className="faq-item" open={index === 0}>
                <summary>{faq.question}<span className="faq-plus" /></summary>
                <p>{faq.answer
                  .replace(/\{\{phone\}\}/g, formatClinicPhone(phoneDisplay || clinicPhone))
                  .replace(/\{\{address\}\}/g, `${addressLine1} ${addressLine2}`.trim())
                  .replace(/\{\{plusCode\}\}/g, plusCode)
                  .replace(/\{\{days\}\}/g, timingsDays)
                  .replace(/\{\{hours\}\}/g, timingsHours)}</p>
              </details>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SiteFooter({ onBook }: BookingAction) {
  const { clinicName, clinicPhone, clinicEmail, phoneDisplay, addressLine1, addressLine2, timingsDays, timingsHours } = useClinicProfile();
  const phoneLink = clinicPhone.replace(/[^\d+]/g, "");
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-brand">
          <Link aria-label="Sun Dental House home" className="footer-logo-link" to="/#home">
            <SunDentalLogo className="footer-logo" markOnly />
            <span>{clinicName.toUpperCase()}</span>
          </Link>
          <p>Thoughtful dental care for brighter, more confident smiles in Vizianagaram.</p>
          <div className="footer-contact-list">
            <a className="footer-phone" href={`tel:${phoneLink}`}><Phone size={15} /> {formatClinicPhone(phoneDisplay || clinicPhone)}</a>
            <a className="footer-phone" href={`mailto:${clinicEmail}`}><Mail size={15} /> {clinicEmail}</a>
          </div>
        </div>
        <div className="footer-links">
          <div><h3>Explore</h3><a href="/#doctor">Meet the doctor</a><a href="/#cases">Solved cases</a><Link to="/services">Our services</Link><a href="/#news-blogs">News &amp; Blogs</a><a href="/#track-token">Track E-Token</a><Link to="/doctor-portal">Clinic Staff</Link><a href="/#location">Find us</a><a href="/#faq">FAQs</a></div>
          <div><h3>Visit us</h3><p>{addressLine1} {addressLine2}</p><p>{timingsDays} · {timingsHours}</p></div>
        </div>
        <div className="footer-action">
          <span>Ready for a healthier smile?</span>
          <button className="button button-primary" onClick={() => onBook()} type="button">Book Appointment <ArrowUpRight size={17} /></button>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} {clinicName}</span>
        <span>Care shared with warmth in Vizianagaram, Andhra Pradesh.</span>
      </div>
    </footer>
  );
}

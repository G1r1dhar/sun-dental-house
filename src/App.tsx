import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, MessageCircle, Sparkles } from "lucide-react";
import { AppointmentModal } from "./components/AppointmentModal";
import { FAQ, DoctorAndCases, Hero, Location, SiteFooter } from "./components/ClinicSections";
import { ServiceDirectory } from "./components/ServiceDirectory";
import { SiteHeader } from "./components/SiteHeader";
import { Reveal } from "./components/Reveal";
import { DoctorPortal } from "./components/DoctorPortal";
import { NewsBlogs } from "./components/NewsBlogs";
import { ClinicProfileProvider, sanitizeWhatsAppNumber, useClinicProfile } from "./components/ClinicProfileContext";

function HomePage({ onBook }: { onBook: (service?: string) => void }) {
  return (
    <main>
      <Hero onBook={onBook} />
      <DoctorAndCases onBook={onBook} />
      <NewsBlogs />
      <ServiceDirectory compact onBook={onBook} />
      <Location />
      <FAQ />
      <section className="closing-cta">
        <div className="closing-cta-orb" />
        <Reveal className="container closing-cta-content">
          <div className="closing-cta-icon"><Sparkles size={21} /></div>
          <span className="eyebrow">A brighter smile starts here</span>
          <h2>Make room for a little more confidence.</h2>
          <p>Let&apos;s talk about the care that feels right for you.</p>
          <button className="button button-white" onClick={() => onBook()} type="button">
            Book an appointment <ArrowUpRight size={17} />
          </button>
        </Reveal>
      </section>
    </main>
  );
}

function ServicesPage({ onBook }: { onBook: (service?: string) => void }) {
  return (
    <main className="services-page">
      <section className="services-page-hero">
        <div className="container">
          <Link className="back-home" to="/#home"><ArrowLeft size={16} /> Back to home</Link>
          <Reveal>
            <span className="eyebrow"><span className="eyebrow-dot" /> Sun Dental House · Vizianagaram</span>
            <h1>Care for every kind of smile.</h1>
            <p>Explore our full range of dental treatments and find the next step that feels right for you.</p>
          </Reveal>
        </div>
      </section>
      <ServiceDirectory onBook={onBook} />
    </main>
  );
}

function AppContent() {
  const [appointmentOpen, setAppointmentOpen] = useState(false);
  const [selectedService, setSelectedService] = useState("Consultation");
  const location = useLocation();
  const { clinicName, whatsappNumber } = useClinicProfile();

  const openAppointment = useCallback((service?: string) => {
    setSelectedService(service || "Consultation");
    setAppointmentOpen(true);
  }, []);

  const closeAppointment = useCallback(() => setAppointmentOpen(false), []);
  const isDoctorPortal = location.pathname === "/doctor-portal";

  useEffect(() => {
    if (location.hash) {
      const elementId = decodeURIComponent(location.hash.slice(1));
      window.setTimeout(() => document.getElementById(elementId)?.scrollIntoView(), 80);
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    document.title =
      location.pathname === "/services"
        ? `Dental Services in Vizianagaram | ${clinicName}`
        : location.pathname === "/doctor-portal"
          ? `Doctor Portal | ${clinicName}`
          : `${clinicName} | Confident Smiles, Thoughtful Care`;
  }, [clinicName, location.hash, location.pathname]);

  return (
    <>
      {!isDoctorPortal && <SiteHeader onBook={() => openAppointment()} />}
      <Routes>
        <Route element={<HomePage onBook={openAppointment} />} path="/" />
        <Route element={<ServicesPage onBook={openAppointment} />} path="/services" />
        <Route element={<DoctorPortal />} path="/doctor-portal" />
        <Route
          element={
            <main className="not-found container">
              <span className="eyebrow"><span className="eyebrow-dot" /> Page not found</span>
              <h1>Looks like this page took a detour.</h1>
              <p>Let&apos;s get you back to thoughtful dental care.</p>
              <Link className="button button-primary" to="/#home">Back to home <ArrowUpRight size={17} /></Link>
            </main>
          }
          path="*"
        />
      </Routes>
      {!isDoctorPortal && (
        <>
          <SiteFooter onBook={openAppointment} />
          <a
            aria-label="Chat with Sun Dental House on WhatsApp"
            className="floating-whatsapp"
            href={`https://wa.me/${sanitizeWhatsAppNumber(whatsappNumber)}?text=${encodeURIComponent(`Hello ${clinicName}, I would like to enquire about a dental appointment.`)}`}
            rel="noopener noreferrer"
            target="_blank"
          >
            <MessageCircle size={22} />
            <span>WhatsApp</span>
          </a>
          <AppointmentModal
            initialService={selectedService}
            onClose={closeAppointment}
            open={appointmentOpen}
          />
        </>
      )}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ClinicProfileProvider>
        <AppContent />
      </ClinicProfileProvider>
    </BrowserRouter>
  );
}

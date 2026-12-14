import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Check, ClipboardList, Stethoscope, X } from "lucide-react";
type Service = {
  name: string;
  category: string;
  whatIsIt: string;
  symptoms: string[];
  beforeCare: string[];
  afterCare: string[];
};

type TreatmentGuideModalProps = {
  service: Service | null;
  onBook: (service: string) => void;
  onClose: () => void;
};

export function TreatmentGuideModal({
  service,
  onBook,
  onClose,
}: TreatmentGuideModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!service) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.classList.add("modal-open");
    closeRef.current?.focus();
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
      previousFocus?.focus();
    };
  }, [onClose, service]);

  return (
    <AnimatePresence>
      {service && (
        <motion.div
          animate={{ opacity: 1 }}
          className="modal-backdrop guide-backdrop"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
          transition={{ duration: 0.18 }}
        >
          <motion.section
            animate={{ opacity: 1, y: 0, scale: 1 }}
            aria-labelledby="guide-title"
            aria-modal="true"
            className="treatment-guide"
            exit={{ opacity: 0, y: 16, scale: 0.985 }}
            initial={{ opacity: 0, y: 16, scale: 0.985 }}
            ref={dialogRef}
            role="dialog"
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="guide-header">
              <span className="guide-header-icon"><Stethoscope size={21} /></span>
              <div>
                <span className="eyebrow"><span className="eyebrow-dot" /> Patient guide · {service.category}</span>
                <h2 id="guide-title">{service.name}</h2>
              </div>
              <button
                aria-label="Close treatment guide"
                className="modal-close"
                onClick={onClose}
                ref={closeRef}
                type="button"
              >
                <X size={20} />
              </button>
            </header>

            <div className="guide-content">
              <section className="guide-section">
                <div className="guide-section-heading">
                  <span className="guide-number">01</span>
                  <h3>What is it?</h3>
                </div>
                <p>{service.whatIsIt}</p>
              </section>

              <section className="guide-section">
                <div className="guide-section-heading">
                  <span className="guide-number">02</span>
                  <h3>Common symptoms &amp; when you may need it</h3>
                </div>
                <ul>
                  {service.symptoms.map((symptom) => (
                    <li key={symptom}><Check size={15} /> <span>{symptom}</span></li>
                  ))}
                </ul>
              </section>

              <section className="guide-section">
                <div className="guide-section-heading">
                  <span className="guide-number">03</span>
                  <h3>Pre- &amp; post-treatment precautions</h3>
                </div>
                <div className="precaution-columns">
                  <div>
                    <h4><ClipboardList size={15} /> Before your visit</h4>
                    <ul>
                      {service.beforeCare.map((item) => (
                        <li key={item}><span className="precaution-dot" /> <span>{item}</span></li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4><Check size={15} /> After treatment</h4>
                    <ul>
                      {service.afterCare.map((item) => (
                        <li key={item}><span className="precaution-dot" /> <span>{item}</span></li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>

              <p className="guide-disclaimer">
                This guide is general education, not a diagnosis. Symptoms and treatment plans vary;
                consult a dentist for advice about your situation.
              </p>
            </div>

            <footer className="guide-footer">
              <button
                className="button button-primary"
                onClick={() => {
                  onBook(service.name);
                  onClose();
                }}
                type="button"
              >
                Book Appointment for This Treatment <ArrowUpRight size={17} />
              </button>
            </footer>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

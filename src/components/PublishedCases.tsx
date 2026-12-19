import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, CalendarDays, ScanLine, X } from "lucide-react";
import type { ClinicalCase } from "../data/cms";
import { Reveal } from "./Reveal";

type PublishedCasesProps = {
  onBook: (service: string) => void;
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function PublishedCases({ onBook }: PublishedCasesProps) {
  const [cases, setCases] = useState<ClinicalCase[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [filter, setFilter] = useState("All Surgeries");
  const [selectedCase, setSelectedCase] = useState<ClinicalCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const loadCases = async () => {
      try {
        const [caseResponse, categoryResponse] = await Promise.all([
          fetch("/api/cases", { cache: "no-store", signal: controller.signal }),
          fetch("/api/case-categories", { cache: "no-store", signal: controller.signal }),
        ]);
        const [caseResult, categoryResult]: [
          { cases?: ClinicalCase[]; message?: string },
          { categories?: Array<{ name: string }>; message?: string },
        ] = await Promise.all([caseResponse.json(), categoryResponse.json()]);
        if (!caseResponse.ok) throw new Error(caseResult.message || "The case gallery is unavailable.");
        if (!categoryResponse.ok) throw new Error(categoryResult.message || "Case categories are unavailable.");
        setCases(caseResult.cases ?? []);
        setCategories((categoryResult.categories ?? []).map((category) => category.name));
        setError("");
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        setError(requestError instanceof Error ? requestError.message : "The case gallery is unavailable.");
      } finally {
        setLoading(false);
      }
    };
    void loadCases();
    window.addEventListener("sdh-catalog-update", loadCases);
    const refresh = window.setInterval(loadCases, 30_000);
    return () => {
      window.clearInterval(refresh);
      window.removeEventListener("sdh-catalog-update", loadCases);
      controller.abort();
    };
  }, []);

  const visibleCases = useMemo(
    () => filter === "All Surgeries" ? cases : cases.filter((item) => item.surgeryType === filter),
    [cases, filter],
  );

  return (
    <>
      <section className="cases-section section-pad" id="cases">
        <div className="container">
          <Reveal className="section-heading cases-heading">
            <div>
              <h2>Care journeys, shared with permission</h2>
              <p>Explore cases published by the clinic. Every treatment plan is tailored after an individual consultation.</p>
            </div>
          </Reveal>

          <div aria-label="Filter solved cases" className="case-filters">
            {["All Surgeries", ...categories].map((item) => (
              <button
                aria-pressed={filter === item}
                className={`filter-chip ${filter === item ? "active" : ""}`}
                key={item}
                onClick={() => setFilter(item)}
                type="button"
              >
                {item}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="cms-public-state"><span className="small-loader" /> Loading published cases…</div>
          ) : error ? (
            <div className="cms-public-state" role="status">{error}</div>
          ) : visibleCases.length ? (
            <motion.div className="case-grid published-case-grid" layout>
              <AnimatePresence mode="popLayout">
                {visibleCases.map((item) => (
                  <motion.article
                    animate={{ opacity: 1, y: 0 }}
                    className="case-card published-case-card"
                    exit={{ opacity: 0, y: 12 }}
                    initial={{ opacity: 0, y: 18 }}
                    key={item._id}
                    layout
                    transition={{ duration: 0.24 }}
                  >
                    <div className="case-art published-case-art">
                      {item.imageUrl ? (
                        <img alt={item.title} loading="lazy" src={item.imageUrl} />
                      ) : (
                        <div className="case-art-icon"><ScanLine size={28} /></div>
                      )}
                      <span className="case-tag">{item.surgeryType}</span>
                      {item.featured && <span className="case-featured">Featured</span>}
                    </div>
                    <div className="case-card-content">
                      <span className="case-treatment">{item.surgeryType}</span>
                      <h3>{item.title}</h3>
                      <p className="case-preview">{item.patientSummary || item.procedureDetails || "A treatment journey shared by the clinic."}</p>
                      <div className="case-card-actions">
                        <button className="text-button" onClick={() => setSelectedCase(item)} type="button">
                          View Case Details <ArrowUpRight size={16} />
                        </button>
                        <button
                          aria-label="Book an appointment for this surgery"
                          className="case-book"
                          onClick={() => onBook("Consultation")}
                          type="button"
                        >
                          <ArrowUpRight size={17} />
                        </button>
                      </div>
                    </div>
                  </motion.article>
                ))}
              </AnimatePresence>
            </motion.div>
          ) : (
            <div className="cms-public-state case-empty">
              <ScanLine size={24} />
              <strong>{cases.length ? "No cases in this category yet" : "No cases have been published yet"}</strong>
              <span>The clinic will share case details here when they are ready and patient privacy is protected.</span>
            </div>
          )}
        </div>
      </section>

      <AnimatePresence>
        {selectedCase && (
          <motion.div
            animate={{ opacity: 1 }}
            className="cms-modal-backdrop"
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSelectedCase(null);
            }}
          >
            <motion.section
              aria-labelledby="case-modal-title"
              aria-modal="true"
              className="cms-reader-modal"
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              role="dialog"
              transition={{ duration: 0.2 }}
            >
              <button aria-label="Close case details" className="cms-modal-close" onClick={() => setSelectedCase(null)} type="button"><X size={19} /></button>
              {selectedCase.imageUrl && <img alt="" className="cms-reader-cover" src={selectedCase.imageUrl} />}
              <span className="cms-category-pill">{selectedCase.surgeryType}</span>
              <h2 id="case-modal-title">{selectedCase.title}</h2>
              <p className="cms-reader-meta"><CalendarDays size={14} /> Published {formatDate(selectedCase.createdAt)}</p>
              {selectedCase.beforeImageUrl && <section><h3>Before treatment</h3><img alt={`Before treatment: ${selectedCase.title}`} className="cms-reader-before-image" src={selectedCase.beforeImageUrl} /></section>}
              {selectedCase.patientSummary && <section><h3>Patient concern</h3><p>{selectedCase.patientSummary}</p></section>}
              {selectedCase.procedureDetails && <section><h3>Procedure &amp; care</h3><p>{selectedCase.procedureDetails}</p></section>}
              {selectedCase.outcome && <section><h3>Outcome &amp; recovery</h3><p>{selectedCase.outcome}</p></section>}
              {selectedCase.duration && <section><h3>Treatment duration</h3><p>{selectedCase.duration}</p></section>}
              <p className="cms-clinical-note">Each case is individual. A dental examination is needed to discuss suitable treatment options.</p>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Baby,
  HeartPulse,
  Search,
  Sparkles,
  Smile,
  Stethoscope,
  Syringe,
  WandSparkles,
  X,
} from "lucide-react";
import { TreatmentGuideModal } from "./TreatmentGuideModal";
import { getApiError, readApiJson } from "../utils/api";

type ServiceDirectoryProps = {
  onBook: (service: string) => void;
  compact?: boolean;
};

const categoryIcons = [
  Stethoscope,
  HeartPulse,
  Sparkles,
  WandSparkles,
  Syringe,
  HeartPulse,
  Baby,
];
const treatmentIcons: Record<string, typeof Stethoscope> = {
  tooth: Smile,
  stethoscope: Stethoscope,
  heart: HeartPulse,
  sparkles: Sparkles,
  wand: WandSparkles,
  syringe: Syringe,
  baby: Baby,
};

type Service = {
  _id: string;
  name: string;
  category: string;
  description: string;
  whatIsIt: string;
  symptoms: string[];
  beforeCare: string[];
  afterCare: string[];
  icon: string;
  imageUrl: string;
  order: number;
};

export function ServiceDirectory({ onBook, compact = false }: ServiceDirectoryProps) {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All services");
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [catalogError, setCatalogError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const loadCatalog = async () => {
      try {
        const response = await fetch("/api/treatments", { cache: "no-store", signal: controller.signal });
        const result = await readApiJson<{
          treatments?: Service[];
          categories?: Array<{ name: string }>;
        }>(response, "The treatment catalog is temporarily unavailable.");
        setServices(result.treatments ?? []);
        setCategories((result.categories ?? []).map((category) => category.name));
        setCatalogError("");
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setCatalogError(getApiError(error, "The treatment catalog is unavailable."));
      }
    };
    void loadCatalog();
    window.addEventListener("sdh-catalog-update", loadCatalog);
    const refresh = window.setInterval(loadCatalog, 30_000);
    return () => {
      window.clearInterval(refresh);
      window.removeEventListener("sdh-catalog-update", loadCatalog);
      controller.abort();
    };
  }, []);

  const filteredServices = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const categoryOrder = new Map(categories.map((category, index) => [category, index]));
    return [...services]
      .sort((a, b) => (categoryOrder.get(a.category) ?? Number.MAX_SAFE_INTEGER)
        - (categoryOrder.get(b.category) ?? Number.MAX_SAFE_INTEGER) || a.order - b.order)
      .filter((service) => {
      const matchesCategory =
        activeCategory === "All services" || service.category === activeCategory;
      const matchesQuery =
        !normalizedQuery ||
        service.name.toLowerCase().includes(normalizedQuery) ||
        service.category.toLowerCase().includes(normalizedQuery);
      return matchesCategory && matchesQuery;
      });
  }, [activeCategory, categories, query, services]);

  const sectionClass = compact ? "services-section home-services" : "services-section";

  return (
    <section className={sectionClass} id="services">
      <div className="container">
        <div className="section-heading services-heading">
          <div>
            <h2>{compact ? "Care for every kind of smile" : "Explore our services"}</h2>
            <p>
              Find the care you need, from a routine check-up to advanced restorative and
              smile-design treatments.
            </p>
          </div>
          <div className="service-count">
            <span>{services.length}</span>
            <small>treatments</small>
          </div>
        </div>

        <div className="service-tools">
          <label className="service-search">
            <Search aria-hidden="true" size={19} />
            <span className="sr-only">Search treatments</span>
            <input
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search a treatment..."
              type="search"
              value={query}
            />
            {query && (
              <button
                aria-label="Clear search"
                className="clear-search"
                onClick={() => setQuery("")}
                type="button"
              >
                <X size={15} />
              </button>
            )}
          </label>
          <p aria-live="polite" className="results-count">
            Showing <strong>{filteredServices.length}</strong> of {services.length} treatments
          </p>
        </div>

        <div aria-label="Filter by treatment category" className="category-filters">
          {["All services", ...categories].map(
            (category) => (
              <button
                aria-pressed={activeCategory === category}
                className={`filter-chip ${activeCategory === category ? "active" : ""}`}
                key={category}
                onClick={() => setActiveCategory(category)}
                type="button"
              >
                {category}
              </button>
            ),
          )}
        </div>

        {catalogError ? <p className="cms-public-state" role="status">{catalogError}</p> : null}
        <div className="service-grid">
          <AnimatePresence mode="popLayout">
            {filteredServices.map((service) => {
              const categoryIndex = categories.indexOf(service.category);
              const Icon = service.icon !== "tooth"
                ? treatmentIcons[service.icon] ?? categoryIcons[categoryIndex] ?? Stethoscope
                : categoryIcons[categoryIndex] ?? Stethoscope;
              return (
                <motion.article
                  animate={{ opacity: 1, y: 0 }}
                  className={`service-card ${service.imageUrl ? "service-card-with-image" : ""}`}
                  exit={{ opacity: 0, scale: 0.96 }}
                  initial={{ opacity: 0, y: 14 }}
                  key={service._id}
                  layout
                  transition={{ duration: 0.22 }}
                >
                  {service.imageUrl && (
                    <>
                      <img
                        alt=""
                        aria-hidden="true"
                        className="service-card-background"
                        loading="lazy"
                        src={service.imageUrl}
                      />
                      <span className="service-card-scrim" />
                    </>
                  )}
                  <div className="service-card-top">
                    <span className="service-icon"><Icon size={20} strokeWidth={1.8} /></span>
                    <span className="service-category">{service.category}</span>
                  </div>
                  <h3>{service.name}</h3>
                  <p>{service.description}</p>
                  <div className="service-card-actions">
                    <button
                      className="service-learn-link"
                      onClick={() => setSelectedService(service)}
                      type="button"
                    >
                      Learn More / Symptoms &amp; Precautions
                    </button>
                    <button
                      className="service-book-link"
                      onClick={() => onBook(service.name)}
                      type="button"
                    >
                      Book This Treatment <ArrowUpRight aria-hidden="true" size={16} />
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
          {filteredServices.length === 0 && (
            <div className="empty-results">
              <Search size={24} />
              <h3>No matching treatments</h3>
              <p>Try a different search or choose another category.</p>
              <button
                className="text-button"
                onClick={() => {
                  setQuery("");
                  setActiveCategory("All services");
                }}
                type="button"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      </div>
      <TreatmentGuideModal
        onBook={onBook}
        onClose={() => setSelectedService(null)}
        service={selectedService}
      />
    </section>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { Menu, Phone, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { SunDentalLogo } from "./SunDentalLogo";
import { useClinicProfile } from "./ClinicProfileContext";

type SiteHeaderProps = {
  onBook: () => void;
};

const links = [
  { label: "Home", to: "/#home" },
  { label: "Dr Profile & Cases", to: "/#doctor" },
  { label: "Services", to: "/services" },
  { label: "News & Blogs", to: "/#news-blogs" },
  { label: "Track E-Token", to: "/#track-token" },
  { label: "Location", to: "/#location" },
  { label: "FAQ", to: "/#faq" },
];

export function SiteHeader({ onBook }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { clinicPhone, clinicName } = useClinicProfile();
  const phoneLink = clinicPhone.replace(/[^\d+]/g, "");

  const book = () => {
    setMenuOpen(false);
    onBook();
  };

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link
          aria-label={`${clinicName} home`}
          className="brand-link"
          onClick={() => setMenuOpen(false)}
          to="/#home"
        >
          <SunDentalLogo className="header-logo" markOnly />
          <span className="header-wordmark">{clinicName.toUpperCase()}</span>
        </Link>

        <nav aria-label="Main navigation" className="desktop-nav">
          {links.map((link) => (
            <Link key={link.label} to={link.to}>
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="header-actions">
          <a aria-label="Call Sun Dental House" className="header-phone" href={`tel:${phoneLink}`}>
            <Phone size={16} />
          </a>
          <button className="button button-primary header-book" onClick={onBook} type="button">
            Book Appointment
          </button>
          <button
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="menu-toggle"
            onClick={() => setMenuOpen((open) => !open)}
            type="button"
          >
            {menuOpen ? <X size={23} /> : <Menu size={23} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.nav
            aria-label="Mobile navigation"
            className="mobile-nav"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
          >
            {links.map((link) => (
              <Link key={link.label} onClick={() => setMenuOpen(false)} to={link.to}>
                {link.label}
              </Link>
            ))}
            <button className="button button-primary mobile-book" onClick={book} type="button">
              Book Appointment
            </button>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

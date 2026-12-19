import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  defaultClinicLocation,
  defaultClinicSettings,
  defaultDoctorProfile,
  type ClinicLocation,
  type DoctorProfile,
} from "../data/cms";

const ClinicProfileContext = createContext<DoctorProfile>(defaultDoctorProfile);
const ClinicLocationsContext = createContext<ClinicLocation[]>([defaultClinicLocation]);

export function ClinicProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<DoctorProfile>(defaultDoctorProfile);
  const [clinics, setClinics] = useState<ClinicLocation[]>([defaultClinicLocation]);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        const [settingsResponse, clinicsResponse] = await Promise.all([
          fetch("/api/clinic-settings", { cache: "no-store" }),
          fetch("/api/clinics", { cache: "no-store" }),
        ]);
        const [result, clinicResult] = await Promise.all([
          settingsResponse.json() as Promise<{ settings?: Partial<DoctorProfile> }>,
          clinicsResponse.json() as Promise<{ clinics?: ClinicLocation[] }>,
        ]);
        if (!settingsResponse.ok || !clinicsResponse.ok) throw new Error("Unable to load clinic contact details.");
        if (active && result.settings) {
          const settings = { ...defaultClinicSettings, ...result.settings };
          setProfile((current) => ({
            ...current,
            ...settings,
            clinicPhone: settings.phoneDisplay,
            clinicEmail: settings.clinicEmail,
          }));
        }
        if (active && clinicResult.clinics?.length) setClinics(clinicResult.clinics);
      } catch {
        if (active) console.error("Clinic profile request failed.");
      }
    };
    const refresh = () => void loadProfile();
    refresh();
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("sdh-profile-update", refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("sdh-profile-update", refresh);
    };
  }, []);

  return (
    <ClinicProfileContext.Provider value={profile}>
      <ClinicLocationsContext.Provider value={clinics}>{children}</ClinicLocationsContext.Provider>
    </ClinicProfileContext.Provider>
  );
}

export function useClinicProfile() {
  return useContext(ClinicProfileContext);
}

export function useClinicLocations() {
  const clinics = useContext(ClinicLocationsContext);
  return {
    clinics,
    primaryClinic: clinics.find((clinic) => clinic.isPrimary) || clinics[0] || defaultClinicLocation,
  };
}

export function formatClinicPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const mobile = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
  const match = mobile.match(/^([6-9]\d{9})$/);
  if (!match) return value;
  return `+91 ${match[1].slice(0, 5)} ${match[1].slice(5)}`;
}

export function sanitizeWhatsAppNumber(value: string) {
  const digits = value.replace(/\D/g, "");
  const mobile = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(mobile) ? `91${mobile}` : digits;
}

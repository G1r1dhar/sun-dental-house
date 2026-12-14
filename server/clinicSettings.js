import DoctorProfile from "../models/DoctorProfile.js";
import ClinicLocation from "../models/ClinicLocation.js";

export const defaultClinicSettings = {
  clinicName: "Sun Dental House",
  addressLine1: "Jidduvari Veedhi, Opp. to IDBI Bank,",
  addressLine2: "Vizianagaram, Andhra Pradesh – 535002, India.",
  timingsDays: "Monday – Sunday",
  timingsHours: "9:30 AM – 9:00 PM",
  statusBadge: "Open daily",
  phoneDisplay: "+91 86868 14004",
  whatsappNumber: "918686814004",
  clinicEmail: "contact@sundentalhouse.co.in",
  plusCode: "4C67+9R Vizianagaram, Andhra Pradesh",
  googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=Sun+Dental+House+Jidduvari+Veedhi+Vizianagaram+535002",
  mapEmbedUrl: "",
};

let clinicSeedPromise;

export async function ensureClinicLocations() {
  let clinics = await ClinicLocation.find().sort({ displayOrder: 1, createdAt: 1 }).lean();
  if (clinics.length) {
    const primaries = clinics.filter((clinic) => clinic.isPrimary);
    if (primaries.length === 1) return clinics;
    const primary = primaries[0] || clinics[0];
    await ClinicLocation.updateMany({ _id: { $ne: primary._id } }, { $set: { isPrimary: false } });
    if (!primary.isPrimary) {
      await ClinicLocation.updateOne({ _id: primary._id }, { $set: { isPrimary: true } });
      primary.isPrimary = true;
    }
    await syncPrimaryClinicSettings(primary);
    return ClinicLocation.find().sort({ displayOrder: 1, createdAt: 1 }).lean();
  }

  if (!clinicSeedPromise) {
    clinicSeedPromise = (async () => {
      const existing = await ClinicLocation.find().sort({ displayOrder: 1, createdAt: 1 }).lean();
      if (existing.length) return existing;
      const profile = await DoctorProfile.findById("primary").lean();
      const settings = { ...defaultClinicSettings, ...profile };
      await ClinicLocation.create({
        branchName: `${settings.clinicName} – Vizianagaram (Main Clinic)`,
        cityLabel: "Vizianagaram",
        isPrimary: true,
        addressLine1: settings.addressLine1,
        addressLine2: settings.addressLine2,
        timingsDays: settings.timingsDays,
        timingsHours: settings.timingsHours,
        statusBadge: settings.statusBadge,
        phoneDisplay: settings.phoneDisplay,
        whatsappNumber: settings.whatsappNumber,
        clinicEmail:
          settings.clinicEmail === defaultClinicSettings.clinicEmail
            ? process.env.CLINIC_EMAIL || settings.clinicEmail
            : settings.clinicEmail,
        plusCode: settings.plusCode,
        googleMapsUrl: settings.googleMapsUrl,
        mapEmbedUrl: settings.mapEmbedUrl,
        displayOrder: 0,
      });
      return ClinicLocation.find().sort({ displayOrder: 1, createdAt: 1 }).lean();
    })().finally(() => {
      clinicSeedPromise = undefined;
    });
  }
  return clinicSeedPromise;
}

export async function syncPrimaryClinicSettings(clinic) {
  const phone = clinic.phoneDisplay.replace(/[^\d+]/g, "");
  const digits = phone.replace(/\D/g, "");
  const localPhone = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
  await DoctorProfile.findOneAndUpdate(
    { _id: "primary" },
    {
      $set: {
        addressLine1: clinic.addressLine1,
        addressLine2: clinic.addressLine2,
        timingsDays: clinic.timingsDays,
        timingsHours: clinic.timingsHours,
        statusBadge: clinic.statusBadge,
        phoneDisplay: clinic.phoneDisplay,
        whatsappNumber: clinic.whatsappNumber,
        clinicPhone: `+91${localPhone}`,
        clinicEmail: clinic.clinicEmail,
        plusCode: clinic.plusCode,
        googleMapsUrl: clinic.googleMapsUrl,
        mapEmbedUrl: clinic.mapEmbedUrl || "",
      },
    },
    { upsert: true, setDefaultsOnInsert: true, runValidators: true },
  );
}

export async function getClinicSettings() {
  try {
    const [storedProfile, clinics] = await Promise.all([
      DoctorProfile.findById("primary")
      .select("clinicName addressLine1 addressLine2 timingsDays timingsHours statusBadge phoneDisplay whatsappNumber clinicEmail plusCode googleMapsUrl mapEmbedUrl")
      .lean(),
      ensureClinicLocations(),
    ]);
    const primary = clinics.find((clinic) => clinic.isPrimary) || clinics[0];
    const stored = primary
      ? {
          ...storedProfile,
          ...primary,
          clinicName: storedProfile?.clinicName || defaultClinicSettings.clinicName,
        }
      : storedProfile;
    return {
      ...defaultClinicSettings,
      ...stored,
      branchName: primary?.branchName || "",
      cityLabel: primary?.cityLabel || "Vizianagaram",
      clinicEmail:
        stored?.clinicEmail && stored.clinicEmail !== defaultClinicSettings.clinicEmail
          ? stored.clinicEmail
          : process.env.CLINIC_EMAIL || stored?.clinicEmail || defaultClinicSettings.clinicEmail,
    };
  } catch (error) {
    console.error("Saved clinic settings could not be loaded:", error instanceof Error ? error.message : error);
    return {
      ...defaultClinicSettings,
      clinicEmail: process.env.CLINIC_EMAIL || defaultClinicSettings.clinicEmail,
    };
  }
}

export function clinicAddress(settings) {
  return `${settings.addressLine1} ${settings.addressLine2}`.trim();
}

export function clinicLocation(settings) {
  return `${settings.branchName || settings.clinicName}, ${clinicAddress(settings)}`;
}

export function clinicPhone(settings) {
  return settings.phoneDisplay || defaultClinicSettings.phoneDisplay;
}

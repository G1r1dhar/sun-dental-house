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

const duplicateIdentityFields = [
  "branchName",
  "cityLabel",
  "addressLine1",
  "addressLine2",
  "timingsDays",
  "timingsHours",
  "statusBadge",
  "phoneDisplay",
  "whatsappNumber",
  "clinicEmail",
  "plusCode",
  "googleMapsUrl",
  "mapEmbedUrl",
];

export function deduplicateClinicLocations(clinics) {
  const groups = new Map();
  for (const clinic of clinics) {
    const identity = duplicateIdentityFields
      .map((field) => String(clinic[field] ?? "").trim().replace(/\s+/g, " ").toLowerCase())
      .join("\0");
    const group = groups.get(identity) ?? [];
    group.push(clinic);
    groups.set(identity, group);
  }

  const uniqueClinics = [];
  const duplicateIds = [];
  for (const group of groups.values()) {
    group.sort((left, right) =>
      Number(right.isPrimary) - Number(left.isPrimary) ||
      new Date(left.createdAt ?? 0).getTime() - new Date(right.createdAt ?? 0).getTime() ||
      String(left._id).localeCompare(String(right._id)),
    );
    uniqueClinics.push(group[0]);
    duplicateIds.push(...group.slice(1).map((clinic) => clinic._id));
  }
  return { clinics: uniqueClinics, duplicateIds };
}

export async function ensureClinicLocations() {
  let clinics = await ClinicLocation.find().select("+seedKey").sort({ displayOrder: 1, createdAt: 1 }).lean();
  if (clinics.length) {
    const { duplicateIds } = deduplicateClinicLocations(clinics);
    if (duplicateIds.length) {
      await ClinicLocation.deleteMany({ _id: { $in: duplicateIds } });
      clinics = clinics.filter((clinic) => !duplicateIds.some((id) => String(id) === String(clinic._id)));
    }
    const primaries = clinics.filter((clinic) => clinic.isPrimary);
    const primary = primaries[0] || clinics[0];
    if (primaries.length !== 1) {
      await ClinicLocation.updateMany({ _id: { $ne: primary._id } }, { $set: { isPrimary: false } });
      await ClinicLocation.updateOne({ _id: primary._id }, { $set: { isPrimary: true } });
      primary.isPrimary = true;
      await syncPrimaryClinicSettings(primary);
    }
    if (!primary.seedKey) {
      try {
        await ClinicLocation.updateOne(
          { _id: primary._id, seedKey: { $exists: false } },
          { $set: { seedKey: "initial" } },
        );
      } catch (error) {
        if (error?.code !== 11000) throw error;
      }
    }
    return ClinicLocation.find().sort({ displayOrder: 1, createdAt: 1 }).lean();
  }

  const profile = await DoctorProfile.findById("primary").lean();
  const settings = { ...defaultClinicSettings, ...profile };
  const seed = {
    seedKey: "initial",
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
  };
  try {
    await ClinicLocation.findOneAndUpdate(
      { seedKey: "initial" },
      { $setOnInsert: seed },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }
  return ClinicLocation.find().sort({ displayOrder: 1, createdAt: 1 }).lean();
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

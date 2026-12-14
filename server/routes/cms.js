import express from "express";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import BlogPost from "../../models/BlogPost.js";
import CaseCategory from "../../models/CaseCategory.js";
import ClinicLocation from "../../models/ClinicLocation.js";
import ClinicalCase from "../../models/ClinicalCase.js";
import DoctorProfile from "../../models/DoctorProfile.js";
import {
  defaultClinicSettings,
  ensureClinicLocations,
  syncPrimaryClinicSettings,
} from "../clinicSettings.js";
import { requireAdmin } from "../adminAuth.js";
import { connectToDatabase } from "../database.js";
import {
  validateBlogPayload,
  validateCasePayload,
  validateClinicLocationPayload,
  validateClinicSettingsPayload,
  validateProfilePayload,
} from "../cmsValidation.js";

const router = express.Router();
const writeLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many content updates. Please try again later." },
});
const protectWrite = [writeLimit, requireAdmin];
const clinicSettingsFields = [
  "clinicName",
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

function publicClinicSettings(profile, defaults) {
  const settings = Object.fromEntries(
    clinicSettingsFields.map((field) => [field, profile[field] || defaults[field]]),
  );
  if (
    settings.clinicEmail === defaults.clinicEmail &&
    process.env.CLINIC_EMAIL
  ) {
    settings.clinicEmail = process.env.CLINIC_EMAIL;
  }
  return settings;
}

function clinicResponse(clinic) {
  return {
    id: String(clinic._id),
    _id: String(clinic._id),
    branchName: clinic.branchName,
    cityLabel: clinic.cityLabel,
    isPrimary: Boolean(clinic.isPrimary),
    addressLine1: clinic.addressLine1,
    addressLine2: clinic.addressLine2,
    timingsDays: clinic.timingsDays,
    timingsHours: clinic.timingsHours,
    statusBadge: clinic.statusBadge,
    phoneDisplay: clinic.phoneDisplay,
    whatsappNumber: clinic.whatsappNumber,
    clinicEmail:
      clinic.isPrimary && clinic.clinicEmail === defaultClinicSettings.clinicEmail
        ? process.env.CLINIC_EMAIL || clinic.clinicEmail
        : clinic.clinicEmail,
    plusCode: clinic.plusCode,
    googleMapsUrl: clinic.googleMapsUrl,
    mapEmbedUrl: clinic.mapEmbedUrl || "",
    displayOrder: clinic.displayOrder || 0,
  };
}

async function getClinicBranches() {
  return (await ensureClinicLocations()).sort(
    (left, right) => left.displayOrder - right.displayOrder,
  );
}

async function getClinicSettingsDocument() {
  return DoctorProfile.findOneAndUpdate(
    { _id: "primary" },
    { $setOnInsert: {} },
    { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
  );
}

router.get("/clinics", async (_request, response) => {
  try {
    await connectToDatabase();
    const clinics = await getClinicBranches();
    response.json({ clinics: clinics.map(clinicResponse) });
  } catch (error) {
    console.error("Clinic branches could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Clinic locations are temporarily unavailable." });
  }
});

router.post("/doctor/clinics", ...protectWrite, async (request, response) => {
  const validation = validateClinicLocationPayload(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    const clinics = await getClinicBranches();
    const makePrimary = validation.value.isPrimary || clinics.length === 0;
    const clinic = await ClinicLocation.create({
      ...validation.value,
      isPrimary: makePrimary,
      displayOrder: clinics.length,
    });
    if (makePrimary) {
      await ClinicLocation.updateMany({ _id: { $ne: clinic._id } }, { $set: { isPrimary: false } });
      await syncPrimaryClinicSettings(clinic);
    }
    response.status(201).json({ clinic: clinicResponse(clinic) });
  } catch (error) {
    console.error("Clinic branch could not be added:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "The clinic branch could not be added." });
  }
});

router.patch("/doctor/clinics/reorder", ...protectWrite, async (request, response) => {
  try {
    await connectToDatabase();
    const clinics = await getClinicBranches();
    const orderedIds = request.body?.orderedIds;
    if (
      !Array.isArray(orderedIds) ||
      orderedIds.length !== clinics.length ||
      new Set(orderedIds).size !== clinics.length ||
      orderedIds.some((id) => !clinics.some((clinic) => String(clinic._id) === id))
    ) {
      return response.status(400).json({ message: "Provide every clinic branch once in the new display order." });
    }
    await Promise.all(orderedIds.map((id, displayOrder) =>
      ClinicLocation.updateOne({ _id: id }, { $set: { displayOrder } }),
    ));
    const updated = await getClinicBranches();
    response.json({ clinics: updated.map(clinicResponse) });
  } catch (error) {
    console.error("Clinic branches could not be reordered:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "Clinic branches could not be reordered." });
  }
});

router.put("/doctor/clinics/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({ message: "Choose a valid clinic branch." });
  }
  const validation = validateClinicLocationPayload(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    const existing = await ClinicLocation.findById(request.params.id);
    if (!existing) return response.status(404).json({ message: "Clinic branch not found." });
    const updated = await ClinicLocation.findByIdAndUpdate(
      existing._id,
      { $set: validation.value },
      { new: true, runValidators: true },
    );
    if (updated.isPrimary) {
      await ClinicLocation.updateMany({ _id: { $ne: updated._id } }, { $set: { isPrimary: false } });
      await syncPrimaryClinicSettings(updated);
    } else if (existing.isPrimary) {
      const replacement = await ClinicLocation.findOne({ _id: { $ne: updated._id } }).sort({ displayOrder: 1 });
      if (replacement) {
        replacement.isPrimary = true;
        await replacement.save();
        await syncPrimaryClinicSettings(replacement);
      } else {
        updated.isPrimary = true;
        await updated.save();
        await syncPrimaryClinicSettings(updated);
      }
    }
    response.json({ clinic: clinicResponse(updated) });
  } catch (error) {
    console.error("Clinic branch could not be updated:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "The clinic branch could not be updated." });
  }
});

router.delete("/doctor/clinics/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({ message: "Choose a valid clinic branch." });
  }
  try {
    await connectToDatabase();
    const clinics = await getClinicBranches();
    if (clinics.length <= 1) {
      return response.status(409).json({ message: "At least one clinic location must remain." });
    }
    const deleted = await ClinicLocation.findByIdAndDelete(request.params.id);
    if (!deleted) return response.status(404).json({ message: "Clinic branch not found." });
    if (deleted.isPrimary) {
      const replacement = await ClinicLocation.findOne().sort({ displayOrder: 1 });
      if (replacement) {
        replacement.isPrimary = true;
        await replacement.save();
        await syncPrimaryClinicSettings(replacement);
      }
    }
    const updated = await getClinicBranches();
    response.json({ clinics: updated.map(clinicResponse) });
  } catch (error) {
    console.error("Clinic branch could not be deleted:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "The clinic branch could not be deleted." });
  }
});

router.get("/clinic-settings", async (_request, response) => {
  try {
    await connectToDatabase();
    const branches = await getClinicBranches();
    const primary = branches.find((clinic) => clinic.isPrimary) || branches[0];
    const [stored, defaults] = await Promise.all([
      getClinicSettingsDocument().then((profile) => profile.toObject()),
      Promise.resolve(new DoctorProfile().toObject()),
    ]);
    const settings = publicClinicSettings(
      primary ? { ...stored, ...primary, clinicName: stored.clinicName } : stored,
      defaults,
    );
    response.type("application/json").json({ settings });
  } catch (error) {
    console.error("Clinic settings could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).type("application/json").json({ message: "Clinic settings are temporarily unavailable." });
  }
});

router.put("/doctor/clinic-settings", ...protectWrite, async (request, response) => {
  const validation = validateClinicSettingsPayload(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    const settings = await DoctorProfile.findOneAndUpdate(
      { _id: "primary" },
      { $set: validation.value },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    ).lean();
    const branches = await getClinicBranches();
    const primary = branches.find((clinic) => clinic.isPrimary) || branches[0];
    if (primary) {
      const updatedPrimary = await ClinicLocation.findByIdAndUpdate(
        primary._id,
        {
          $set: {
            addressLine1: validation.value.addressLine1,
            addressLine2: validation.value.addressLine2,
            timingsDays: validation.value.timingsDays,
            timingsHours: validation.value.timingsHours,
            statusBadge: validation.value.statusBadge,
            phoneDisplay: validation.value.phoneDisplay,
            whatsappNumber: validation.value.whatsappNumber,
            clinicEmail: validation.value.clinicEmail,
            plusCode: validation.value.plusCode,
            googleMapsUrl: validation.value.googleMapsUrl,
            mapEmbedUrl: validation.value.mapEmbedUrl,
          },
        },
        { new: true, runValidators: true },
      );
      if (updatedPrimary) await syncPrimaryClinicSettings(updatedPrimary);
    }
    response.json({ settings: publicClinicSettings(settings, new DoctorProfile().toObject()) });
  } catch (error) {
    console.error("Clinic settings could not be saved:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "Clinic settings could not be saved. Check the contact and map URL fields." });
  }
});

router.get("/doctor-profile", async (_request, response) => {
  try {
    await connectToDatabase();
    let profile = await DoctorProfile.findOneAndUpdate(
      { _id: "primary" },
      { $setOnInsert: {} },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    ).lean();
    const defaults = new DoctorProfile().toObject();
    const updates = {};
    for (const field of ["milestones", "education", "specializations", "certifications"]) {
      if (!Array.isArray(profile[field])) updates[field] = defaults[field];
    }
    if (!profile.clinicPhone) updates.clinicPhone = defaults.clinicPhone;
    if (!profile.clinicEmail) updates.clinicEmail = defaults.clinicEmail;
    if (Array.isArray(profile.certifications)) {
      const certifications = profile.certifications.map((item) => {
        if (typeof item.description === "string") return item;
        const details = [item.authority, item.year, item.credentialId && `Credential ID: ${item.credentialId}`].filter(Boolean);
        return { title: item.title, description: details.join(" · ") };
      });
      if (certifications.some((item, index) => item.description !== profile.certifications[index].description)) {
        updates.certifications = certifications;
      }
    }
    if (Object.keys(updates).length) {
      profile = await DoctorProfile.findOneAndUpdate(
        { _id: "primary" },
        { $set: updates },
        { new: true, runValidators: true },
      ).lean();
    }
    response.json({ profile });
  } catch (error) {
    console.error("Doctor profile could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The doctor profile is temporarily unavailable." });
  }
});

router.put("/doctor-profile", ...protectWrite, async (request, response) => {
  const validation = validateProfilePayload(request.body);
  if (validation.error) {
    response.status(400).json({ message: validation.error });
    return;
  }
  try {
    await connectToDatabase();
    const profile = await DoctorProfile.findOneAndUpdate(
      { _id: "primary" },
      { $set: validation.value },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    ).lean();
    response.json({ profile });
  } catch (error) {
    console.error("Doctor profile could not be saved:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "The doctor profile could not be saved. Check the fields and image size." });
  }
});

router.get("/cases", async (request, response) => {
  const { surgeryType } = request.query;
  try {
    await connectToDatabase();
    if (surgeryType && !(await CaseCategory.exists({ name: surgeryType }))) {
      response.status(400).json({ message: "Choose a valid surgery type." });
      return;
    }
    const filter = { patientConsent: true, published: true };
    if (surgeryType) filter.surgeryType = surgeryType;
    const cases = await ClinicalCase.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    response.json({ cases });
  } catch (error) {
    console.error("Clinical cases could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The clinical case gallery is temporarily unavailable." });
  }
});

router.post("/cases", ...protectWrite, async (request, response) => {
  try {
    await connectToDatabase();
    const categories = await CaseCategory.find().distinct("name");
    const validation = validateCasePayload(request.body, categories);
    if (validation.error) {
      response.status(400).json({ message: validation.error });
      return;
    }
    const clinicalCase = await ClinicalCase.create(validation.value);
    response.status(201).json({ case: clinicalCase.toObject() });
  } catch (error) {
    console.error("Clinical case could not be created:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "The case could not be published. Check the fields and image size." });
  }
});

router.put("/cases/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({ message: "Invalid case id." });
    return;
  }
  try {
    await connectToDatabase();
    const categories = await CaseCategory.find().distinct("name");
    const validation = validateCasePayload(request.body, categories);
    if (validation.error) {
      response.status(400).json({ message: validation.error });
      return;
    }
    const clinicalCase = await ClinicalCase.findByIdAndUpdate(
      request.params.id,
      validation.value,
      { new: true, runValidators: true },
    );
    if (!clinicalCase) {
      response.status(404).json({ message: "Case not found." });
      return;
    }
    response.json({ case: clinicalCase.toObject() });
  } catch (error) {
    console.error("Clinical case could not be updated:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "The case could not be updated. Check the fields and image size." });
  }
});

router.delete("/cases/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({ message: "Invalid case id." });
    return;
  }
  try {
    await connectToDatabase();
    const clinicalCase = await ClinicalCase.findByIdAndDelete(request.params.id);
    if (!clinicalCase) {
      response.status(404).json({ message: "Case not found." });
      return;
    }
    response.status(204).end();
  } catch (error) {
    console.error("Clinical case could not be deleted:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The case could not be deleted." });
  }
});

router.get("/blogs", async (_request, response) => {
  try {
    await connectToDatabase();
    await BlogPost.updateMany(
      { contentType: { $exists: false } },
      { $set: { contentType: "Article / Clinic Update" } },
    );
    const posts = await BlogPost.find().sort({ publishedAt: -1 }).limit(100).lean();
    response.json({ posts });
  } catch (error) {
    console.error("Clinic news could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Clinic news is temporarily unavailable." });
  }
});

router.post("/blogs", ...protectWrite, async (request, response) => {
  const validation = validateBlogPayload(request.body);
  if (validation.error) {
    response.status(400).json({ message: validation.error });
    return;
  }
  try {
    await connectToDatabase();
    const post = await BlogPost.create(validation.value);
    response.status(201).json({ post: post.toObject() });
  } catch (error) {
    console.error("Clinic news post could not be created:", error instanceof Error ? error.name : "UnknownError");
    response.status(400).json({ message: "The article could not be published. Check the fields and image size." });
  }
});

router.delete("/blogs/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) {
    response.status(400).json({ message: "Invalid article id." });
    return;
  }
  try {
    await connectToDatabase();
    const post = await BlogPost.findByIdAndDelete(request.params.id);
    if (!post) {
      response.status(404).json({ message: "Article not found." });
      return;
    }
    response.status(204).end();
  } catch (error) {
    console.error("Clinic news post could not be deleted:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The article could not be deleted." });
  }
});

export default router;

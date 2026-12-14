import express from "express";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";
import CaseCategory from "../../models/CaseCategory.js";
import CatalogUndo from "../../models/CatalogUndo.js";
import ClinicalCase from "../../models/ClinicalCase.js";
import Treatment from "../../models/Treatment.js";
import TreatmentCategory from "../../models/TreatmentCategory.js";
import { isTreatmentImageDataUrl } from "../treatmentImage.js";
import { requireAdmin } from "../adminAuth.js";
import { connectToDatabase } from "../database.js";

const router = express.Router();
const protectWrite = [
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many catalog updates. Please try again later." },
  }),
  requireAdmin,
];

async function createUndo(action, payload) {
  const record = await CatalogUndo.create({
    action,
    payload,
    expiresAt: new Date(Date.now() + 15_000),
  });
  return record.id;
}

function plain(document) {
  return document.toObject({ depopulate: true, versionKey: false });
}

function messageFor(error, fallback) {
  if (error?.code === 11000) return "A category or treatment with that name already exists.";
  return fallback;
}

function string(value, label, maxLength, required = false) {
  if (typeof value !== "string") return `${label} must be text.`;
  const trimmed = value.trim();
  if (required && !trimmed) return `${label} is required.`;
  if (trimmed.length > maxLength) return `${label} must be ${maxLength} characters or fewer.`;
  return null;
}

function stringList(value, label, maxItems = 12) {
  if (!Array.isArray(value) || value.length > maxItems) return `${label} must be a list of up to ${maxItems} items.`;
  if (value.some((item) => typeof item !== "string" || !item.trim() || item.length > 300)) {
    return `Each ${label.toLowerCase()} item must be text under 300 characters.`;
  }
  return null;
}

function validateCategory(body, { includeGuidance = false } = {}) {
  const error = string(body?.name, "Category name", 80, true);
  if (error) return { error };
  const result = { name: body.name.trim() };
  if (includeGuidance) {
    for (const [field, max] of [["description", 500], ["whatIsIt", 1600]]) {
      const fieldError = string(body[field] ?? "", field, max);
      if (fieldError) return { error: fieldError };
      result[field] = (body[field] ?? "").trim();
    }
    for (const field of ["symptoms", "beforeCare", "afterCare"]) {
      const listError = stringList(body[field] ?? [], field);
      if (listError) return { error: listError };
      result[field] = body[field] ?? [];
    }
  }
  return { value: result };
}

function validateTreatment(body) {
  const fields = [
    ["name", 120, true],
    ["category", 80, true],
    ["description", 500, true],
    ["whatIsIt", 1600, false],
  ];
  for (const [field, max, required] of fields) {
    const error = string(body?.[field] ?? (required ? undefined : ""), field, max, required);
    if (error) return { error };
  }
  for (const field of ["symptoms", "beforeCare", "afterCare"]) {
    const error = stringList(body[field] ?? [], field);
    if (error) return { error };
  }
  const category = body.category.trim();
  const icon = typeof body.icon === "string" ? body.icon.trim() : "tooth";
  if (icon.length > 40) return { error: "Icon name must be 40 characters or fewer." };
  const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
  if (imageUrl.length > 4_200_000) return { error: "Card background image must be 4 MB or fewer." };
  if (
    imageUrl &&
    !/^https?:\/\//i.test(imageUrl) &&
    !/^\/uploads\/treatments\/[A-Za-z0-9._-]+$/.test(imageUrl) &&
    !isTreatmentImageDataUrl(imageUrl)
  ) {
    return { error: "Card background image must be a valid HTTP(S) URL or a JPEG, PNG, or WebP image up to 2 MB." };
  }
  return {
    value: {
      name: body.name.trim(),
      category,
      description: body.description.trim(),
      whatIsIt: body.whatIsIt.trim(),
      symptoms: body.symptoms ?? [],
      beforeCare: body.beforeCare ?? [],
      afterCare: body.afterCare ?? [],
      icon,
      imageUrl,
      published: body.published !== false,
    },
  };
}

async function categoryExists(name) {
  return TreatmentCategory.exists({ name });
}

async function findTreatmentByIdentifier(identifier) {
  const decoded = decodeURIComponent(String(identifier || ""));
  if (mongoose.isValidObjectId(decoded)) {
    const treatment = await Treatment.findById(decoded);
    if (treatment) return treatment;
  }
  return Treatment.findOne({
    $or: [
      { name: decoded },
      { name: { $regex: `^${decoded.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } },
    ],
  });
}

router.get("/case-categories", async (_request, response) => {
  try {
    await connectToDatabase();
    response.json({ categories: await CaseCategory.find().sort({ order: 1, name: 1 }).lean() });
  } catch (error) {
    console.error("Case categories could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Case categories are temporarily unavailable." });
  }
});

router.get("/admin/cases", ...protectWrite, async (_request, response) => {
  try {
    await connectToDatabase();
    const cases = (await ClinicalCase.find().sort({ createdAt: -1 }).limit(500).lean()).map((item) => ({
      ...item,
      duration: item.duration ?? "",
      patientConsent: item.patientConsent === true,
      published: item.published === true,
    }));
    response.json({ cases });
  } catch (error) {
    console.error("Admin case list could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The case list is temporarily unavailable." });
  }
});

router.post("/admin/catalog-undo/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(400).json({ message: "Invalid undo request." });
  try {
    await connectToDatabase();
    const undo = await CatalogUndo.findById(request.params.id);
    if (!undo || undo.expiresAt <= new Date()) {
      if (undo) await undo.deleteOne();
      return response.status(410).json({ message: "The 15-second undo window has expired." });
    }
    const { action, payload } = undo;
    if (action === "delete-treatment") {
      await Treatment.create(payload.treatment);
    } else if (action === "delete-treatment-category") {
      await TreatmentCategory.create(payload.category);
      if (payload.treatments.length) {
        if (payload.strategy === "delete") await Treatment.insertMany(payload.treatments);
        else await Treatment.bulkWrite(payload.treatments.map((item) => ({
          updateOne: { filter: { _id: item._id }, update: { $set: { category: item.category } } },
        })));
      }
    } else if (action === "delete-case-category") {
      await CaseCategory.create(payload.category);
      if (payload.cases.length) {
        if (payload.strategy === "delete") await ClinicalCase.insertMany(payload.cases);
        else await ClinicalCase.bulkWrite(payload.cases.map((item) => ({
          updateOne: { filter: { _id: item._id }, update: { $set: { surgeryType: item.surgeryType } } },
        })));
      }
    } else if (action === "rename-treatment-category") {
      await TreatmentCategory.findByIdAndUpdate(payload.category._id, { $set: { name: payload.category.name } }, { runValidators: true });
      if (payload.treatments.length) {
        await Treatment.bulkWrite(payload.treatments.map((item) => ({
          updateOne: { filter: { _id: item._id }, update: { $set: { category: item.category } } },
        })));
      }
    } else if (action === "rename-case-category") {
      await CaseCategory.findByIdAndUpdate(payload.category._id, { $set: { name: payload.category.name } }, { runValidators: true });
      if (payload.cases.length) {
        await ClinicalCase.bulkWrite(payload.cases.map((item) => ({
          updateOne: { filter: { _id: item._id }, update: { $set: { surgeryType: item.surgeryType } } },
        })));
      }
    } else if (action === "reorder-treatment-categories") {
      await TreatmentCategory.bulkWrite(payload.categories.map((item) => ({
        updateOne: { filter: { _id: item._id }, update: { $set: { order: item.order } } },
      })));
    } else if (action === "reorder-case-categories") {
      await CaseCategory.bulkWrite(payload.categories.map((item) => ({
        updateOne: { filter: { _id: item._id }, update: { $set: { order: item.order } } },
      })));
    } else if (action === "move-treatment") {
      await Treatment.findByIdAndUpdate(payload.treatment._id, { $set: { category: payload.treatment.category } }, { runValidators: true });
    } else {
      return response.status(400).json({ message: "This action cannot be undone." });
    }
    await undo.deleteOne();
    response.json({ restored: true });
  } catch (error) {
    console.error("Catalog undo could not be completed:", error instanceof Error ? error.name : "UnknownError");
    response.status(409).json({ message: messageFor(error, "Unable to undo this change. Refresh the catalog and try again.") });
  }
});

router.post("/admin/case-categories", ...protectWrite, async (request, response) => {
  const validation = validateCategory(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    const last = await CaseCategory.findOne().sort({ order: -1 }).select("order").lean();
    const category = await CaseCategory.create({ ...validation.value, order: (last?.order ?? -1) + 1 });
    response.status(201).json({ category: category.toObject() });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The case category could not be created.") });
  }
});

router.put("/admin/case-categories/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(400).json({ message: "Invalid category id." });
  const validation = validateCategory(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    const existing = await CaseCategory.findById(request.params.id);
    if (!existing) return response.status(404).json({ message: "Case category not found." });
    const previousName = existing.name;
    const relatedCases = await ClinicalCase.find({ surgeryType: previousName }).lean();
    const undoId = previousName === validation.value.name
      ? undefined
      : await createUndo("rename-case-category", {
          category: { _id: existing._id, name: previousName },
          cases: relatedCases.map(({ _id, surgeryType }) => ({ _id, surgeryType })),
        });
    const category = await CaseCategory.findByIdAndUpdate(request.params.id, validation.value, { new: true, runValidators: true });
    if (!category) return response.status(404).json({ message: "Case category not found." });
    await ClinicalCase.updateMany({ surgeryType: previousName }, { $set: { surgeryType: validation.value.name } });
    response.json({ category, undoId });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The case category could not be updated.") });
  }
});

router.patch("/admin/case-categories/reorder", ...protectWrite, async (request, response) => {
  const { orderedIds } = request.body ?? {};
  if (!Array.isArray(orderedIds) || orderedIds.length > 100 || orderedIds.some((id) => !mongoose.isValidObjectId(id))) {
    return response.status(400).json({ message: "Provide an ordered list of valid category IDs." });
  }
  try {
    await connectToDatabase();
    const current = await CaseCategory.find({ _id: { $in: orderedIds } }).select("_id order").lean();
    if (current.length !== orderedIds.length) return response.status(400).json({ message: "The category list changed; refresh and try again." });
    const undoId = await createUndo("reorder-case-categories", { categories: current });
    await CaseCategory.bulkWrite(orderedIds.map((_id, order) => ({
      updateOne: { filter: { _id }, update: { $set: { order } } },
    })));
    response.json({ categories: await CaseCategory.find().sort({ order: 1 }).lean(), undoId });
  } catch (error) {
    console.error("Case category order could not be saved:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Case category order could not be saved." });
  }
});

router.delete("/admin/case-categories/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(400).json({ message: "Invalid category id." });
  try {
    await connectToDatabase();
    const category = await CaseCategory.findById(request.params.id);
    if (!category) return response.status(404).json({ message: "Case category not found." });
    const relatedCases = await ClinicalCase.find({ surgeryType: category.name });
    const strategy = request.body?.strategy;
    let targetCategory;
    if (relatedCases.length && strategy === "move") {
      if (typeof request.body.targetCategory !== "string" || !(await CaseCategory.exists({
        _id: { $eq: request.body.targetCategory, $ne: category._id },
      }))) {
        return response.status(400).json({ message: "Choose another existing case category." });
      }
      targetCategory = await CaseCategory.findById(request.body.targetCategory).select("name").lean();
    } else if (relatedCases.length && strategy !== "delete") {
      return response.status(409).json({
        message: "This category contains cases. Move them to another category or choose to delete them.",
        count: relatedCases.length,
      });
    }
    const undoId = await createUndo("delete-case-category", {
      category: plain(category),
      cases: relatedCases.map(plain),
      strategy,
    });
    if (relatedCases.length && strategy === "delete") await ClinicalCase.deleteMany({ surgeryType: category.name });
    if (relatedCases.length && strategy === "move") {
      await ClinicalCase.updateMany({ surgeryType: category.name }, { $set: { surgeryType: targetCategory.name } });
    }
    await category.deleteOne();
    response.json({ undoId });
  } catch (error) {
    console.error("Case category could not be deleted:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The case category could not be deleted." });
  }
});

router.get("/treatment-categories", async (_request, response) => {
  try {
    await connectToDatabase();
    response.json({ categories: await TreatmentCategory.find().sort({ order: 1, name: 1 }).lean() });
  } catch (error) {
    console.error("Treatment categories could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Treatment categories are temporarily unavailable." });
  }
});

router.get("/treatments", async (_request, response) => {
  try {
    await connectToDatabase();
    const [categories, treatments] = await Promise.all([
      TreatmentCategory.find().sort({ order: 1, name: 1 }).lean(),
      Treatment.find({ published: true }).sort({ category: 1, order: 1, name: 1 }).lean(),
    ]);
    response.type("application/json").json({ categories, treatments });
  } catch (error) {
    console.error("Treatment catalog could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).type("application/json").json({
      message: "The treatment catalog is temporarily unavailable.",
      categories: [],
      treatments: [],
    });
  }
});

router.get("/admin/treatments", ...protectWrite, async (_request, response) => {
  try {
    await connectToDatabase();
    const [categories, treatments] = await Promise.all([
      TreatmentCategory.find().sort({ order: 1, name: 1 }).lean(),
      Treatment.find().sort({ category: 1, order: 1, name: 1 }).lean(),
    ]);
    response.json({ categories, treatments });
  } catch (error) {
    console.error("Admin treatment catalog could not be loaded:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The treatment catalog is temporarily unavailable." });
  }
});

router.post("/admin/treatment-categories", ...protectWrite, async (request, response) => {
  const validation = validateCategory(request.body, { includeGuidance: true });
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    const last = await TreatmentCategory.findOne().sort({ order: -1 }).select("order").lean();
    const category = await TreatmentCategory.create({ ...validation.value, order: (last?.order ?? -1) + 1 });
    response.status(201).json({ category: category.toObject() });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The treatment category could not be created.") });
  }
});

router.put("/admin/treatment-categories/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(400).json({ message: "Invalid category id." });
  const validation = validateCategory(request.body, { includeGuidance: true });
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    const existing = await TreatmentCategory.findById(request.params.id);
    if (!existing) return response.status(404).json({ message: "Treatment category not found." });
    const previousName = existing.name;
    const relatedTreatments = await Treatment.find({ category: previousName }).select("_id category").lean();
    const undoId = previousName === validation.value.name
      ? undefined
      : await createUndo("rename-treatment-category", {
          category: { _id: existing._id, name: previousName },
          treatments: relatedTreatments,
        });
    const update = { name: validation.value.name };
    for (const field of ["description", "whatIsIt", "symptoms", "beforeCare", "afterCare"]) {
      if (Object.hasOwn(request.body, field)) update[field] = validation.value[field];
    }
    const category = await TreatmentCategory.findByIdAndUpdate(request.params.id, update, { new: true, runValidators: true });
    if (!category) return response.status(404).json({ message: "Treatment category not found." });
    await Treatment.updateMany({ category: previousName }, { $set: { category: validation.value.name } });
    response.json({ category, undoId });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The treatment category could not be updated.") });
  }
});

router.patch("/admin/treatment-categories/reorder", ...protectWrite, async (request, response) => {
  const { orderedIds } = request.body ?? {};
  if (!Array.isArray(orderedIds) || orderedIds.length > 100 || orderedIds.some((id) => !mongoose.isValidObjectId(id))) {
    return response.status(400).json({ message: "Provide an ordered list of valid category IDs." });
  }
  try {
    await connectToDatabase();
    const current = await TreatmentCategory.find({ _id: { $in: orderedIds } }).select("_id order").lean();
    if (current.length !== orderedIds.length) return response.status(400).json({ message: "The category list changed; refresh and try again." });
    const undoId = await createUndo("reorder-treatment-categories", { categories: current });
    await TreatmentCategory.bulkWrite(orderedIds.map((_id, order) => ({
      updateOne: { filter: { _id }, update: { $set: { order } } },
    })));
    response.json({ categories: await TreatmentCategory.find().sort({ order: 1 }).lean(), undoId });
  } catch (error) {
    console.error("Treatment category order could not be saved:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "Treatment category order could not be saved." });
  }
});

router.delete("/admin/treatment-categories/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(400).json({ message: "Invalid category id." });
  try {
    await connectToDatabase();
    const category = await TreatmentCategory.findById(request.params.id);
    if (!category) return response.status(404).json({ message: "Treatment category not found." });
    const relatedTreatments = await Treatment.find({ category: category.name });
    const strategy = request.body?.strategy;
    let targetCategory;
    if (relatedTreatments.length && strategy === "move") {
      const targetId = request.body.targetCategory;
      targetCategory = await TreatmentCategory.findOne({ _id: { $eq: targetId, $ne: category._id } }).select("name").lean();
      if (!targetCategory) return response.status(400).json({ message: "Choose another existing treatment category." });
    } else if (relatedTreatments.length && strategy !== "delete") {
      return response.status(409).json({
        message: "This category contains treatments. Move them to another category or choose to delete them.",
        count: relatedTreatments.length,
      });
    }
    const undoId = await createUndo("delete-treatment-category", {
      category: plain(category),
      treatments: relatedTreatments.map(plain),
      strategy,
    });
    if (relatedTreatments.length && strategy === "delete") await Treatment.deleteMany({ category: category.name });
    if (relatedTreatments.length && strategy === "move") {
      await Treatment.updateMany({ category: category.name }, { $set: { category: targetCategory.name } });
    }
    await category.deleteOne();
    response.json({ undoId });
  } catch (error) {
    console.error("Treatment category could not be deleted:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The treatment category could not be deleted." });
  }
});

router.post("/admin/treatments", ...protectWrite, async (request, response) => {
  const validation = validateTreatment(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    if (!(await categoryExists(validation.value.category))) return response.status(400).json({ message: "Choose an existing treatment category." });
    const treatment = await Treatment.create(validation.value);
    response.status(201).json({ treatment: treatment.toObject() });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The treatment could not be created.") });
  }
});

router.post("/doctor/treatments", ...protectWrite, async (request, response) => {
  const validation = validateTreatment(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    if (!(await categoryExists(validation.value.category))) return response.status(400).json({ message: "Choose an existing treatment category." });
    const treatment = await Treatment.create(validation.value);
    response.status(201).json({ treatment: treatment.toObject() });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The treatment could not be created.") });
  }
});

router.put("/admin/treatments/:id", ...protectWrite, async (request, response) => {
  const validation = validateTreatment(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    if (!(await categoryExists(validation.value.category))) return response.status(400).json({ message: "Choose an existing treatment category." });
    const existing = await findTreatmentByIdentifier(request.params.id);
    if (!existing) return response.status(404).json({ message: "Treatment not found." });
    const treatment = await Treatment.findByIdAndUpdate(existing._id, validation.value, { new: true, runValidators: true });
    if (!treatment) return response.status(404).json({ message: "Treatment not found." });
    response.json({ treatment });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The treatment could not be updated.") });
  }
});

router.put("/doctor/treatments/:id", ...protectWrite, async (request, response) => {
  const validation = validateTreatment(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  try {
    await connectToDatabase();
    if (!(await categoryExists(validation.value.category))) return response.status(400).json({ message: "Choose an existing treatment category." });
    const existing = await findTreatmentByIdentifier(request.params.id);
    if (!existing) return response.status(404).json({ message: "Treatment not found." });
    const treatment = await Treatment.findByIdAndUpdate(existing._id, validation.value, { new: true, runValidators: true });
    if (!treatment) return response.status(404).json({ message: "Treatment not found." });
    response.json({ treatment });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The treatment could not be updated.") });
  }
});

router.patch("/admin/treatments/:id/category", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(400).json({ message: "Invalid treatment id." });
  if (typeof request.body?.category !== "string") {
    return response.status(400).json({ message: "Choose an existing treatment category." });
  }
  try {
    await connectToDatabase();
    if (!(await categoryExists(request.body.category.trim()))) {
      return response.status(400).json({ message: "Choose an existing treatment category." });
    }
    const treatment = await Treatment.findById(request.params.id);
    if (!treatment) return response.status(404).json({ message: "Treatment not found." });
    const previousCategory = treatment.category;
    treatment.category = request.body.category.trim();
    const undoId = previousCategory === treatment.category
      ? undefined
      : await createUndo("move-treatment", {
          treatment: { _id: treatment._id, category: previousCategory },
        });
    await treatment.save();
    response.json({ treatment, undoId });
  } catch (error) {
    response.status(400).json({ message: messageFor(error, "The treatment category could not be changed.") });
  }
});

router.delete("/admin/treatments/:id", ...protectWrite, async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(400).json({ message: "Invalid treatment id." });
  try {
    await connectToDatabase();
    const treatment = await Treatment.findById(request.params.id);
    if (!treatment) return response.status(404).json({ message: "Treatment not found." });
    const undoId = await createUndo("delete-treatment", { treatment: plain(treatment) });
    await treatment.deleteOne();
    response.json({ undoId });
  } catch (error) {
    console.error("Treatment could not be deleted:", error instanceof Error ? error.name : "UnknownError");
    response.status(503).json({ message: "The treatment could not be deleted." });
  }
});

export default router;

import { blogCategories } from "../models/BlogPost.js";

const maxImageLength = 4_200_000;
const imageDataPattern = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isSafeImageValue(value) {
  if (typeof value !== "string" || value.length > maxImageLength) return false;
  if (value === "") return true;
  if (imageDataPattern.test(value)) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function stringField(value, label, maxLength, { required = false } = {}) {
  if (typeof value !== "string") {
    return required ? `${label} is required.` : `${label} must be text.`;
  }
  const trimmed = value.trim();
  if (required && !trimmed) return `${label} is required.`;
  if (trimmed.length > maxLength) return `${label} must be ${maxLength} characters or fewer.`;
  return null;
}

export function validateProfilePayload(body) {
  const fields = [
    "name",
    "role",
    "bio",
    "profileImageUrl",
    "badges",
    "highlights",
    "stats",
    "milestones",
    "education",
    "specializations",
    "certifications",
  ];
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Profile details are required." };
  }
  for (const field of ["name", "role", "bio"]) {
    const error = stringField(body[field], field, field === "bio" ? 5000 : 120, { required: true });
    if (error) return { error };
  }
  const clinicPhone = body.clinicPhone === undefined ? undefined : normalizeClinicPhone(body.clinicPhone);
  if (clinicPhone === null) return { error: "Enter a valid Indian clinic phone number." };
  if (body.clinicEmail !== undefined) {
    const emailError = stringField(body.clinicEmail, "Clinic contact email", 254, { required: true });
    if (emailError) return { error: emailError };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.clinicEmail.trim())) {
      return { error: "Enter a valid clinic contact email address." };
    }
  }
  if (!isSafeImageValue(body.profileImageUrl)) {
    return { error: "Use a secure image URL or a PNG, JPEG, or WebP image under 3 MB." };
  }
  if (!Array.isArray(body.badges) || body.badges.length > 10) {
    return { error: "Add up to 10 qualification badges." };
  }
  if (body.badges.some((badge) => typeof badge !== "string" || badge.trim().length > 80)) {
    return { error: "Each qualification badge must be 80 characters or fewer." };
  }
  if (!Array.isArray(body.highlights) || body.highlights.length > 8) {
    return { error: "Add up to 8 profile highlights." };
  }
  for (const highlight of body.highlights) {
    if (!highlight || typeof highlight !== "object" || Array.isArray(highlight)) {
      return { error: "Each profile highlight needs a title, subtitle, and icon." };
    }
    for (const [field, maxLength] of [["title", 100], ["subtitle", 200], ["icon", 30]]) {
      const error = stringField(highlight[field], `Highlight ${field}`, maxLength, {
        required: field === "title",
      });
      if (error) return { error };
    }
  }
  if (!Array.isArray(body.stats) || body.stats.length > 8) {
    return { error: "Add up to 8 profile statistics." };
  }
  for (const stat of body.stats) {
    if (!stat || typeof stat !== "object" || Array.isArray(stat)) {
      return { error: "Each statistic needs a value and label." };
    }
    for (const [field, maxLength] of [["value", 24], ["label", 100]]) {
      const error = stringField(stat[field], `Statistic ${field}`, maxLength, { required: true });
      if (error) return { error };
    }
  }
  const milestones = body.milestones === undefined ? [] : body.milestones;
  if (!Array.isArray(milestones) || milestones.length > 20) {
    return { error: "Add up to 20 clinical milestones." };
  }
  for (const milestone of milestones) {
    const error = stringField(milestone, "Clinical milestone", 300, { required: true });
    if (error) return { error };
  }
  const structuredLists = [
    {
      field: "education",
      maximum: 12,
      requiredFields: [["degree", 120]],
      optionalFields: [["institution", 180], ["year", 30], ["specialization", 300]],
    },
    {
      field: "specializations",
      maximum: 20,
      requiredFields: [["title", 120]],
      optionalFields: [["description", 300], ["treatment", 120]],
    },
    {
      field: "certifications",
      maximum: 30,
      requiredFields: [["title", 160]],
      optionalFields: [["description", 500]],
    },
  ];
  for (const { field, maximum, requiredFields, optionalFields } of structuredLists) {
    const entries = body[field] === undefined ? [] : body[field];
    if (!Array.isArray(entries) || entries.length > maximum) {
      return { error: `Add up to ${maximum} ${field} entries.` };
    }
    for (const entry of entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return { error: `Each ${field} entry must contain valid details.` };
      }
      for (const [name, maxLength] of requiredFields) {
        const error = stringField(entry[name], `${field} ${name}`, maxLength, { required: true });
        if (error) return { error };
      }
      for (const [name, maxLength] of optionalFields) {
        const error = stringField(entry[name] ?? "", `${field} ${name}`, maxLength);
        if (error) return { error };
      }
    }
  }
  const optionalProfileFields = new Set([
    "milestones",
    "education",
    "specializations",
    "certifications",
    "clinicPhone",
    "clinicEmail",
  ]);
  const value = Object.fromEntries(
    fields.filter((field) => !optionalProfileFields.has(field) || Object.hasOwn(body, field)).map((field) => [
      field,
      Array.isArray(body[field])
        ? body[field].map((item) =>
            typeof item === "string"
              ? item.trim()
              : Object.fromEntries(
                  Object.entries(item).map(([key, itemValue]) => [
                    key,
                    typeof itemValue === "string" ? itemValue.trim() : itemValue,
                  ]),
                ),
          )
        : typeof body[field] === "string"
          ? body[field].trim()
          : body[field],
    ]),
  );
  if (clinicPhone !== undefined) value.clinicPhone = clinicPhone;
  if (body.clinicEmail !== undefined) value.clinicEmail = body.clinicEmail.trim().toLowerCase();
  return {
    value,
  };
}

export function normalizeClinicPhone(value) {
  if (typeof value !== "string") return null;
  const digits = value.replace(/[^\d]/g, "");
  const mobile = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(mobile) ? `+91${mobile}` : null;
}

export function validateClinicSettingsPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Clinic settings are required." };
  }
  const fields = [
    ["clinicName", 120],
    ["addressLine1", 200],
    ["addressLine2", 200],
    ["timingsDays", 100],
    ["timingsHours", 100],
    ["statusBadge", 80],
    ["phoneDisplay", 24],
    ["clinicEmail", 254],
    ["plusCode", 120],
    ["googleMapsUrl", 1000],
    ["mapEmbedUrl", 2000],
  ];
  const value = {};
  for (const [field, maxLength] of fields) {
    const raw = body[field] ?? (field === "mapEmbedUrl" ? "" : undefined);
    const error = stringField(raw, field, maxLength, { required: field !== "mapEmbedUrl" });
    if (error) return { error };
    value[field] = raw.trim();
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.clinicEmail)) {
    return { error: "Enter a valid clinic contact email address." };
  }
  const clinicPhone = normalizeClinicPhone(value.phoneDisplay);
  if (!clinicPhone) return { error: "Enter a valid Indian clinic phone number." };
  const whatsappDigits = String(body.whatsappNumber ?? "").replace(/\D/g, "");
  const whatsappLocal = whatsappDigits.startsWith("91") && whatsappDigits.length === 12
    ? whatsappDigits.slice(2)
    : whatsappDigits;
  if (!/^[6-9]\d{9}$/.test(whatsappLocal)) {
    return { error: "Enter a valid Indian WhatsApp number." };
  }
  value.whatsappNumber = `91${whatsappLocal}`;
  value.clinicPhone = clinicPhone;
  value.clinicEmail = value.clinicEmail.toLowerCase();
  for (const field of ["googleMapsUrl", "mapEmbedUrl"]) {
    if (!value[field]) continue;
    try {
      const url = new URL(value[field]);
      if (url.protocol !== "https:" || !/(^|\.)google\.(com|co\.in)$|(^|\.)googleusercontent\.com$/i.test(url.hostname)) {
        return { error: `${field} must be a secure Google Maps URL.` };
      }
    } catch {
      return { error: `${field} must be a valid HTTPS URL.` };
    }
  }
  return { value };
}

export function validateClinicLocationPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Clinic branch details are required." };
  }
  const fields = [
    ["branchName", 160],
    ["cityLabel", 100],
    ["addressLine1", 200],
    ["addressLine2", 200],
    ["timingsDays", 100],
    ["timingsHours", 100],
    ["statusBadge", 80],
    ["phoneDisplay", 24],
    ["clinicEmail", 254],
    ["plusCode", 120],
    ["googleMapsUrl", 1000],
    ["mapEmbedUrl", 2000],
  ];
  const value = {};
  for (const [field, maxLength] of fields) {
    const raw = body[field] ?? (field === "mapEmbedUrl" ? "" : undefined);
    const error = stringField(raw, field, maxLength, { required: field !== "mapEmbedUrl" });
    if (error) return { error };
    value[field] = raw.trim();
  }
  const phone = normalizeClinicPhone(value.phoneDisplay);
  if (!phone) return { error: "Enter a valid Indian clinic phone number." };
  const whatsappDigits = String(body.whatsappNumber ?? "").replace(/\D/g, "");
  const whatsappLocal = whatsappDigits.startsWith("91") && whatsappDigits.length === 12
    ? whatsappDigits.slice(2)
    : whatsappDigits;
  if (!/^[6-9]\d{9}$/.test(whatsappLocal)) {
    return { error: "Enter a valid Indian WhatsApp number." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.clinicEmail)) {
    return { error: "Enter a valid clinic contact email address." };
  }
  for (const field of ["googleMapsUrl", "mapEmbedUrl"]) {
    if (!value[field]) continue;
    try {
      const url = new URL(value[field]);
      if (url.protocol !== "https:" || !/(^|\.)google\.(com|co\.in)$|(^|\.)googleusercontent\.com$/i.test(url.hostname)) {
        return { error: `${field} must be a secure Google Maps URL.` };
      }
    } catch {
      return { error: `${field} must be a valid HTTPS URL.` };
    }
  }
  value.phoneDisplay = value.phoneDisplay.trim();
  value.whatsappNumber = `91${whatsappLocal}`;
  value.clinicEmail = value.clinicEmail.toLowerCase();
  value.isPrimary = body.isPrimary === true;
  return { value };
}

export function validateCasePayload(body, categoryNames = []) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Case details are required." };
  }
  for (const [field, maxLength, required] of [
    ["title", 160, true],
    ["patientSummary", 500, false],
    ["procedureDetails", 5000, false],
    ["outcome", 2000, false],
  ]) {
    const error = stringField(body[field] ?? (required ? undefined : ""), field, maxLength, { required });
    if (error) return { error };
  }
  if (
    typeof body.surgeryType !== "string" ||
    !body.surgeryType.trim() ||
    !categoryNames.includes(body.surgeryType)
  ) {
    return { error: "Choose a valid surgery type." };
  }
  for (const field of ["imageUrl", "beforeImageUrl"]) {
    if (!isSafeImageValue(body[field] ?? "")) {
      return { error: "Use secure image URLs or PNG, JPEG, or WebP uploads under 3 MB." };
    }
  }
  return {
    value: {
      title: body.title.trim(),
      surgeryType: body.surgeryType,
      patientSummary: (body.patientSummary ?? "").trim(),
      procedureDetails: (body.procedureDetails ?? "").trim(),
      outcome: (body.outcome ?? "").trim(),
      imageUrl: body.imageUrl ?? "",
      beforeImageUrl: body.beforeImageUrl ?? "",
      duration: typeof body.duration === "string" ? body.duration.trim().slice(0, 100) : "",
      patientConsent: body.patientConsent === true,
      published: body.published === true && body.patientConsent === true,
      featured: body.featured !== false,
    },
  };
}

export function validateBlogPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Article details are required." };
  }
  for (const [field, maxLength, required] of [
    ["title", 180, true],
    ["summary", 400, false],
    ["description", 12000, false],
  ]) {
    const error = stringField(body[field] ?? (required ? undefined : ""), field, maxLength, { required });
    if (error) return { error };
  }
  if (!blogCategories.includes(body.category)) {
    return { error: "Choose a valid article category." };
  }
  const allowedContentTypes = [
    "Article / Clinic Update",
    "YouTube Video / Educational Reel",
    "Uploaded Video",
  ];
  const contentType = allowedContentTypes.includes(body.contentType)
    ? body.contentType
    : "Article / Clinic Update";
  if (contentType === "Article / Clinic Update" && !body.description?.trim()) {
    return { error: "Add the full article content before publishing." };
  }
  const youtubeVideoId = typeof body.youtubeVideoId === "string" ? body.youtubeVideoId.trim() : "";
  const videoUrl = typeof body.videoUrl === "string" ? body.videoUrl.trim() : "";
  if (contentType === "YouTube Video / Educational Reel" && !/^[\w-]{11}$/.test(youtubeVideoId)) {
    return { error: "Add a valid YouTube video link." };
  }
  if (
    contentType === "Uploaded Video" &&
    !/^\/media\/videos\/[0-9a-f-]{36}\.(?:mp4|webm)$/.test(videoUrl)
  ) {
    return { error: "Upload an MP4 or WebM video before publishing." };
  }
  if (!isSafeImageValue(body.coverImageUrl ?? "")) {
    return { error: "Use a secure image URL or a PNG, JPEG, or WebP upload under 3 MB." };
  }
  return {
    value: {
      title: body.title.trim(),
      category: body.category,
      contentType,
      summary: (body.summary ?? "").trim(),
      description: (body.description ?? "").trim(),
      coverImageUrl: body.coverImageUrl ?? "",
      youtubeVideoId: contentType === "YouTube Video / Educational Reel" ? youtubeVideoId : "",
      videoUrl: contentType === "Uploaded Video" ? videoUrl : "",
      author: "Dr. Diwakar Rao Pathangay",
    },
  };
}

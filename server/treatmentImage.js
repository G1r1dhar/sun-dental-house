export const MAX_TREATMENT_IMAGE_BYTES = 2 * 1024 * 1024;

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function normalizeImageMimeType(value) {
  return typeof value === "string" ? value.split(";")[0].trim().toLowerCase() : "";
}

export function hasSupportedImageSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || !imageTypes.has(mimeType)) return false;
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.length >= pngSignature.length && buffer.subarray(0, pngSignature.length).equals(pngSignature);
  }
  return buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
}

export function isTreatmentImageDataUrl(value) {
  if (typeof value !== "string") return false;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value);
  if (!match) return false;
  const mimeType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  return buffer.length > 0 &&
    buffer.length <= MAX_TREATMENT_IMAGE_BYTES &&
    hasSupportedImageSignature(buffer, mimeType) &&
    buffer.toString("base64") === match[2];
}

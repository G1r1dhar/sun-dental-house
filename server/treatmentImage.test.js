import assert from "node:assert/strict";
import test from "node:test";
import {
  hasSupportedImageSignature,
  isTreatmentImageDataUrl,
  MAX_TREATMENT_IMAGE_BYTES,
} from "./treatmentImage.js";

const fixtures = [
  ["image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0x00])],
  ["image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])],
  ["image/webp", Buffer.from("RIFF0000WEBP", "ascii")],
];

test("treatment uploads validate MIME signatures and data URL encoding", () => {
  for (const [mimeType, image] of fixtures) {
    assert.equal(hasSupportedImageSignature(image, mimeType), true);
    const dataUrl = `data:${mimeType};base64,${image.toString("base64")}`;
    assert.equal(isTreatmentImageDataUrl(dataUrl), true);
  }
  assert.equal(hasSupportedImageSignature(fixtures[0][1], "image/png"), false);
  assert.equal(isTreatmentImageDataUrl("data:image/svg+xml;base64,PHN2Zy8+"), false);
  assert.equal(isTreatmentImageDataUrl("data:image/png;base64,not-base64!"), false);
});

test("treatment image data URLs reject content above 2 MB", () => {
  const image = Buffer.alloc(MAX_TREATMENT_IMAGE_BYTES + 1);
  image.set(fixtures[1][1].subarray(0, 8), 0);
  const dataUrl = `data:image/png;base64,${image.toString("base64")}`;
  assert.equal(isTreatmentImageDataUrl(dataUrl), false);
  assert.equal(hasSupportedImageSignature(image, "image/png"), true);
});

import assert from "node:assert/strict";
import test from "node:test";
import BlogPost from "../models/BlogPost.js";
import ClinicLocation from "../models/ClinicLocation.js";
import ClinicalCase from "../models/ClinicalCase.js";
import DoctorProfile from "../models/DoctorProfile.js";
import {
  isSafeImageValue,
  validateBlogPayload,
  validateCasePayload,
  validateClinicLocationPayload,
  validateClinicSettingsPayload,
  validateProfilePayload,
} from "./cmsValidation.js";

test("doctor profile model supplies the seeded public defaults", () => {
  const profile = new DoctorProfile().toObject();
  assert.equal(profile._id, "primary");
  assert.equal(profile.name, "Dr. Diwakar Rao Pathangay");
  assert.equal(profile.badges.length, 3);
  assert.equal(profile.highlights.length, 2);
  assert.equal(profile.stats.length, 4);
  assert.equal(profile.education.length, 2);
  assert.equal(profile.specializations.length, 5);
  assert.equal(profile.certifications.length, 0);
  assert.equal(profile.clinicName, "Sun Dental House");
  assert.equal(profile.addressLine1, "Jidduvari Veedhi, Opp. to IDBI Bank,");
  assert.equal(profile.timingsDays, "Monday – Sunday");
  assert.equal(profile.phoneDisplay, "+91 86868 14004");
});

test("clinic settings validate contacts and normalize WhatsApp numbers", () => {
  const result = validateClinicSettingsPayload({
    clinicName: " Sun Dental House ",
    addressLine1: "Jidduvari Veedhi",
    addressLine2: "Vizianagaram",
    timingsDays: "Monday – Sunday",
    timingsHours: "9:30 AM – 9:00 PM",
    statusBadge: "Open daily",
    phoneDisplay: "+91 86868 14004",
    whatsappNumber: "+91 (86868) 14004",
    clinicEmail: "CONTACT@SUNDENTALHOUSE.CO.IN",
    plusCode: "4C67+9R",
    googleMapsUrl: "https://www.google.com/maps/search/?api=1",
    mapEmbedUrl: "",
  });
  assert.equal(result.error, undefined);
  assert.equal(result.value.clinicName, "Sun Dental House");
  assert.equal(result.value.whatsappNumber, "918686814004");
  assert.equal(result.value.clinicEmail, "contact@sundentalhouse.co.in");
  assert.equal(result.value.clinicPhone, "+918686814004");
  assert.equal(
    validateClinicSettingsPayload({ ...result.value, mapEmbedUrl: "https://evil.example/map" }).error,
    "mapEmbedUrl must be a secure Google Maps URL.",
  );
});

test("clinic branches normalize contact data and reject unsafe map URLs", () => {
  const branch = {
    branchName: "Sun Dental House – Visakhapatnam",
    cityLabel: "Visakhapatnam",
    isPrimary: false,
    addressLine1: "Beach Road",
    addressLine2: "Visakhapatnam, Andhra Pradesh",
    timingsDays: "Monday – Saturday",
    timingsHours: "9:00 AM – 8:00 PM",
    statusBadge: "By Appointment",
    phoneDisplay: "+91 98765 43214",
    whatsappNumber: "+91 98765 43214",
    clinicEmail: "BRANCH@SUNDENTALHOUSE.CO.IN",
    plusCode: "Waltair Uplands",
    googleMapsUrl: "https://www.google.com/maps/search/?api=1",
    mapEmbedUrl: "",
  };
  const result = validateClinicLocationPayload(branch);
  assert.equal(result.error, undefined);
  assert.equal(result.value.whatsappNumber, "919876543214");
  assert.equal(result.value.clinicEmail, "branch@sundentalhouse.co.in");
  assert.equal(result.value.isPrimary, false);
  assert.equal(new ClinicLocation(result.value).displayOrder, 0);
  assert.match(
    validateClinicLocationPayload({ ...branch, googleMapsUrl: "https://attacker.example/" }).error,
    /secure Google Maps URL/,
  );
});

test("clinical case and blog models have useful defaults", () => {
  assert.equal(new ClinicalCase().featured, true);
  assert.equal(new BlogPost().category, "Dental Care Tips");
  assert.equal(new BlogPost().author, "Dr. Diwakar Rao Pathangay");
  assert.equal(new BlogPost().contentType, "Article / Clinic Update");
});

test("profile updates accept text and safe images while rejecting unsafe image values", () => {
  const valid = validateProfilePayload({
    name: "Dr. Diwakar Rao Pathangay",
    role: "Chief Dental Surgeon",
    bio: "Patient-first care.",
    profileImageUrl: "data:image/png;base64,AAAA",
    badges: ["BDS"],
    highlights: [{ title: "Care", subtitle: "Comfort", icon: "heart" }],
    stats: [{ value: "14+", label: "Years of clinical excellence" }],
  });
  assert.equal(valid.error, undefined);
  assert.equal(valid.value.profileImageUrl, "data:image/png;base64,AAAA");
  const structured = validateProfilePayload({
    name: "Dr. Diwakar Rao Pathangay",
    role: "Chief Dental Surgeon",
    bio: "A longer clinic story.",
    profileImageUrl: "",
    badges: [],
    highlights: [],
    stats: [],
    milestones: ["Established in Vizianagaram in 2012"],
    education: [{ degree: "BDS", institution: "Dental College", year: "2008", specialization: "" }],
    specializations: [{ title: "Implantology", description: "Implant care", treatment: "Dental Implants" }],
    certifications: [{ title: "Clinical certification", description: "Institute · 2024" }],
    clinicPhone: "+91 86868 14004",
    clinicEmail: "CONTACT@SUNDENTALHOUSE.CO.IN",
  });
  assert.equal(structured.error, undefined);
  assert.equal(structured.value.education[0].degree, "BDS");
  assert.equal(structured.value.certifications[0].description, "Institute · 2024");
  assert.equal(structured.value.clinicPhone, "+918686814004");
  assert.equal(structured.value.clinicEmail, "contact@sundentalhouse.co.in");
  assert.match(validateProfilePayload({
    name: "Doctor", role: "Dentist", bio: "Bio", profileImageUrl: "", badges: [], highlights: [], stats: [],
    clinicPhone: "1234567890",
  }).error, /valid Indian clinic phone/);
  assert.match(validateProfilePayload({
    name: "Doctor", role: "Dentist", bio: "Bio", profileImageUrl: "", badges: [], highlights: [], stats: [],
    clinicEmail: "invalid",
  }).error, /valid clinic contact email/);

  const unsafe = validateProfilePayload({
    name: "Doctor",
    role: "Dentist",
    bio: "Bio",
    profileImageUrl: "javascript:alert(1)",
    badges: [],
    highlights: [],
    stats: [],
  });
  assert.match(unsafe.error, /secure image URL/);
  assert.equal(isSafeImageValue("http://example.com/image.jpg"), false);
  assert.equal(isSafeImageValue("https://example.com/image.jpg"), true);
});

test("cases and blog posts enforce clinic taxonomy and field limits", () => {
  const clinicalCase = validateCasePayload({
    title: "Implant rehabilitation",
    surgeryType: "Implants",
    patientSummary: "Missing teeth.",
    procedureDetails: "Individualized treatment.",
    outcome: "Follow-up planned.",
    imageUrl: "",
    beforeImageUrl: "",
  }, ["Implants", "Root Canal"]);
  assert.equal(clinicalCase.error, undefined);
  assert.equal(clinicalCase.value.featured, true);

  assert.match(
    validateCasePayload({ title: "Case", surgeryType: "Unlisted procedure" }, ["Implants", "Root Canal"]).error,
    /valid surgery type/,
  );
  assert.match(
    validateBlogPayload({
      title: "Clinic update",
      category: "Other",
      summary: "",
      description: "Update",
      coverImageUrl: "",
    }).error,
    /valid article category/,
  );
  assert.equal(
    validateBlogPayload({
      title: "Dental care",
      category: "Dental Care Tips",
      summary: "Short note",
      description: "Full article",
      coverImageUrl: "",
    }).value.author,
    "Dr. Diwakar Rao Pathangay",
  );
  assert.equal(
    validateBlogPayload({
      title: "Root canal education",
      category: "Dental Care Tips",
      contentType: "YouTube Video / Educational Reel",
      summary: "A short educational video.",
      description: "",
      coverImageUrl: "https://img.youtube.com/vi/abc123def45/hqdefault.jpg",
      youtubeVideoId: "abc123def45",
    }).error,
    undefined,
  );
  assert.match(
    validateBlogPayload({
      title: "Invalid video",
      category: "Dental Care Tips",
      contentType: "YouTube Video / Educational Reel",
      youtubeVideoId: "not-a-valid-id",
      coverImageUrl: "",
    }).error,
    /valid YouTube video link/,
  );
  assert.equal(
    validateBlogPayload({
      title: "Clinic clip",
      category: "Clinic News",
      contentType: "Uploaded Video",
      videoUrl: "/media/videos/123e4567-e89b-12d3-a456-426614174000.mp4",
    }).error,
    undefined,
  );
});

import mongoose from "mongoose";

const doctorProfileSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "primary" },
    name: { type: String, default: "Dr. Diwakar Rao Pathangay", trim: true, maxlength: 120 },
    role: { type: String, default: "Founder & Chief Dental Surgeon", trim: true, maxlength: 120 },
    clinicName: { type: String, default: "Sun Dental House", trim: true, maxlength: 120 },
    addressLine1: { type: String, default: "Jidduvari Veedhi, Opp. to IDBI Bank,", trim: true, maxlength: 200 },
    addressLine2: { type: String, default: "Vizianagaram, Andhra Pradesh – 535002, India.", trim: true, maxlength: 200 },
    timingsDays: { type: String, default: "Monday – Sunday", trim: true, maxlength: 100 },
    timingsHours: { type: String, default: "9:30 AM – 9:00 PM", trim: true, maxlength: 100 },
    statusBadge: { type: String, default: "Open daily", trim: true, maxlength: 80 },
    phoneDisplay: { type: String, default: "+91 86868 14004", trim: true, maxlength: 24 },
    whatsappNumber: { type: String, default: "918686814004", trim: true, maxlength: 15 },
    clinicPhone: { type: String, default: "+918686814004", trim: true, maxlength: 13 },
    clinicEmail: { type: String, default: "contact@sundentalhouse.co.in", trim: true, lowercase: true, maxlength: 254 },
    plusCode: { type: String, default: "4C67+9R Vizianagaram, Andhra Pradesh", trim: true, maxlength: 120 },
    googleMapsUrl: { type: String, default: "https://www.google.com/maps/search/?api=1&query=Sun+Dental+House+Jidduvari+Veedhi+Vizianagaram+535002", trim: true, maxlength: 1000 },
    mapEmbedUrl: { type: String, default: "", trim: true, maxlength: 2000 },
    bio: {
      type: String,
      default:
        "With a commitment to patient-first dentistry, Dr. Diwakar and the Sun Dental House team bring modern techniques and thoughtful care together under one roof.",
      trim: true,
      maxlength: 5000,
    },
    profileImageUrl: { type: String, default: "", maxlength: 4_200_000 },
    badges: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      default: ["BDS", "MSc Healthcare", "Established 2012"],
    },
    highlights: {
      type: [
        {
          title: { type: String, required: true, trim: true, maxlength: 100 },
          subtitle: { type: String, default: "", trim: true, maxlength: 200 },
          icon: { type: String, default: "heart", trim: true, maxlength: 30 },
        },
      ],
      default: [
        {
          title: "Evidence-based protocols",
          subtitle: "Modern care, considered carefully",
          icon: "shield",
        },
        {
          title: "Advanced techniques",
          subtitle: "Laser dentistry, high-precision implantology, and root canal care",
          icon: "sparkles",
        },
      ],
    },
    stats: {
      type: [
        {
          value: { type: String, required: true, trim: true, maxlength: 24 },
          label: { type: String, required: true, trim: true, maxlength: 100 },
        },
      ],
      default: [
        { value: "14+", label: "Years of clinical excellence" },
        { value: "10,000+", label: "Patients cared for" },
        { value: "3,500+", label: "RCTs & restorations" },
        { value: "1,200+", label: "Implants & smile makeovers" },
      ],
    },
    milestones: {
      type: [{ type: String, trim: true, maxlength: 300 }],
      default: [
        "Sun Dental House has cared for Vizianagaram smiles since 2012.",
        "A patient-first approach guides every conversation and care plan.",
      ],
    },
    education: {
      type: [
        {
          degree: { type: String, required: true, trim: true, maxlength: 120 },
          institution: { type: String, default: "", trim: true, maxlength: 180 },
          year: { type: String, default: "", trim: true, maxlength: 30 },
          specialization: { type: String, default: "", trim: true, maxlength: 300 },
        },
      ],
      default: [
        { degree: "BDS", institution: "", year: "", specialization: "" },
        { degree: "MSc Healthcare", institution: "", year: "", specialization: "" },
      ],
    },
    specializations: {
      type: [
        {
          title: { type: String, required: true, trim: true, maxlength: 120 },
          description: { type: String, default: "", trim: true, maxlength: 300 },
          treatment: { type: String, default: "", trim: true, maxlength: 120 },
        },
      ],
      default: [
        { title: "Implantology", description: "", treatment: "Dental Implants" },
        { title: "Microscopic / Rotary Root Canal", description: "", treatment: "Microscopic Root Canals" },
        { title: "Laser Dentistry", description: "", treatment: "" },
        { title: "Smile Designing", description: "", treatment: "Smile Designing" },
        { title: "Full-Mouth Rehabilitation", description: "", treatment: "Full Mouth Rehabilitation" },
      ],
    },
    certifications: {
      type: [
        {
          title: { type: String, required: true, trim: true, maxlength: 160 },
          description: { type: String, default: "", trim: true, maxlength: 500 },
        },
      ],
      default: [],
    },
  },
  { versionKey: false, timestamps: true },
);

const DoctorProfile =
  mongoose.models.DoctorProfile || mongoose.model("DoctorProfile", doctorProfileSchema);

export default DoctorProfile;

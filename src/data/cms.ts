export type DoctorHighlight = {
  title: string;
  subtitle: string;
  icon: string;
};

export type DoctorStat = {
  value: string;
  label: string;
};

export type DoctorEducation = {
  degree: string;
  institution: string;
  year: string;
  specialization: string;
};

export type DoctorSpecialization = {
  title: string;
  description: string;
  treatment: string;
};

export type DoctorCertification = {
  title: string;
  description: string;
};

export type DoctorProfile = {
  name: string;
  role: string;
  clinicPhone: string;
  clinicEmail: string;
  clinicName: string;
  addressLine1: string;
  addressLine2: string;
  timingsDays: string;
  timingsHours: string;
  statusBadge: string;
  phoneDisplay: string;
  whatsappNumber: string;
  plusCode: string;
  googleMapsUrl: string;
  mapEmbedUrl: string;
  bio: string;
  profileImageUrl: string;
  badges: string[];
  highlights: DoctorHighlight[];
  stats: DoctorStat[];
  milestones: string[];
  education: DoctorEducation[];
  specializations: DoctorSpecialization[];
  certifications: DoctorCertification[];
};

export type ClinicSettings = Pick<
  DoctorProfile,
  | "clinicName"
  | "addressLine1"
  | "addressLine2"
  | "timingsDays"
  | "timingsHours"
  | "statusBadge"
  | "phoneDisplay"
  | "whatsappNumber"
  | "clinicEmail"
  | "plusCode"
  | "googleMapsUrl"
  | "mapEmbedUrl"
>;

export type ClinicLocation = ClinicSettings & {
  id: string;
  _id: string;
  branchName: string;
  cityLabel: string;
  isPrimary: boolean;
  displayOrder: number;
};

export const defaultClinicSettings: ClinicSettings = {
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

export const defaultClinicLocation: ClinicLocation = {
  ...defaultClinicSettings,
  id: "primary",
  _id: "primary",
  branchName: "Sun Dental House – Vizianagaram (Main Clinic)",
  cityLabel: "Vizianagaram",
  isPrimary: true,
  displayOrder: 0,
};

export type ClinicalCase = {
  _id: string;
  title: string;
  surgeryType: string;
  patientSummary: string;
  procedureDetails: string;
  outcome: string;
  imageUrl: string;
  beforeImageUrl: string;
  duration: string;
  patientConsent: boolean;
  published: boolean;
  featured: boolean;
  createdAt: string;
};

export type BlogPost = {
  _id: string;
  title: string;
  category: "Clinic News" | "Dental Care Tips" | "Surgery Guide" | "Patient Awareness";
  contentType: "Article / Clinic Update" | "YouTube Video / Educational Reel" | "Uploaded Video";
  summary: string;
  description: string;
  coverImageUrl: string;
  youtubeVideoId: string;
  videoUrl: string;
  author: string;
  publishedAt: string;
};

export const defaultDoctorProfile: DoctorProfile = {
  name: "Dr. Diwakar Rao Pathangay",
  role: "Founder & Chief Dental Surgeon",
  ...defaultClinicSettings,
  clinicPhone: "+918686814004",
  clinicEmail: "contact@sundentalhouse.co.in",
  bio: "With a commitment to patient-first dentistry, Dr. Diwakar and the Sun Dental House team bring modern techniques and thoughtful care together under one roof.",
  profileImageUrl: "",
  badges: ["BDS", "MSc Healthcare", "Established 2012"],
  highlights: [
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
  stats: [
    { value: "14+", label: "Years of clinical excellence" },
    { value: "10,000+", label: "Patients cared for" },
    { value: "3,500+", label: "RCTs & restorations" },
    { value: "1,200+", label: "Implants & smile makeovers" },
  ],
  milestones: [
    "Sun Dental House has cared for Vizianagaram smiles since 2012.",
    "A patient-first approach guides every conversation and care plan.",
  ],
  education: [
    { degree: "BDS", institution: "", year: "", specialization: "" },
    { degree: "MSc Healthcare", institution: "", year: "", specialization: "" },
  ],
  specializations: [
    { title: "Implantology", description: "", treatment: "Dental Implants" },
    { title: "Microscopic / Rotary Root Canal", description: "", treatment: "Microscopic Root Canals" },
    { title: "Laser Dentistry", description: "", treatment: "" },
    { title: "Smile Designing", description: "", treatment: "Smile Designing" },
    { title: "Full-Mouth Rehabilitation", description: "", treatment: "Full Mouth Rehabilitation" },
  ],
  certifications: [],
};

export const blogCategories: BlogPost["category"][] = [
  "Clinic News",
  "Dental Care Tips",
  "Surgery Guide",
  "Patient Awareness",
];

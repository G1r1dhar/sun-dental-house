import CaseCategory from "../models/CaseCategory.js";
import CatalogSeedState from "../models/CatalogSeedState.js";
import Treatment from "../models/Treatment.js";
import TreatmentCategory from "../models/TreatmentCategory.js";

export const treatmentGroups = [
  {
    name: "General & Preventive",
    description: "Thoughtful check-ups and early diagnostics to help you keep your natural smile healthy.",
    whatIsIt: "A preventive visit or diagnostic service helps assess oral health and identify concerns early. The dentist reviews your concerns and examines your teeth and gums before discussing next steps.",
    symptoms: ["Tooth sensitivity, persistent toothache, or discomfort when chewing", "Bleeding gums, bad breath, or a mouth sore that does not heal", "It has been a while since your last dental check-up"],
    beforeCare: ["Bring a list of medicines, allergies, and previous dental X-rays if available", "Note when symptoms began and what makes them better or worse"],
    afterCare: ["Follow the dentist's cleaning and review recommendations", "Brush gently with a soft-bristle brush and keep regular check-ups"],
    services: ["Consultation", "Diagnosis with IntraOral Camera Screening", "RVG (Dental X-ray)", "Scaling and Polishing", "Pit and Fissure Sealant", "Geriatric Dentistry", "Oral Cancer Screening (Surgical Intervention)", "Biopsy"],
  },
  {
    name: "Restorations & Root Canal",
    description: "Comfort-focused care to relieve tooth pain and restore strength, function, and appearance.",
    whatIsIt: "Restorative care repairs or protects a tooth; root canal treatment is used when the inner pulp needs attention. The dentist examines the tooth, uses imaging when needed, and explains suitable options.",
    symptoms: ["Sharp or lingering pain with hot, cold, or sweet foods", "Pain when biting, a chipped tooth, or swelling near a tooth", "A damaged filling or a tooth that has become difficult to use"],
    beforeCare: ["Tell the dentist about pain, medicines, allergies, and relevant health conditions", "Ask what to expect and whether you should eat before your visit"],
    afterCare: ["Follow the dentist's instructions and attend recommended restoration visits", "Avoid hard chewing on a treated tooth until your dentist says it is safe", "Contact the clinic if pain or swelling worsens"],
    services: ["Microscopic Root Canals", "Root Canal", "Endodontics", "Post and Core", "Cosmetic Fillings", "Filling and Restoration", "Esthetic Restorations", "Anterior Teeth Restoration"],
  },
  {
    name: "Cosmetic & Smile Designing",
    description: "Personalized options designed to help your smile look and feel more like you.",
    whatIsIt: "Aesthetic dentistry includes options that may change the colour, shape, or appearance of teeth and facial features. The dentist discusses your goals, examines your oral health, and explains suitable options.",
    symptoms: ["Tooth discolouration, chips, uneven edges, or gaps you would like assessed", "You are considering a smile-design or facial-esthetics consultation", "A visible restoration no longer feels comfortable or looks as expected"],
    beforeCare: ["Share your goals, dental history, and any sensitivity or gum concerns", "Ask about expected steps, maintenance, and alternatives before treatment"],
    afterCare: ["Follow the care plan provided for your specific treatment", "Use a soft-bristle brush and keep recommended follow-up visits"],
    services: ["Smile Designing", "Teeth Whitening", "Bleaching", "Veneers", "Laminates", "Tooth Jewellery", "Aesthetic (Cosmetic) Dentistry", "Facial Esthetics", "Surgical Correction of Facial Aesthetics"],
  },
  {
    name: "Orthodontics & Aligners",
    description: "Options to guide teeth into a healthier alignment, with care tailored to your needs.",
    whatIsIt: "Orthodontic care guides teeth and bite alignment over time using options such as braces or clear aligners. The dentist assesses your bite and discusses a suitable plan and home care.",
    symptoms: ["Crowded, spaced, or noticeably crooked teeth", "Difficulty biting comfortably or teeth that do not meet evenly", "Jaw discomfort or snoring concerns you would like assessed"],
    beforeCare: ["Attend an examination and share any jaw, bite, or breathing concerns", "Ask about wear time, cleaning, follow-up visits, and expected duration"],
    afterCare: ["Follow appliance or aligner instructions and attend scheduled reviews", "Clean teeth and appliances carefully; wear retainers as instructed"],
    services: ["Invisalign", "Orthodontic Treatments Including Invisalign", "Braces", "Advance Orthodontics", "Orthodontic Treatment", "Retainers", "Sleep Apnea Treatment (Snoring)"],
  },
  {
    name: "Implants & Crowns",
    description: "Restorative solutions to replace missing teeth and help bring back a confident bite.",
    whatIsIt: "Implants, crowns, bridges, and dentures are restorative options that may replace or protect teeth and support chewing. The dentist examines your mouth and explains a staged plan and alternatives.",
    symptoms: ["One or more missing teeth or a gap that affects chewing", "A damaged tooth, loose denture, or difficulty keeping a restoration comfortable", "You would like an assessment of options for restoring your bite"],
    beforeCare: ["Share your health history, medicines, and previous dental treatment", "Ask about healing, maintenance, and follow-up visits for your treatment plan"],
    afterCare: ["Keep the area clean and follow the dentist's specific after-care instructions", "Attend follow-up visits and avoid hard chewing on a new restoration until advised"],
    services: ["Dental Implants", "Digital Dental Implantology", "Dental and Maxillofacial Implants", "Oral Implantologist And Oral and Maxillofacial Pathologist", "Zirconia", "Ceramic Crowns", "Dental Crowns and Bridges", "Full Mouth Rehabilitation", "Dentures", "Artificial Teeth", "Conventional Removable Complete Denture"],
  },
  {
    name: "Oral & Maxillofacial Surgery",
    description: "Assessment and surgical care for teeth, gums, jaws, and facial structures.",
    whatIsIt: "Oral and maxillofacial services address selected concerns involving teeth, gums, jaws, or facial structures. The dentist examines the area, reviews imaging when needed, and discusses recovery guidance.",
    symptoms: ["Persistent tooth pain, swelling, or difficulty opening your mouth", "A wisdom tooth causing repeated discomfort or gum irritation", "Jaw clicking, gum concerns, or facial injury that needs assessment"],
    beforeCare: ["Tell the dentist about medicines, allergies, and relevant health conditions", "Follow the clinic's instructions about eating, medicines, and arranging a ride"],
    afterCare: ["Follow written instructions and use medicines only as directed", "Choose soft foods and keep the area clean as advised", "Seek prompt clinical advice if bleeding, swelling, or pain worsens"],
    services: ["Wisdom Teeth Extraction", "Third Molar Removal", "Extraction", "Minor Oral Surgery", "Oral Surgery", "Gum Surgery", "Treatment of Periodontitis", "Advance Bone Grafting", "Treatment of TMJ Problems", "Corrective Jaw Surgery/Orthognathic Surgery", "Cleft Lip and Palate", "Cysts and Tumors of the Jaw", "Fractures of Jaws and Facial Bones", "Maxillofacial Trauma Maxillofacial Pathology", "Facial Bone Fracture Treatment"],
  },
  {
    name: "Pediatric Dentistry",
    description: "Gentle dental visits and preventive treatments for growing smiles.",
    whatIsIt: "Pediatric dentistry supports children's oral health as their teeth and jaws grow. The team adapts the visit to the child's age and discusses preventive or restorative options with a parent or guardian.",
    symptoms: ["Toothache, sensitivity, or visible spots on a child's teeth", "A baby tooth lost early or a permanent tooth coming in unevenly", "A child is due for a dental check-up or preventive advice"],
    beforeCare: ["Bring the child's health and dental history and any medicines they take", "Explain the visit in a calm, positive way and share concerns with the dentist"],
    afterCare: ["Help the child brush gently with a soft-bristle brush", "Follow guidance about sealants, space maintainers, and review visits", "Contact the clinic if pain or swelling appears after treatment"],
    services: ["Child Dentistry", "Space Maintainers", "Preventive Sealants"],
  },
];

export const caseCategories = ["Implants", "Root Canal", "Oral Surgery", "Smile Designing", "Orthodontics"];

function seedErrorIsDuplicate(error) {
  return error?.code === 11000;
}

export async function seedCatalog() {
  const seedState = await CatalogSeedState.findById("default-catalog");
  if (seedState) return;

  if ((await TreatmentCategory.countDocuments()) === 0) {
    for (const [order, category] of treatmentGroups.entries()) {
      try {
        await TreatmentCategory.findOneAndUpdate(
          { name: category.name },
          { $setOnInsert: { ...category, order } },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
      } catch (error) {
        if (!seedErrorIsDuplicate(error)) throw error;
      }
    }
  }

  if ((await Treatment.countDocuments()) === 0) {
    for (const category of treatmentGroups) {
      for (const [serviceOrder, name] of category.services.entries()) {
        try {
          await Treatment.findOneAndUpdate(
            { name },
            {
              $setOnInsert: {
                name,
                category: category.name,
                description: category.description,
                whatIsIt: category.whatIsIt,
                symptoms: category.symptoms,
                beforeCare: category.beforeCare,
                afterCare: category.afterCare,
                order: serviceOrder,
              },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true },
          );
        } catch (error) {
          if (!seedErrorIsDuplicate(error)) throw error;
        }
      }
    }
  }

  if ((await CaseCategory.countDocuments()) === 0) {
    for (const [order, name] of caseCategories.entries()) {
      try {
        await CaseCategory.findOneAndUpdate(
          { name },
          { $setOnInsert: { name, order } },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
      } catch (error) {
        if (!seedErrorIsDuplicate(error)) throw error;
      }
    }
  }

  try {
    await CatalogSeedState.create({ _id: "default-catalog" });
  } catch (error) {
    if (!seedErrorIsDuplicate(error)) throw error;
  }
}

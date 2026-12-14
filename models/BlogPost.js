import mongoose from "mongoose";

const blogCategories = [
  "Clinic News",
  "Dental Care Tips",
  "Surgery Guide",
  "Patient Awareness",
];

const blogPostSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    category: { type: String, enum: blogCategories, default: "Dental Care Tips" },
    contentType: {
      type: String,
      enum: ["Article / Clinic Update", "YouTube Video / Educational Reel", "Uploaded Video"],
      default: "Article / Clinic Update",
    },
    summary: { type: String, default: "", trim: true, maxlength: 400 },
    description: { type: String, default: "", trim: true, maxlength: 12000 },
    coverImageUrl: { type: String, default: "", maxlength: 4_200_000 },
    youtubeVideoId: { type: String, default: "", trim: true, match: /^[\w-]{0,20}$/ },
    videoUrl: { type: String, default: "", trim: true, maxlength: 240 },
    author: { type: String, default: "Dr. Diwakar Rao Pathangay", trim: true, maxlength: 120 },
    publishedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

blogPostSchema.index({ publishedAt: -1 });

const BlogPost = mongoose.models.BlogPost || mongoose.model("BlogPost", blogPostSchema);

export { blogCategories };
export default BlogPost;

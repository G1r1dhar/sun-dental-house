import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  ImagePlus,
  MapPin,
  Pencil,
  Plus,
  Save,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { CatalogUndoToast } from "./CatalogUndoToast";
import {
  blogCategories,
  defaultClinicLocation,
  defaultDoctorProfile,
  type BlogPost,
  type ClinicalCase,
  type ClinicLocation,
  type DoctorProfile,
} from "../data/cms";

type CmsTab = "profile" | "cases" | "blogs";
type Message = { error: string; notice: string };

type CaseDraft = Omit<ClinicalCase, "_id" | "createdAt">;
type BlogDraft = Omit<BlogPost, "_id" | "publishedAt">;

const emptyCase: CaseDraft = {
  title: "",
  surgeryType: "",
  patientSummary: "",
  procedureDetails: "",
  outcome: "",
  imageUrl: "",
  beforeImageUrl: "",
  duration: "",
  patientConsent: false,
  published: false,
  featured: true,
};

const emptyBlog: BlogDraft = {
  title: "",
  category: "Dental Care Tips",
  contentType: "Article / Clinic Update",
  summary: "",
  description: "",
  coverImageUrl: "",
  youtubeVideoId: "",
  videoUrl: "",
  author: "Dr. Diwakar Rao Pathangay",
};

function newClinicDraft(): ClinicLocation {
  return {
    ...defaultClinicLocation,
    id: "",
    _id: "",
    branchName: "",
    cityLabel: "",
    isPrimary: false,
    addressLine1: "",
    addressLine2: "",
    clinicEmail: "",
    phoneDisplay: "",
    whatsappNumber: "",
    plusCode: "",
    googleMapsUrl: "",
    mapEmbedUrl: "",
    displayOrder: 0,
  };
}

function youtubeVideoIdFromUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.hostname === "youtu.be" || url.hostname === "www.youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
      return /^[\w-]{11}$/.test(id) ? id : "";
    }
    if (!["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) return "";
    const id = url.pathname === "/watch"
      ? url.searchParams.get("v")
      : url.pathname.match(/^\/(?:shorts|embed)\/([\w-]{11})/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

async function requestJson<T>(url: string, pin: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${pin}`,
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.message || "The content request could not be completed.");
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function ImageField({
  label,
  value,
  onChange,
  circular = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  circular?: boolean;
}) {
  const [uploadError, setUploadError] = useState("");

  const readFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError("Choose an image smaller than 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onChange(reader.result);
        setUploadError("");
      }
    };
    reader.onerror = () => setUploadError("This image could not be read. Try another file.");
    reader.readAsDataURL(file);
  };

  return (
    <div className="cms-image-field">
      <label className="form-field">
        <span>{label} URL <small>Optional</small></span>
        <input
          autoComplete="url"
          onChange={(event) => onChange(event.target.value)}
          placeholder="https://…"
          type="url"
          value={value.startsWith("data:image/") ? "" : value}
        />
      </label>
      <label className="cms-upload-button">
        <ImagePlus size={16} /> Choose from device
        <input accept="image/jpeg,image/png,image/webp" onChange={readFile} type="file" />
      </label>
      <small className="cms-upload-hint">JPEG, PNG or WebP · up to 2 MB</small>
      {uploadError && <p className="cms-inline-error" role="alert">{uploadError}</p>}
      {value && (
        <div className={`cms-image-preview ${circular ? "cms-profile-image-preview" : ""}`}>
          <img alt={`${label} preview`} src={value} />
          <button aria-label={`Remove ${label.toLowerCase()}`} onClick={() => onChange("")} type="button">Remove</button>
        </div>
      )}
    </div>
  );
}

function Feedback({ error, notice }: Message) {
  if (!error && !notice) return null;
  return error
    ? <p className="portal-error" role="alert"><CircleAlert size={16} /> {error}</p>
    : <p className="portal-notice" role="status"><Check size={16} /> {notice}</p>;
}

export function DoctorCmsTabs({ activeTab, adminPin }: { activeTab: CmsTab; adminPin: string }) {
  const [profile, setProfile] = useState<DoctorProfile>(defaultDoctorProfile);
  const [clinics, setClinics] = useState<ClinicLocation[]>([]);
  const [clinicDraft, setClinicDraft] = useState<ClinicLocation>(newClinicDraft);
  const [editingClinicId, setEditingClinicId] = useState("");
  const [clinicFormOpen, setClinicFormOpen] = useState(false);
  const [syncBranchWhatsApp, setSyncBranchWhatsApp] = useState(true);
  const [cases, setCases] = useState<ClinicalCase[]>([]);
  const [caseCategories, setCaseCategories] = useState<Array<{ _id: string; name: string; order: number }>>([]);
  const [newCaseCategory, setNewCaseCategory] = useState("");
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [caseDraft, setCaseDraft] = useState<CaseDraft>(emptyCase);
  const [editingCaseId, setEditingCaseId] = useState("");
  const [blogDraft, setBlogDraft] = useState<BlogDraft>(emptyBlog);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoUploadError, setVideoUploadError] = useState("");
  const [newBadge, setNewBadge] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>({ error: "", notice: "" });
  const [undoNotice, setUndoNotice] = useState<{ id: string; label: string } | null>(null);
  const [categoryDelete, setCategoryDelete] = useState<{
    category: { _id: string; name: string; order: number };
    strategy: "move" | "delete";
    targetCategory: string;
  } | null>(null);
  const dismissUndo = useCallback(() => setUndoNotice(null), []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/clinics", { cache: "no-store" }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load clinic locations.");
        return result.clinics as ClinicLocation[];
      }),
      fetch("/api/doctor-profile", { cache: "no-store" }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load doctor profile.");
        return result.profile as DoctorProfile;
      }),
      requestJson<{ cases: ClinicalCase[] }>("/api/admin/cases", adminPin).then((result) => {
        return result.cases;
      }),
      fetch("/api/case-categories", { cache: "no-store" }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load case categories.");
        return result.categories as Array<{ _id: string; name: string; order: number }>;
      }),
      fetch("/api/blogs", { cache: "no-store" }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load articles.");
        return result.posts as BlogPost[];
      }),
    ])
      .then(([loadedClinics, loadedProfile, loadedCases, loadedCategories, loadedPosts]) => {
        if (!active) return;
        setProfile({ ...defaultDoctorProfile, ...loadedProfile });
        setClinics(loadedClinics);
        setCases(loadedCases);
        setCaseCategories(loadedCategories);
        if (loadedCategories.length) {
          setCaseDraft((current) => ({ ...current, surgeryType: current.surgeryType || loadedCategories[0].name }));
        }
        setPosts(loadedPosts);
        setMessage({ error: "", notice: "" });
      })
      .catch((error: unknown) => {
        if (active) {
          setMessage({
            error: error instanceof Error ? error.message : "The content manager is unavailable.",
            notice: "",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [adminPin]);

  const updateProfileField = <K extends keyof DoctorProfile>(field: K, value: DoctorProfile[K]) => {
    setProfile((current) => ({ ...current, [field]: value }));
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage({ error: "", notice: "" });
    try {
      const result = await requestJson<{ profile: DoctorProfile }>("/api/doctor-profile", adminPin, {
        method: "PUT",
        body: JSON.stringify(profile),
      });
      setProfile({ ...defaultDoctorProfile, ...result.profile });
      window.dispatchEvent(new Event("sdh-profile-update"));
      setMessage({ error: "", notice: "Profile updated on live website!" });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to save profile.", notice: "" });
    } finally {
      setSaving(false);
    }
  };

  const refreshClinicLocations = async () => {
    const response = await fetch("/api/clinics", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Unable to load clinic locations.");
    setClinics(result.clinics as ClinicLocation[]);
    window.dispatchEvent(new Event("sdh-profile-update"));
  };

  const saveClinicBranch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage({ error: "", notice: "" });
    try {
      if (editingClinicId) {
        await requestJson<{ clinic: ClinicLocation }>(`/api/doctor/clinics/${editingClinicId}`, adminPin, {
          method: "PUT",
          body: JSON.stringify(clinicDraft),
        });
      } else {
        await requestJson<{ clinic: ClinicLocation }>("/api/doctor/clinics", adminPin, {
          method: "POST",
          body: JSON.stringify(clinicDraft),
        });
      }
      await refreshClinicLocations();
      setClinicFormOpen(false);
      setEditingClinicId("");
      setClinicDraft(newClinicDraft());
      setMessage({ error: "", notice: "Clinic branch saved and primary contact details updated." });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to save clinic branch.", notice: "" });
    } finally {
      setSaving(false);
    }
  };

  const editClinicBranch = (clinic: ClinicLocation) => {
    setClinicDraft({ ...clinic });
    setEditingClinicId(clinic.id);
    setClinicFormOpen(true);
  };

  const addClinicBranch = () => {
    setClinicDraft(newClinicDraft());
    setEditingClinicId("");
    setSyncBranchWhatsApp(true);
    setClinicFormOpen(true);
  };

  const deleteClinicBranch = async (clinic: ClinicLocation) => {
    if (clinics.length <= 1) {
      setMessage({ error: "At least one clinic location must remain.", notice: "" });
      return;
    }
    if (!window.confirm(`Remove ${clinic.branchName}? This cannot be undone.`)) return;
    setSaving(true);
    setMessage({ error: "", notice: "" });
    try {
      const result = await requestJson<{ clinics: ClinicLocation[] }>(`/api/doctor/clinics/${clinic.id}`, adminPin, {
        method: "DELETE",
      });
      setClinics(result.clinics);
      window.dispatchEvent(new Event("sdh-profile-update"));
      setMessage({ error: "", notice: "Clinic branch removed." });
      if (editingClinicId === clinic.id) setClinicFormOpen(false);
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to remove clinic branch.", notice: "" });
    } finally {
      setSaving(false);
    }
  };

  const reorderClinicBranch = async (index: number, direction: -1 | 1) => {
    const ordered = [...clinics];
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    try {
      const result = await requestJson<{ clinics: ClinicLocation[] }>("/api/doctor/clinics/reorder", adminPin, {
        method: "PATCH",
        body: JSON.stringify({ orderedIds: ordered.map((clinic) => clinic.id) }),
      });
      setClinics(result.clinics);
      window.dispatchEvent(new Event("sdh-profile-update"));
      setMessage({ error: "", notice: "Clinic branch order updated." });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to reorder clinic branches.", notice: "" });
    }
  };

  const setPrimaryClinicBranch = async (clinic: ClinicLocation) => {
    setSaving(true);
    try {
      await requestJson<{ clinic: ClinicLocation }>(`/api/doctor/clinics/${clinic.id}`, adminPin, {
        method: "PUT",
        body: JSON.stringify({ ...clinic, isPrimary: true }),
      });
      await refreshClinicLocations();
      setMessage({ error: "", notice: `${clinic.branchName} is now the primary clinic.` });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to change the primary clinic.", notice: "" });
    } finally {
      setSaving(false);
    }
  };

  const publishCase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage({ error: "", notice: "" });
    try {
      const result = await requestJson<{ case: ClinicalCase }>(
        editingCaseId ? `/api/cases/${editingCaseId}` : "/api/cases",
        adminPin,
        {
        method: editingCaseId ? "PUT" : "POST",
        body: JSON.stringify(caseDraft),
      });
      setCases((current) => editingCaseId
        ? current.map((item) => item._id === editingCaseId ? result.case : item)
        : [result.case, ...current]);
      setCaseDraft(emptyCase);
      setEditingCaseId("");
      setMessage({ error: "", notice: result.case.published ? "Solved case published on the public website." : "Case saved privately. Patient permission is required to publish." });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to publish case.", notice: "" });
    } finally {
      setSaving(false);
    }
  };

  const addCaseCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const result = await requestJson<{ category: { _id: string; name: string; order: number } }>("/api/admin/case-categories", adminPin, {
        method: "POST",
        body: JSON.stringify({ name: newCaseCategory }),
      });
      setCaseCategories((current) => [...current, result.category].sort((a, b) => a.order - b.order));
      setNewCaseCategory("");
      setCaseDraft((draft) => ({ ...draft, surgeryType: draft.surgeryType || result.category.name }));
      setMessage({ error: "", notice: "Case category added." });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to add category.", notice: "" });
    }
  };

  const renameCaseCategory = async (category: { _id: string; name: string; order: number }) => {
    const name = window.prompt("Rename case category", category.name)?.trim();
    if (!name || name === category.name) return;
    try {
      const result = await requestJson<{ category: { _id: string; name: string; order: number }; undoId?: string }>(`/api/admin/case-categories/${category._id}`, adminPin, {
        method: "PUT",
        body: JSON.stringify({ name }),
      });
      setCaseCategories((current) => current.map((item) => item._id === category._id ? result.category : item));
      setCases((current) => current.map((item) => item.surgeryType === category.name ? { ...item, surgeryType: name } : item));
      setCaseDraft((draft) => draft.surgeryType === category.name ? { ...draft, surgeryType: name } : draft);
      setMessage({ error: "", notice: "Case category renamed." });
      if (result.undoId) setUndoNotice({ id: result.undoId, label: `Category "${category.name}" renamed —` });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to rename category.", notice: "" });
    }
  };

  const deleteCaseCategory = async () => {
    if (!categoryDelete) return;
    const { category, strategy, targetCategory } = categoryDelete;
    try {
      const result = await requestJson<{ undoId: string }>(`/api/admin/case-categories/${category._id}`, adminPin, {
        method: "DELETE",
        body: JSON.stringify({ strategy, targetCategory }),
      });
      setCaseCategories((current) => current.filter((item) => item._id !== category._id));
      setCases((current) => strategy === "delete"
        ? current.filter((item) => item.surgeryType !== category.name)
        : current.map((item) => item.surgeryType === category.name ? { ...item, surgeryType: targetCategory } : item));
      setCaseDraft((current) => current.surgeryType === category.name
        ? { ...current, surgeryType: strategy === "move" ? targetCategory : caseCategories.find((item) => item._id !== category._id)?.name ?? "" }
        : current);
      setCategoryDelete(null);
      setMessage({ error: "", notice: "Case category removed." });
      setUndoNotice({ id: result.undoId, label: `Category "${category.name}" removed —` });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to delete category.", notice: "" });
    }
  };

  const reorderCaseCategory = async (index: number, direction: -1 | 1) => {
    const next = [...caseCategories];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    try {
      const result = await requestJson<{ categories: typeof caseCategories; undoId: string }>("/api/admin/case-categories/reorder", adminPin, {
        method: "PATCH",
        body: JSON.stringify({ orderedIds: next.map((item) => item._id) }),
      });
      setCaseCategories(result.categories);
      setUndoNotice({ id: result.undoId, label: "Care journey categories reordered —" });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to reorder categories.", notice: "" });
    }
  };

  const publishBlog = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage({ error: "", notice: "" });
    try {
      const result = await requestJson<{ post: BlogPost }>("/api/blogs", adminPin, {
        method: "POST",
        body: JSON.stringify(blogDraft),
      });
      setPosts((current) => [result.post, ...current]);
      setBlogDraft(emptyBlog);
      setYoutubeUrl("");
      setVideoUploadError("");
      setMessage({ error: "", notice: "Content published in News & Blogs." });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "Unable to publish content.", notice: "" });
    } finally {
      setSaving(false);
    }
  };

  const uploadVideo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["video/mp4", "video/webm"].includes(file.type)) {
      setVideoUploadError("Choose an MP4 or WebM video.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setVideoUploadError("Choose a video smaller than 15 MB.");
      return;
    }
    setVideoUploading(true);
    setVideoUploadError("");
    try {
      const response = await fetch("/api/admin/videos", {
        method: "POST",
        headers: { "Content-Type": file.type, Authorization: `Bearer ${adminPin}` },
        body: file,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Video upload failed.");
      setBlogDraft((draft) => ({
        ...draft,
        contentType: "Uploaded Video",
        videoUrl: result.videoUrl,
      }));
      setMessage({ error: "", notice: "Video uploaded. Add its title and publish when ready." });
    } catch (error) {
      setVideoUploadError(error instanceof Error ? error.message : "Video upload failed.");
    } finally {
      setVideoUploading(false);
    }
  };

  const deleteContent = async (kind: "cases" | "blogs", id: string) => {
    const noun = kind === "cases" ? "case" : "article";
    if (!window.confirm(`Delete this ${noun}? It will be removed from the public website.`)) return;
    setSaving(true);
    setMessage({ error: "", notice: "" });
    try {
      await requestJson(`/api/${kind}/${id}`, adminPin, { method: "DELETE" });
      if (kind === "cases") {
        setCases((current) => current.filter((item) => item._id !== id));
        window.dispatchEvent(new Event("sdh-catalog-update"));
      }
      else setPosts((current) => current.filter((item) => item._id !== id));
      setMessage({ error: "", notice: `The ${noun} was deleted.` });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : `Unable to delete ${noun}.`, notice: "" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="portal-empty"><span className="small-loader" /> Loading clinic content…</div>;
  }

  return (
    <div className="cms-dashboard-content">
      <Feedback {...message} />
      <CatalogUndoToast
        adminPin={adminPin}
        notice={undoNotice}
        onDismiss={dismissUndo}
        onUndo={async () => {
          const [categoryResponse, caseResult] = await Promise.all([
            fetch("/api/case-categories", { cache: "no-store" }),
            requestJson<{ cases: ClinicalCase[] }>("/api/admin/cases", adminPin),
          ]);
          const categoryResult = await categoryResponse.json();
          if (!categoryResponse.ok || !categoryResult.categories) throw new Error("Unable to refresh case categories after undo.");
          setCaseCategories(categoryResult.categories);
          setCases(caseResult.cases);
        }}
      />

      {activeTab === "profile" && (
        <>
        <form className="cms-editor-card" onSubmit={saveProfile}>
          <div className="cms-editor-heading">
            <div><h3>Doctor Profile &amp; About</h3><p>Manage the public biography, qualifications, and clinical background.</p></div>
          </div>
          <div className="cms-form-grid">
            <label className="form-field"><span>Doctor name</span><input maxLength={120} onChange={(event) => updateProfileField("name", event.target.value)} required value={profile.name} /></label>
            <label className="form-field"><span>Role / title</span><input maxLength={120} onChange={(event) => updateProfileField("role", event.target.value)} required value={profile.role} /></label>
            <ImageField circular label="Profile photo" onChange={(value) => updateProfileField("profileImageUrl", value)} value={profile.profileImageUrl} />
            <label className="form-field cms-form-full"><span>About the doctor &amp; clinical philosophy</span><textarea maxLength={5000} onChange={(event) => updateProfileField("bio", event.target.value)} required rows={5} value={profile.bio} /></label>
            <div className="cms-form-full cms-badge-editor">
              <span className="cms-label">Qualification badges</span>
              <div className="cms-badge-list">
                {profile.badges.map((badge, index) => (
                  <span className="cms-badge" key={`${badge}-${index}`}>
                    {badge}
                    <button aria-label={`Remove ${badge} badge`} onClick={() => updateProfileField("badges", profile.badges.filter((_, row) => row !== index))} type="button"><Trash2 size={12} /></button>
                  </span>
                ))}
              </div>
              <div className="cms-badge-add">
                <input
                  aria-label="New qualification badge"
                  maxLength={80}
                  onChange={(event) => setNewBadge(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      const badge = newBadge.trim();
                      if (badge && !profile.badges.includes(badge) && profile.badges.length < 10) {
                        updateProfileField("badges", [...profile.badges, badge]);
                        setNewBadge("");
                      }
                    }
                  }}
                  placeholder="Add a qualification or credential"
                  value={newBadge}
                />
                <button
                  className="cms-add-row"
                  disabled={!newBadge.trim() || profile.badges.length >= 10}
                  onClick={() => {
                    const badge = newBadge.trim();
                    if (badge && !profile.badges.includes(badge)) {
                      updateProfileField("badges", [...profile.badges, badge]);
                      setNewBadge("");
                    }
                  }}
                  type="button"
                >
                  <Plus size={15} /> Add badge
                </button>
              </div>
            </div>
          </div>
          <div className="cms-repeat-section">
            <div className="cms-repeat-heading"><h4>Profile highlights</h4><button className="cms-add-row" disabled={profile.highlights.length >= 8} onClick={() => updateProfileField("highlights", [...profile.highlights, { title: "", subtitle: "", icon: "sparkles" }])} type="button"><Plus size={15} /> Add highlight</button></div>
            {profile.highlights.map((highlight, index) => (
              <div className="cms-repeat-row" key={`highlight-${index}`}>
                <input aria-label="Highlight title" maxLength={100} onChange={(event) => updateProfileField("highlights", profile.highlights.map((item, row) => row === index ? { ...item, title: event.target.value } : item))} placeholder="Title" value={highlight.title} />
                <input aria-label="Highlight subtitle" maxLength={200} onChange={(event) => updateProfileField("highlights", profile.highlights.map((item, row) => row === index ? { ...item, subtitle: event.target.value } : item))} placeholder="Short supporting line" value={highlight.subtitle} />
                <select aria-label="Highlight icon" onChange={(event) => updateProfileField("highlights", profile.highlights.map((item, row) => row === index ? { ...item, icon: event.target.value } : item))} value={highlight.icon}>
                  <option value="heart">Care</option><option value="shield">Evidence</option><option value="sparkles">Advanced care</option>
                </select>
                <button aria-label="Remove highlight" className="cms-remove-row" onClick={() => updateProfileField("highlights", profile.highlights.filter((_, row) => row !== index))} type="button"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
          <div className="cms-repeat-section">
            <div className="cms-repeat-heading"><h4>Profile statistics</h4><button className="cms-add-row" disabled={profile.stats.length >= 8} onClick={() => updateProfileField("stats", [...profile.stats, { value: "", label: "" }])} type="button"><Plus size={15} /> Add statistic</button></div>
            {profile.stats.map((stat, index) => (
              <div className="cms-repeat-row cms-stat-row" key={`stat-${index}`}>
                <input aria-label="Statistic value" maxLength={24} onChange={(event) => updateProfileField("stats", profile.stats.map((item, row) => row === index ? { ...item, value: event.target.value } : item))} placeholder="e.g. 14+" value={stat.value} />
                <input aria-label="Statistic label" maxLength={100} onChange={(event) => updateProfileField("stats", profile.stats.map((item, row) => row === index ? { ...item, label: event.target.value } : item))} placeholder="What this number represents" value={stat.label} />
                <button aria-label="Remove statistic" className="cms-remove-row" onClick={() => updateProfileField("stats", profile.stats.filter((_, row) => row !== index))} type="button"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
          <div className="cms-repeat-section">
            <div className="cms-repeat-heading"><h4>Clinical milestones</h4><button className="cms-add-row" disabled={profile.milestones.length >= 20} onClick={() => updateProfileField("milestones", [...profile.milestones, ""])} type="button"><Plus size={15} /> Add milestone</button></div>
            {profile.milestones.map((milestone, index) => (
              <div className="cms-repeat-row cms-stat-row" key={`milestone-${index}`}>
                <input aria-label="Clinical milestone" maxLength={300} onChange={(event) => updateProfileField("milestones", profile.milestones.map((item, row) => row === index ? event.target.value : item))} placeholder="Clinic milestone or philosophy" value={milestone} />
                <button aria-label="Remove milestone" className="cms-remove-row" onClick={() => updateProfileField("milestones", profile.milestones.filter((_, row) => row !== index))} type="button"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
          <div className="cms-repeat-section">
            <div className="cms-repeat-heading"><h4>Education &amp; academic background</h4><button className="cms-add-row" disabled={profile.education.length >= 12} onClick={() => updateProfileField("education", [...profile.education, { degree: "", institution: "", year: "", specialization: "" }])} type="button"><Plus size={15} /> Add education</button></div>
            {profile.education.map((item, index) => (
              <div className="cms-repeat-row cms-profile-entry" key={`education-${index}`}>
                <input aria-label="Degree" maxLength={120} onChange={(event) => updateProfileField("education", profile.education.map((row, position) => position === index ? { ...row, degree: event.target.value } : row))} placeholder="Degree" value={item.degree} />
                <input aria-label="Institution" maxLength={180} onChange={(event) => updateProfileField("education", profile.education.map((row, position) => position === index ? { ...row, institution: event.target.value } : row))} placeholder="University / institution (optional)" value={item.institution} />
                <input aria-label="Year" maxLength={30} onChange={(event) => updateProfileField("education", profile.education.map((row, position) => position === index ? { ...row, year: event.target.value } : row))} placeholder="Year" value={item.year} />
                <input aria-label="Specialization highlights" maxLength={300} onChange={(event) => updateProfileField("education", profile.education.map((row, position) => position === index ? { ...row, specialization: event.target.value } : row))} placeholder="Specialization highlights" value={item.specialization} />
                <button aria-label="Remove education" className="cms-remove-row" onClick={() => updateProfileField("education", profile.education.filter((_, row) => row !== index))} type="button"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
          <div className="cms-repeat-section">
            <div className="cms-repeat-heading"><h4>Core specializations</h4><button className="cms-add-row" disabled={profile.specializations.length >= 20} onClick={() => updateProfileField("specializations", [...profile.specializations, { title: "", description: "", treatment: "" }])} type="button"><Plus size={15} /> Add specialization</button></div>
            {profile.specializations.map((item, index) => (
              <div className="cms-repeat-row cms-profile-entry" key={`specialty-${index}`}>
                <input aria-label="Specialization title" maxLength={120} onChange={(event) => updateProfileField("specializations", profile.specializations.map((row, position) => position === index ? { ...row, title: event.target.value } : row))} placeholder="Specialty" value={item.title} />
                <input aria-label="Specialization description" maxLength={300} onChange={(event) => updateProfileField("specializations", profile.specializations.map((row, position) => position === index ? { ...row, description: event.target.value } : row))} placeholder="Short description" value={item.description} />
                <input aria-label="Related treatment" maxLength={120} onChange={(event) => updateProfileField("specializations", profile.specializations.map((row, position) => position === index ? { ...row, treatment: event.target.value } : row))} placeholder="Related treatment name" value={item.treatment} />
                <button aria-label="Remove specialization" className="cms-remove-row" onClick={() => updateProfileField("specializations", profile.specializations.filter((_, row) => row !== index))} type="button"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
          <div className="cms-repeat-section">
            <div className="cms-repeat-heading"><h4>Certifications, fellowships &amp; memberships</h4><button className="cms-add-row" disabled={profile.certifications.length >= 30} onClick={() => updateProfileField("certifications", [...profile.certifications, { title: "", description: "" }])} type="button"><Plus size={15} /> Add credential</button></div>
            {profile.certifications.map((item, index) => (
              <div className="cms-repeat-row cms-profile-entry" key={`certificate-${index}`}>
                <input aria-label="Certificate title" maxLength={160} onChange={(event) => updateProfileField("certifications", profile.certifications.map((row, position) => position === index ? { ...row, title: event.target.value } : row))} placeholder="Certificate / fellowship / membership" value={item.title} />
                <input aria-label="Certification description" maxLength={500} onChange={(event) => updateProfileField("certifications", profile.certifications.map((row, position) => position === index ? { ...row, description: event.target.value } : row))} placeholder="Description" value={item.description} />
                <button aria-label="Remove credential" className="cms-remove-row" onClick={() => updateProfileField("certifications", profile.certifications.filter((_, row) => row !== index))} type="button"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
          <button className="button button-primary cms-save-button" disabled={saving} type="submit"><Save size={16} /> {saving ? "Saving…" : "Save Profile Changes"}</button>
        </form>
        <section className="cms-editor-card clinic-branches-manager">
          <div className="cms-editor-heading clinic-branches-heading">
            <div><h3>Clinic Locations &amp; Expansion Manager</h3><p>Manage branch details, patient-facing location choices, and which clinic supplies default contact details.</p></div>
            <button className="cms-add-row" onClick={addClinicBranch} type="button"><Plus size={15} /> Add New Clinic Location</button>
          </div>
          {clinics.length === 0 ? (
            <p className="cms-inline-hint">Loading clinic locations…</p>
          ) : (
            <div className="clinic-branch-list">
              {clinics.map((clinic, index) => (
                <article className={`clinic-branch-row ${clinic.isPrimary ? "is-primary" : ""}`} key={clinic.id}>
                  <div className="clinic-branch-summary">
                    <span className="clinic-branch-icon"><MapPin size={18} /></span>
                    <div className="clinic-branch-copy">
                      <div className="clinic-branch-title">
                        <strong>{clinic.branchName}</strong>
                        {clinic.isPrimary && <span className="clinic-primary-badge"><Star size={12} /> Primary</span>}
                      </div>
                      <span>{clinic.cityLabel} · {clinic.addressLine1} {clinic.addressLine2}</span>
                      <small>{clinic.timingsDays} · {clinic.timingsHours} · {clinic.phoneDisplay}</small>
                    </div>
                  </div>
                  <div className="clinic-branch-actions">
                    <button aria-label={`Move ${clinic.branchName} up`} className="cms-icon-button" disabled={index === 0 || saving} onClick={() => void reorderClinicBranch(index, -1)} type="button"><ChevronUp size={16} /></button>
                    <button aria-label={`Move ${clinic.branchName} down`} className="cms-icon-button" disabled={index === clinics.length - 1 || saving} onClick={() => void reorderClinicBranch(index, 1)} type="button"><ChevronDown size={16} /></button>
                    <button className="cms-icon-button" onClick={() => editClinicBranch(clinic)} type="button"><Pencil size={15} /> <span>Edit</span></button>
                    {!clinic.isPrimary && <button className="cms-icon-button" disabled={saving} onClick={() => void setPrimaryClinicBranch(clinic)} type="button"><Star size={15} /> <span>Set Primary</span></button>}
                    <button aria-label={`Delete ${clinic.branchName}`} className="cms-icon-button is-danger" disabled={saving || clinics.length <= 1} onClick={() => void deleteClinicBranch(clinic)} type="button"><Trash2 size={15} /></button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {clinicFormOpen && (
            <form className="clinic-branch-form" onSubmit={saveClinicBranch}>
              <div className="cms-editor-heading">
                <div><h4>{editingClinicId ? `Edit ${clinicDraft.branchName}` : "Add a clinic branch"}</h4><p>Branch-specific address, hours, contact details, and map links.</p></div>
                <button aria-label="Close clinic branch form" className="cms-icon-button" onClick={() => setClinicFormOpen(false)} type="button"><X size={16} /></button>
              </div>
              <div className="cms-form-grid">
                <label className="form-field"><span>Branch name</span><input maxLength={160} onChange={(event) => setClinicDraft((current) => ({ ...current, branchName: event.target.value }))} placeholder="Sun Dental House – Visakhapatnam" required value={clinicDraft.branchName} /></label>
                <label className="form-field"><span>City label</span><input maxLength={100} onChange={(event) => setClinicDraft((current) => ({ ...current, cityLabel: event.target.value }))} placeholder="Visakhapatnam" required value={clinicDraft.cityLabel} /></label>
                <label className="form-field cms-form-full"><span>Street / landmark</span><input maxLength={200} onChange={(event) => setClinicDraft((current) => ({ ...current, addressLine1: event.target.value }))} required value={clinicDraft.addressLine1} /></label>
                <label className="form-field cms-form-full"><span>City / state / PIN</span><input maxLength={200} onChange={(event) => setClinicDraft((current) => ({ ...current, addressLine2: event.target.value }))} required value={clinicDraft.addressLine2} /></label>
                <label className="form-field"><span>Working days</span><input maxLength={100} onChange={(event) => setClinicDraft((current) => ({ ...current, timingsDays: event.target.value }))} required value={clinicDraft.timingsDays} /></label>
                <label className="form-field"><span>Opening / closing hours</span><input maxLength={100} onChange={(event) => setClinicDraft((current) => ({ ...current, timingsHours: event.target.value }))} required value={clinicDraft.timingsHours} /></label>
                <label className="form-field"><span>Availability badge</span><input maxLength={80} onChange={(event) => setClinicDraft((current) => ({ ...current, statusBadge: event.target.value }))} placeholder="Open daily" required value={clinicDraft.statusBadge} /></label>
                <label className="form-field"><span>Display phone</span><input autoComplete="tel" inputMode="tel" maxLength={24} onChange={(event) => {
                  const phoneDisplay = event.target.value;
                  const digits = phoneDisplay.replace(/\D/g, "");
                  const local = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
                  setClinicDraft((current) => ({
                    ...current,
                    phoneDisplay,
                    ...(syncBranchWhatsApp ? { whatsappNumber: local.length === 10 ? `91${local}` : "" } : {}),
                  }));
                }} required value={clinicDraft.phoneDisplay} /></label>
                <label className="form-field"><span>WhatsApp number</span><input inputMode="numeric" maxLength={15} onChange={(event) => {
                  setSyncBranchWhatsApp(false);
                  setClinicDraft((current) => ({ ...current, whatsappNumber: event.target.value.replace(/\D/g, "") }));
                }} required value={clinicDraft.whatsappNumber} /></label>
                <label className="cms-checkbox-field"><input checked={syncBranchWhatsApp} onChange={(event) => {
                  const checked = event.target.checked;
                  setSyncBranchWhatsApp(checked);
                  if (checked) {
                    const digits = clinicDraft.phoneDisplay.replace(/\D/g, "");
                    const local = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
                    setClinicDraft((current) => ({ ...current, whatsappNumber: local.length === 10 ? `91${local}` : "" }));
                  }
                }} type="checkbox" /> Keep WhatsApp synced with phone</label>
                <label className="form-field"><span>Clinic email</span><input autoComplete="email" maxLength={254} onChange={(event) => setClinicDraft((current) => ({ ...current, clinicEmail: event.target.value }))} required type="email" value={clinicDraft.clinicEmail} /></label>
                <label className="form-field"><span>Google Maps Plus Code</span><input maxLength={120} onChange={(event) => setClinicDraft((current) => ({ ...current, plusCode: event.target.value }))} required value={clinicDraft.plusCode} /></label>
                <label className="form-field cms-form-full"><span>Get Directions URL</span><input maxLength={1000} onChange={(event) => setClinicDraft((current) => ({ ...current, googleMapsUrl: event.target.value }))} placeholder="https://www.google.com/maps/search/?api=1&query=..." required type="url" value={clinicDraft.googleMapsUrl} /></label>
                <label className="form-field cms-form-full"><span>Map Embed URL <small>Optional; a map is generated from the address if blank</small></span><input maxLength={2000} onChange={(event) => setClinicDraft((current) => ({ ...current, mapEmbedUrl: event.target.value }))} placeholder="https://www.google.com/maps/embed?..." type="url" value={clinicDraft.mapEmbedUrl} /></label>
                <label className="cms-checkbox-field"><input checked={clinicDraft.isPrimary} onChange={(event) => setClinicDraft((current) => ({ ...current, isPrimary: event.target.checked }))} type="checkbox" /> Use as primary clinic contact across the site</label>
              </div>
              <div className="clinic-settings-actions">
                <button className="button button-primary" disabled={saving} type="submit"><Save size={16} /> {saving ? "Saving…" : editingClinicId ? "Save Branch Changes" : "Add Clinic Branch"}</button>
                <button className="button button-secondary" onClick={() => setClinicFormOpen(false)} type="button">Cancel</button>
              </div>
            </form>
          )}
        </section>
        </>
      )}

      {activeTab === "cases" && (
        <div className="cms-management-grid">
          <section className="cms-editor-card">
            <div className="cms-editor-heading"><div><h3>Care journey categories</h3><p>Public filter labels follow this order.</p></div></div>
            <form className="cms-badge-add" onSubmit={addCaseCategory}>
              <input aria-label="New case category" maxLength={80} onChange={(event) => setNewCaseCategory(event.target.value)} placeholder="New category name" required value={newCaseCategory} />
              <button className="cms-add-row" type="submit"><Plus size={15} /> Add category</button>
            </form>
            {caseCategories.map((category, index) => (
              <div className="cms-category-row" key={category._id}>
                <strong>{category.name}</strong>
                <button aria-label={`Move ${category.name} up`} disabled={index === 0} onClick={() => void reorderCaseCategory(index, -1)} type="button">↑</button>
                <button aria-label={`Move ${category.name} down`} disabled={index === caseCategories.length - 1} onClick={() => void reorderCaseCategory(index, 1)} type="button">↓</button>
                <button onClick={() => void renameCaseCategory(category)} type="button">Rename</button>
                <button aria-label={`Delete ${category.name}`} className="cms-delete-button" onClick={() => setCategoryDelete({
                  category,
                  strategy: caseCategories.some((item) => item._id !== category._id) ? "move" : "delete",
                  targetCategory: caseCategories.find((item) => item._id !== category._id)?.name ?? "",
                })} type="button"><Trash2 size={15} /></button>
              </div>
            ))}
          </section>
          <form className="cms-editor-card" onSubmit={publishCase}>
            <div className="cms-editor-heading"><div><h3>{editingCaseId ? "Edit care journey" : "Add surgery / solved case"}</h3><p>Public cases require patient permission before publishing.</p></div></div>
            <div className="cms-form-grid">
              <label className="form-field cms-form-full"><span>Case title</span><input maxLength={160} onChange={(event) => setCaseDraft((draft) => ({ ...draft, title: event.target.value }))} required value={caseDraft.title} /></label>
              <label className="form-field cms-form-full"><span>Type of surgery</span><select onChange={(event) => setCaseDraft((draft) => ({ ...draft, surgeryType: event.target.value }))} required value={caseDraft.surgeryType}>{caseCategories.map((category) => <option key={category._id} value={category.name}>{category.name}</option>)}</select></label>
              <ImageField label="Case image" onChange={(value) => setCaseDraft((draft) => ({ ...draft, imageUrl: value }))} value={caseDraft.imageUrl} />
              <ImageField label="Before-treatment image" onChange={(value) => setCaseDraft((draft) => ({ ...draft, beforeImageUrl: value }))} value={caseDraft.beforeImageUrl} />
              <label className="form-field cms-form-full"><span>Patient concern / summary</span><textarea maxLength={500} onChange={(event) => setCaseDraft((draft) => ({ ...draft, patientSummary: event.target.value }))} rows={2} value={caseDraft.patientSummary} /></label>
              <label className="form-field cms-form-full"><span>Procedure details</span><textarea maxLength={5000} onChange={(event) => setCaseDraft((draft) => ({ ...draft, procedureDetails: event.target.value }))} rows={4} value={caseDraft.procedureDetails} /></label>
              <label className="form-field cms-form-full"><span>Outcome &amp; recovery</span><textarea maxLength={2000} onChange={(event) => setCaseDraft((draft) => ({ ...draft, outcome: event.target.value }))} rows={3} value={caseDraft.outcome} /></label>
              <label className="form-field cms-form-full"><span>Treatment duration <small>Optional</small></span><input maxLength={100} onChange={(event) => setCaseDraft((draft) => ({ ...draft, duration: event.target.value }))} placeholder="e.g. 3 visits over 6 weeks" value={caseDraft.duration} /></label>
              <label className="cms-checkbox-field"><input checked={caseDraft.patientConsent} onChange={(event) => setCaseDraft((draft) => ({ ...draft, patientConsent: event.target.checked, published: event.target.checked ? draft.published : false }))} type="checkbox" /> Patient consent to share has been received</label>
              <label className="cms-checkbox-field"><input checked={caseDraft.published} disabled={!caseDraft.patientConsent} onChange={(event) => setCaseDraft((draft) => ({ ...draft, published: event.target.checked }))} type="checkbox" /> Publish on public website</label>
              <label className="cms-checkbox-field"><input checked={caseDraft.featured} onChange={(event) => setCaseDraft((draft) => ({ ...draft, featured: event.target.checked }))} type="checkbox" /> Mark as featured</label>
            </div>
            <button className="button button-primary cms-save-button" disabled={saving || !caseCategories.length} type="submit"><Plus size={16} /> {saving ? "Saving…" : editingCaseId ? "Save Case" : "Save Care Journey"}</button>
            {editingCaseId && <button className="button button-secondary" onClick={() => { setEditingCaseId(""); setCaseDraft(emptyCase); }} type="button">Cancel edit</button>}
          </form>
          <section className="cms-editor-card cms-published-list">
            <div className="cms-editor-heading"><div><h3>Care journeys</h3><p>{cases.filter((item) => item.published && item.patientConsent).length} published · {cases.length} total</p></div></div>
            {cases.length ? cases.map((item) => (
              <article className="cms-list-item" key={item._id}>
                {item.imageUrl ? <img alt="" src={item.imageUrl} /> : <span className="cms-list-placeholder"><ImagePlus size={18} /></span>}
                <div><strong>{item.title}</strong><small>{item.surgeryType} · {item.published && item.patientConsent ? "Published" : "Private draft"}</small></div>
                <button aria-label={`Edit ${item.title}`} className="cms-add-row" onClick={() => { setEditingCaseId(item._id); setCaseDraft({ ...item }); }} type="button">Edit</button>
                <button aria-label={`Delete ${item.title}`} className="cms-delete-button" disabled={saving} onClick={() => deleteContent("cases", item._id)} type="button"><Trash2 size={16} /></button>
              </article>
            )) : <p className="cms-list-empty">No care journeys have been added.</p>}
          </section>
        </div>
      )}

      {activeTab === "blogs" && (
        <div className="cms-management-grid">
          <form className="cms-editor-card" onSubmit={publishBlog}>
            <div className="cms-editor-heading"><div><h3>Publish news, articles &amp; videos</h3><p>Share clinic updates and patient education in written or video form.</p></div></div>
            <div className="cms-form-grid">
              <label className="form-field cms-form-full"><span>Headline</span><input maxLength={180} onChange={(event) => setBlogDraft((draft) => ({ ...draft, title: event.target.value }))} required value={blogDraft.title} /></label>
              <label className="form-field cms-form-full"><span>Category</span><select onChange={(event) => setBlogDraft((draft) => ({ ...draft, category: event.target.value as BlogPost["category"] }))} value={blogDraft.category}>{blogCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
              <label className="form-field cms-form-full"><span>Content type</span><select onChange={(event) => setBlogDraft((draft) => ({ ...draft, contentType: event.target.value as BlogPost["contentType"] }))} value={blogDraft.contentType}><option>Article / Clinic Update</option><option>YouTube Video / Educational Reel</option><option>Uploaded Video</option></select></label>
              {blogDraft.contentType !== "YouTube Video / Educational Reel" && <ImageField label="Cover image" onChange={(value) => setBlogDraft((draft) => ({ ...draft, coverImageUrl: value }))} value={blogDraft.coverImageUrl} />}
              {blogDraft.contentType === "YouTube Video / Educational Reel" && (
                <div className="cms-form-full cms-video-publisher">
                  <label className="form-field"><span>YouTube URL</span><input autoComplete="url" onChange={(event) => {
                    const value = event.target.value;
                    const id = youtubeVideoIdFromUrl(value);
                    setYoutubeUrl(value);
                    setBlogDraft((draft) => ({
                      ...draft,
                      youtubeVideoId: id,
                      coverImageUrl: id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : "",
                    }));
                  }} placeholder="youtube.com/watch?v=… or youtu.be/…" type="url" value={youtubeUrl} /></label>
                  {blogDraft.youtubeVideoId && <img alt="YouTube video thumbnail preview" loading="lazy" src={blogDraft.coverImageUrl} />}
                  {youtubeUrl && !blogDraft.youtubeVideoId && <p className="cms-inline-error" role="alert">Enter a supported YouTube watch, short-link, or Shorts URL.</p>}
                </div>
              )}
              {categoryDelete && (
                <div className="cms-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCategoryDelete(null); }}>
                  <section aria-labelledby="delete-case-category-title" aria-modal="true" className="cms-confirm-modal" role="dialog">
                    <button aria-label="Close dialog" className="cms-modal-close" onClick={() => setCategoryDelete(null)} type="button">×</button>
                    <h3 id="delete-case-category-title">Remove “{categoryDelete.category.name}”?</h3>
                    <p>{cases.filter((item) => item.surgeryType === categoryDelete.category.name).length} case(s) belong to this category.</p>
                    {caseCategories.some((item) => item._id !== categoryDelete.category._id) ? (
                      <>
                        <label className="form-field"><span>Choose what to do</span><select onChange={(event) => setCategoryDelete((current) => current && ({ ...current, strategy: event.target.value as "move" | "delete" }))} value={categoryDelete.strategy}><option value="move">Move cases to another category</option><option value="delete">Delete category and its cases</option></select></label>
                        {categoryDelete.strategy === "move" && <label className="form-field"><span>Move to</span><select onChange={(event) => setCategoryDelete((current) => current && ({ ...current, targetCategory: event.target.value }))} value={categoryDelete.targetCategory}>{caseCategories.filter((item) => item._id !== categoryDelete.category._id).map((item) => <option key={item._id} value={item.name}>{item.name}</option>)}</select></label>}
                      </>
                    ) : <p>This is the only category. Delete it and its cases?</p>}
                    <div className="cms-modal-actions">
                      <button className="button button-secondary" onClick={() => setCategoryDelete(null)} type="button">Keep category</button>
                      <button className="button button-primary" onClick={() => void deleteCaseCategory()} type="button">Delete category</button>
                    </div>
                  </section>
                </div>
              )}
              {blogDraft.contentType === "Uploaded Video" && (
                <div className="cms-form-full cms-video-upload">
                  <label className="cms-upload-button"><ImagePlus size={16} /> {videoUploading ? "Uploading video…" : blogDraft.videoUrl ? "Replace uploaded video" : "Choose MP4 / WebM video"}<input accept="video/mp4,video/webm" disabled={videoUploading} onChange={(event) => void uploadVideo(event)} type="file" /></label>
                  <small className="cms-upload-hint">MP4 or WebM · up to 15 MB</small>
                  {videoUploadError && <p className="cms-inline-error" role="alert">{videoUploadError}</p>}
                  {blogDraft.videoUrl && <video controls preload="metadata" src={blogDraft.videoUrl} />}
                </div>
              )}
              <label className="form-field cms-form-full"><span>Short preview</span><textarea maxLength={400} onChange={(event) => setBlogDraft((draft) => ({ ...draft, summary: event.target.value }))} rows={2} value={blogDraft.summary} /></label>
              {blogDraft.contentType === "Article / Clinic Update" && <label className="form-field cms-form-full"><span>Full article</span><textarea maxLength={12000} onChange={(event) => setBlogDraft((draft) => ({ ...draft, description: event.target.value }))} required rows={8} value={blogDraft.description} /></label>}
            </div>
            <button className="button button-primary cms-save-button" disabled={saving || videoUploading || (blogDraft.contentType === "YouTube Video / Educational Reel" && !blogDraft.youtubeVideoId) || (blogDraft.contentType === "Uploaded Video" && !blogDraft.videoUrl)} type="submit"><Plus size={16} /> {saving ? "Publishing…" : "Publish Content"}</button>
          </form>
          <ContentList title="Published news, articles & videos" empty="No content has been published." items={posts.map((item) => ({ id: item._id, title: item.title, subtitle: `${item.contentType ?? "Article / Clinic Update"} · ${item.category}`, image: item.coverImageUrl }))} onDelete={(id) => deleteContent("blogs", id)} saving={saving} />
        </div>
      )}
    </div>
  );
}

function ContentList({
  title,
  empty,
  items,
  onDelete,
  saving,
}: {
  title: string;
  empty: string;
  items: Array<{ id: string; title: string; subtitle: string; image: string }>;
  onDelete: (id: string) => void;
  saving: boolean;
}) {
  return (
    <section className="cms-editor-card cms-published-list">
      <div className="cms-editor-heading"><div><h3>{title}</h3><p>{items.length} published</p></div></div>
      {items.length ? items.map((item) => (
        <article className="cms-list-item" key={item.id}>
          {item.image ? <img alt="" src={item.image} /> : <span className="cms-list-placeholder"><ImagePlus size={18} /></span>}
          <div><strong>{item.title}</strong><small>{item.subtitle}</small></div>
          <button aria-label={`Delete ${item.title}`} className="cms-delete-button" disabled={saving} onClick={() => onDelete(item.id)} type="button"><Trash2 size={16} /></button>
        </article>
      )) : <p className="cms-list-empty">{empty}</p>}
    </section>
  );
}

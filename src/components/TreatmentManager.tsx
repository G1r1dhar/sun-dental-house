import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Check, CircleAlert, ImagePlus, Plus, Save, Trash2 } from "lucide-react";
import { CatalogUndoToast } from "./CatalogUndoToast";

type TreatmentCategory = { _id: string; name: string; order: number };
type Treatment = {
  _id: string;
  id?: string;
  name: string;
  category: string;
  description: string;
  whatIsIt: string;
  symptoms: string[];
  beforeCare: string[];
  afterCare: string[];
  icon: string;
  imageUrl: string;
  published: boolean;
};
type Draft = Omit<Treatment, "_id">;

const emptyDraft: Draft = {
  name: "",
  category: "",
  description: "",
  whatIsIt: "",
  symptoms: [],
  beforeCare: [],
  afterCare: [],
  icon: "tooth",
  imageUrl: "",
  published: true,
};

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
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "The treatment catalog could not be updated.");
  return result as T;
}

function toLines(items: string[]) {
  return items.join("\n");
}

function fromLines(value: string) {
  return value.split("\n").map((item) => item.trim()).filter(Boolean).slice(0, 12);
}

export function TreatmentManager({ adminPin }: { adminPin: string }) {
  const [categories, setCategories] = useState<TreatmentCategory[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [undoNotice, setUndoNotice] = useState<{ id: string; label: string } | null>(null);
  const [categoryDelete, setCategoryDelete] = useState<{
    category: TreatmentCategory;
    strategy: "move" | "delete";
    targetCategory: string;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const dismissUndo = useCallback(() => setUndoNotice(null), []);

  const handleEditTreatment = (treatment: Treatment) => {
    setEditingId(treatment.id || treatment._id);
    setDraft({
      name: treatment.name ?? "",
      category: treatment.category ?? categories[0]?.name ?? "",
      description: treatment.description ?? "",
      whatIsIt: treatment.whatIsIt ?? "",
      symptoms: Array.isArray(treatment.symptoms) ? treatment.symptoms : [],
      beforeCare: Array.isArray(treatment.beforeCare) ? treatment.beforeCare : [],
      afterCare: Array.isArray(treatment.afterCare) ? treatment.afterCare : [],
      icon: treatment.icon ?? "tooth",
      imageUrl: treatment.imageUrl ?? "",
      published: treatment.published !== false,
    });
    setError("");
    setNotice("");
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const cancelTreatmentEdit = () => {
    setEditingId("");
    setDraft({ ...emptyDraft, category: categories[0]?.name ?? "" });
    setError("");
  };

  const uploadTreatmentImage = async (file: File) => {
    setError("");
    setNotice("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP treatment image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Treatment images must be 2 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const response = await fetch("/api/doctor/upload-treatment-image", {
        method: "POST",
        headers: {
          "Content-Type": file.type,
          Authorization: `Bearer ${adminPin}`,
        },
        body: file,
      });
      const text = await response.text();
      let result: { url?: string; imageUrl?: string; message?: string } = {};
      if (text) {
        try { result = JSON.parse(text); } catch { throw new Error("The image upload server returned an invalid response."); }
      }
      if (!response.ok) throw new Error(result.message || "The treatment image could not be uploaded.");
      const imageUrl = result.url || result.imageUrl;
      if (!imageUrl) throw new Error("The treatment image upload did not return an image URL.");
      setDraft((current) => ({ ...current, imageUrl }));
      setNotice("Treatment card image uploaded.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The treatment image could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const refresh = async () => {
    const result = await requestJson<{ categories: TreatmentCategory[]; treatments: Treatment[] }>(
      "/api/admin/treatments",
      adminPin,
    );
    setCategories(result.categories);
    setTreatments(result.treatments);
    if (!draft.category && result.categories.length) {
      setDraft((current) => ({ ...current, category: result.categories[0].name }));
    }
  };

  useEffect(() => {
    let active = true;
    void requestJson<{ categories: TreatmentCategory[]; treatments: Treatment[] }>("/api/admin/treatments", adminPin)
      .then((result) => {
        if (!active) return;
        setCategories(result.categories);
        setTreatments(result.treatments);
        if (result.categories.length) {
          setDraft((current) => ({ ...current, category: current.category || result.categories[0].name }));
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "The treatment catalog could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [adminPin]);

  const saveTreatment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const treatmentIdentifier = editingId
        ? encodeURIComponent(editingId)
        : "";
      const result = await requestJson<{ treatment: Treatment }>(
        editingId ? `/api/doctor/treatments/${treatmentIdentifier}` : "/api/doctor/treatments",
        adminPin,
        { method: editingId ? "PUT" : "POST", body: JSON.stringify(draft) },
      );
      setTreatments((current) => editingId
        ? current.map((item) =>
            item._id === editingId || item.id === editingId || item.name === draft.name
              ? result.treatment
              : item,
          )
        : [...current, result.treatment].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)));
      setDraft({ ...emptyDraft, category: categories[0]?.name ?? "" });
      setEditingId("");
      setNotice(editingId ? "Treatment updated." : "Treatment added to the live catalog.");
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to save treatment.");
    } finally {
      setSaving(false);
    }
  };

  const addCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    try {
      const result = await requestJson<{ category: TreatmentCategory }>("/api/admin/treatment-categories", adminPin, {
        method: "POST",
        body: JSON.stringify({ name: categoryName }),
      });
      setCategories((current) => [...current, result.category]);
      setDraft((current) => ({ ...current, category: current.category || result.category.name }));
      setCategoryName("");
      setNotice("Treatment category added.");
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to add category.");
    }
  };

  const renameCategory = async (category: TreatmentCategory) => {
    const name = window.prompt("Rename treatment category", category.name)?.trim();
    if (!name || name === category.name) return;
    setError("");
    try {
      const result = await requestJson<{ category: TreatmentCategory; undoId?: string }>(`/api/admin/treatment-categories/${category._id}`, adminPin, {
        method: "PUT",
        body: JSON.stringify({ name }),
      });
      setCategories((current) => current.map((item) => item._id === category._id ? result.category : item));
      setTreatments((current) => current.map((item) => item.category === category.name ? { ...item, category: name } : item));
      setDraft((current) => current.category === category.name ? { ...current, category: name } : current);
      setNotice("Category renamed; treatments were moved with it.");
      if (result.undoId) setUndoNotice({ id: result.undoId, label: `Category "${category.name}" renamed —` });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to rename category.");
    }
  };

  const deleteCategory = async () => {
    if (!categoryDelete) return;
    const { category, strategy, targetCategory } = categoryDelete;
    setError("");
    try {
      const result = await requestJson<{ undoId: string }>(`/api/admin/treatment-categories/${category._id}`, adminPin, {
        method: "DELETE",
        body: JSON.stringify({ strategy, targetCategory }),
      });
      setCategories((current) => current.filter((item) => item._id !== category._id));
      setTreatments((current) => strategy === "delete"
        ? current.filter((item) => item.category !== category.name)
        : current.map((item) => item.category === category.name ? { ...item, category: targetCategory } : item));
      setDraft((current) => current.category === category.name
        ? { ...current, category: strategy === "move" ? targetCategory : categories.find((item) => item._id !== category._id)?.name ?? "" }
        : current);
      setCategoryDelete(null);
      setNotice("Treatment category removed.");
      setUndoNotice({ id: result.undoId, label: `Category "${category.name}" removed —` });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to delete category.");
    }
  };

  const deleteTreatment = async (treatment: Treatment) => {
    if (!window.confirm(`Delete "${treatment.name}" from the live treatment catalog?`)) return;
    setError("");
    try {
      const result = await requestJson<{ undoId: string }>(`/api/admin/treatments/${treatment._id}`, adminPin, { method: "DELETE" });
      setTreatments((current) => current.filter((item) => item._id !== treatment._id));
      setNotice("Treatment removed from the live website.");
      setUndoNotice({ id: result.undoId, label: `Treatment "${treatment.name}" removed —` });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to remove treatment.");
    }
  };

  const moveTreatment = async (treatment: Treatment, category: string) => {
    if (category === treatment.category) return;
    setError("");
    try {
      const result = await requestJson<{ treatment: Treatment; undoId?: string }>(
        `/api/admin/treatments/${treatment._id}/category`,
        adminPin,
        { method: "PATCH", body: JSON.stringify({ category }) },
      );
      setTreatments((current) => current.map((item) => item._id === treatment._id ? result.treatment : item));
      setDraft((current) => editingId === treatment._id ? { ...current, category } : current);
      setNotice(`"${treatment.name}" moved to ${category}.`);
      if (result.undoId) setUndoNotice({ id: result.undoId, label: `Treatment moved to "${category}" —` });
      window.dispatchEvent(new Event("sdh-catalog-update"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to move treatment.");
    }
  };

  if (loading) return <div className="portal-empty"><span className="small-loader" /> Loading treatments…</div>;

  return (
    <div className="cms-dashboard-content treatment-manager">
      {error && <p className="portal-error" role="alert"><CircleAlert size={16} /> {error}</p>}
      {notice && <p className="portal-notice" role="status"><Check size={16} /> {notice}</p>}
      <CatalogUndoToast adminPin={adminPin} notice={undoNotice} onDismiss={dismissUndo} onUndo={refresh} />
      <section className="cms-editor-card">
        <div className="cms-editor-heading"><div><h3>Treatment categories</h3><p>These categories drive the public service filters and treatment cards.</p></div></div>
        <form className="cms-badge-add" onSubmit={addCategory}>
          <input aria-label="New treatment category" maxLength={80} onChange={(event) => setCategoryName(event.target.value)} placeholder="New category name" required value={categoryName} />
          <button className="cms-add-row" type="submit"><Plus size={15} /> Add category</button>
        </form>
        {categories.map((category) => (
          <div className="cms-category-row" key={category._id}>
            <strong>{category.name}</strong>
            <button onClick={() => void renameCategory(category)} type="button">Rename</button>
            <button aria-label={`Delete ${category.name}`} className="cms-delete-button" onClick={() => setCategoryDelete({
              category,
              strategy: categories.some((item) => item._id !== category._id) ? "move" : "delete",
              targetCategory: categories.find((item) => item._id !== category._id)?.name ?? "",
            })} type="button"><Trash2 size={15} /></button>
          </div>
        ))}
      </section>

      <div className="cms-management-grid">
        <form className="cms-editor-card treatment-edit-form" ref={formRef} onSubmit={saveTreatment}>
          <div className="cms-editor-heading"><div><h3>{editingId ? `Editing: ${draft.name || "Treatment"}` : "Add treatment"}</h3><p>{editingId ? "Update this treatment and save it to the live catalog." : "Public edits appear in the searchable treatment directory."}</p></div></div>
          <div className="cms-form-grid">
            <label className="form-field cms-form-full"><span>Treatment name</span><input maxLength={120} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} required value={draft.name} /></label>
            <label className="form-field cms-form-full"><span>Category</span><select onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} required value={draft.category}>{categories.map((category) => <option key={category._id} value={category.name}>{category.name}</option>)}</select></label>
            <label className="form-field cms-form-full"><span>Short description</span><textarea maxLength={500} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} required rows={2} value={draft.description} /></label>
            <label className="form-field cms-form-full"><span>Detailed patient guide</span><textarea maxLength={1600} onChange={(event) => setDraft((current) => ({ ...current, whatIsIt: event.target.value }))} rows={4} value={draft.whatIsIt} /></label>
            <label className="form-field cms-form-full"><span>Symptoms / when care may help <small>one item per line</small></span><textarea maxLength={3600} onChange={(event) => setDraft((current) => ({ ...current, symptoms: fromLines(event.target.value) }))} rows={3} value={toLines(draft.symptoms)} /></label>
            <label className="form-field"><span>Before care <small>one item per line</small></span><textarea maxLength={3600} onChange={(event) => setDraft((current) => ({ ...current, beforeCare: fromLines(event.target.value) }))} rows={3} value={toLines(draft.beforeCare)} /></label>
            <label className="form-field"><span>After care <small>one item per line</small></span><textarea maxLength={3600} onChange={(event) => setDraft((current) => ({ ...current, afterCare: fromLines(event.target.value) }))} rows={3} value={toLines(draft.afterCare)} /></label>
            <label className="form-field"><span>Icon</span><select onChange={(event) => setDraft((current) => ({ ...current, icon: event.target.value }))} value={draft.icon}><option value="tooth">Tooth</option><option value="stethoscope">Stethoscope</option><option value="heart">Heart</option><option value="sparkles">Sparkles</option><option value="wand">Smile design</option><option value="syringe">Restorative care</option><option value="baby">Pediatric care</option></select></label>
            <label className="cms-checkbox-field"><input checked={draft.published} onChange={(event) => setDraft((current) => ({ ...current, published: event.target.checked }))} type="checkbox" /> Visible in public catalog</label>
            <div className="cms-image-field cms-form-full">
              <label className="form-field">
                <span>Card Background Image <small>Optional</small></span>
                <input
                  autoComplete="url"
                  onChange={(event) => setDraft((current) => ({ ...current, imageUrl: event.target.value }))}
                  placeholder="https://…"
                  type="url"
                  value={draft.imageUrl.startsWith("data:image/") ? "" : draft.imageUrl}
                />
              </label>
              <label className="cms-upload-button">
                <ImagePlus size={16} /> {uploading ? "Uploading image…" : "Upload image"}
                <input
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void uploadTreatmentImage(file);
                  }}
                  type="file"
                />
              </label>
              <small className="cms-upload-hint">JPEG, PNG or WebP · up to 2 MB</small>
              {draft.imageUrl ? (
                <div className="treatment-card-preview">
                  <img alt="Treatment card background preview" src={draft.imageUrl} />
                  <div>
                    <span>{draft.category || "Treatment category"}</span>
                    <strong>{draft.name || "Treatment name"}</strong>
                    <p>{draft.description || "The card description appears here."}</p>
                  </div>
                  <button
                    aria-label="Remove treatment card image"
                    onClick={() => setDraft((current) => ({ ...current, imageUrl: "" }))}
                    type="button"
                  >
                    Remove image
                  </button>
                </div>
              ) : (
                <div className="treatment-card-preview treatment-card-preview-empty">
                  <span>Clean white card background</span>
                </div>
              )}
            </div>
          </div>
          <button className="button button-primary cms-save-button" disabled={saving || uploading || !categories.length} type="submit"><Save size={16} /> {saving ? "Saving…" : editingId ? "Save Changes" : "Add treatment"}</button>
          {editingId && <button className="button button-secondary" onClick={cancelTreatmentEdit} type="button">Cancel Edit</button>}
        </form>

        <section className="cms-editor-card cms-published-list">
          <div className="cms-editor-heading"><div><h3>Treatments</h3><p>{treatments.filter((item) => item.published).length} live · {treatments.length} total</p></div><button className="cms-add-row" onClick={() => void refresh().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : "Unable to refresh."))} type="button">Refresh</button></div>
          {treatments.map((treatment) => (
            <article className="cms-list-item treatment-list-item" key={treatment._id}>
              <button
                aria-label={`Edit background image for ${treatment.name}`}
                className="treatment-thumbnail-button"
                onClick={() => handleEditTreatment(treatment)}
                title="Edit treatment background image"
                type="button"
              >
                {treatment.imageUrl
                  ? <img alt="" className="treatment-thumbnail" src={treatment.imageUrl} />
                  : <span className="cms-list-placeholder"><ImagePlus size={18} /></span>}
              </button>
              <div><strong>{treatment.name}</strong><small>{treatment.published ? "Live" : "Hidden"}</small></div>
              <select aria-label={`Move ${treatment.name} to category`} onChange={(event) => void moveTreatment(treatment, event.target.value)} value={treatment.category}>
                {categories.map((category) => <option key={category._id} value={category.name}>{category.name}</option>)}
              </select>
              <button aria-label={`Edit ${treatment.name}`} className="cms-add-row" onClick={() => handleEditTreatment(treatment)} type="button">Edit</button>
              <button aria-label={`Delete ${treatment.name}`} className="cms-delete-button" onClick={() => void deleteTreatment(treatment)} type="button"><Trash2 size={16} /></button>
            </article>
          ))}
          {!treatments.length && <p className="cms-list-empty">No treatments in the catalog.</p>}
        </section>
      </div>
      {categoryDelete && (
        <div className="cms-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCategoryDelete(null); }}>
          <section aria-labelledby="delete-treatment-category-title" aria-modal="true" className="cms-confirm-modal" role="dialog">
            <button aria-label="Close dialog" className="cms-modal-close" onClick={() => setCategoryDelete(null)} type="button">×</button>
            <h3 id="delete-treatment-category-title">Remove “{categoryDelete.category.name}”?</h3>
            <p>{treatments.filter((item) => item.category === categoryDelete.category.name).length} treatment(s) belong to this category.</p>
            {categories.some((item) => item._id !== categoryDelete.category._id) ? (
              <>
                <label className="form-field"><span>Choose what to do</span><select onChange={(event) => setCategoryDelete((current) => current && ({ ...current, strategy: event.target.value as "move" | "delete" }))} value={categoryDelete.strategy}><option value="move">Move treatments to another category</option><option value="delete">Delete category and its treatments</option></select></label>
                {categoryDelete.strategy === "move" && <label className="form-field"><span>Move to</span><select onChange={(event) => setCategoryDelete((current) => current && ({ ...current, targetCategory: event.target.value }))} value={categoryDelete.targetCategory}>{categories.filter((item) => item._id !== categoryDelete.category._id).map((item) => <option key={item._id} value={item.name}>{item.name}</option>)}</select></label>}
              </>
            ) : <p>This is the only category. Delete it and its treatments?</p>}
            <div className="cms-modal-actions">
              <button className="button button-secondary" onClick={() => setCategoryDelete(null)} type="button">Keep category</button>
              <button className="button button-primary" onClick={() => void deleteCategory()} type="button">Delete category</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

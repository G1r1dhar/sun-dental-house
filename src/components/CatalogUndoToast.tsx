import { useEffect, useState } from "react";
import { RotateCcw, X } from "lucide-react";

type UndoNotice = { id: string; label: string };

export function CatalogUndoToast({
  adminPin,
  notice,
  onUndo,
  onDismiss,
}: {
  adminPin: string;
  notice: UndoNotice | null;
  onUndo: () => Promise<void>;
  onDismiss: () => void;
}) {
  const [seconds, setSeconds] = useState(15);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!notice) return;
    setSeconds(15);
    setError("");
    const expires = Date.now() + 15_000;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) onDismiss();
    }, 250);
    return () => window.clearInterval(timer);
  }, [notice, onDismiss]);

  if (!notice) return null;

  const undo = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/catalog-undo/${notice.id}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminPin}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Undo is no longer available.");
      await onUndo();
      window.dispatchEvent(new Event("sdh-catalog-update"));
      onDismiss();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to undo this change.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div aria-live="polite" className="catalog-undo-toast" role="status">
      <span>{error || notice.label}</span>
      {error
        ? <button aria-label="Dismiss undo message" disabled={busy} onClick={onDismiss} type="button"><X size={17} /></button>
        : <button disabled={busy || seconds === 0} onClick={() => void undo()} type="button"><RotateCcw size={15} /> {busy ? "Restoring…" : `Undo (${seconds}s)`}</button>}
      {!error && <button aria-label="Dismiss undo message" disabled={busy} onClick={onDismiss} type="button"><X size={17} /></button>}
    </div>
  );
}

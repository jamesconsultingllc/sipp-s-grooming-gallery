import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canonicalCategory, categoryPattern, galleryKey, isReservedCategory, normalizeCategory, reservedMessage } from "@/lib/gallery-photos";
import { galleryRequest } from "@/lib/gallery-uploads";
export default function RenameCategory({ used, categories, onError, onRenamed }: { used: string[]; categories: string[]; onError: (error: unknown) => void; onRenamed?: (from: string, to: string) => void }) {
  const [from, setFrom] = useState(""), [to, setTo] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const client = useQueryClient();
  // The controls are disabled while renaming, which drops keyboard focus to the page; afterwards it goes to the Rename
  // button if it can be used again (after a failure), otherwise to the category list.
  const picker = useRef<HTMLSelectElement>(null), button = useRef<HTMLButtonElement>(null), ran = useRef(false);
  useEffect(() => {
    if (busy) { ran.current = true; return; }
    if (!ran.current) return;
    ran.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    (button.current && !button.current.disabled ? button.current : picker.current)?.focus();
  }, [busy]);
  const rename = async () => {
    // Match against the other categories only, so a case fix such as "kids" → "Kids" isn't mapped back to itself.
    const name = canonicalCategory(to, categories.filter(c => c.toLowerCase() !== from.toLowerCase()));
    if (!categoryPattern.test(name)) { setError("Use a valid category name with 1–30 characters."); return; }
    if (isReservedCategory(name)) { setError(reservedMessage); return; }
    setBusy(true); setError(""); setMessage("");
    try { const data = await galleryRequest("gallery-rename-category", { from, to: name }); setMessage(`Renamed ${from} to ${data.category} on ${data.changed} photos.`); onRenamed?.(from, data.category); setFrom(""); setTo(""); }
    catch (e) { setError(e instanceof Error ? e.message : "The category could not be renamed."); onError(e); }
    // Refresh even after an error: the rename may have been saved with only its response lost.
    finally { setBusy(false); void client.invalidateQueries({ queryKey: galleryKey }); }
  };
  return <section className="py-8 border-b border-border" aria-labelledby="rename-heading"><h2 id="rename-heading" className="text-2xl text-primary mb-4">Manage categories</h2>
    <p className="text-sm text-muted-foreground mb-4">Choosing an existing category’s name merges the two.</p>
    <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end"><label className="text-sm">Category<select ref={picker} value={from} disabled={busy || !used.length} onChange={e => setFrom(e.target.value)} aria-label="Category to rename" className="mt-2 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Choose category</option>{used.map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="text-sm">New name<Input value={to} disabled={busy} onChange={e => { setTo(e.target.value); setError(""); }} aria-label="New category name" className="mt-2" onKeyDown={e => { if (e.key === "Enter" && from && to.trim() && !busy) void rename(); }} /></label>
      <Button ref={button} disabled={busy || !used.includes(from) || !normalizeCategory(to)} onClick={rename}>{busy ? "Renaming…" : "Rename"}</Button>
    </div>{error && <p role="alert" className="text-sm text-destructive mt-3">{error}</p>}{message && <p role="status" className="text-sm text-primary mt-3">{message}</p>}
  </section>;
}

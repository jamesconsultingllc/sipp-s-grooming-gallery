import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Tags, Trash2, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { galleryKey, type GalleryData, type GalleryPhoto } from "@/lib/gallery-photos";
import { galleryRequest } from "@/lib/gallery-uploads";
import CategoryPicker from "./CategoryPicker";

/** The API accepts up to 100 photos per bulk request. */
const BATCH = 100;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** What each photo's categories would become; mirrors changeCategories in api/src/gallery.mjs. */
function previewCategories(photo: Pick<GalleryPhoto, "categories">, add: string[], remove: string[]) {
  const result = photo.categories.filter(c => !remove.some(r => same(r, c)));
  for (const c of add) if (!result.some(r => same(r, c))) result.push(c);
  return result;
}

type Props = {
  photos: GalleryPhoto[]; shown: GalleryPhoto[]; selected: Set<string>; categories: string[];
  onSelect: (ids: Set<string>) => void; onAdd: (name: string) => void; onError: (error: unknown) => void; onDone: (message: string) => void;
  /** Called when the selection bar closes with keyboard focus inside it, or its dialog closes after the bar is gone. */
  onFocusLost?: () => void;
};
export default function BulkActions({ photos, shown, selected, categories, onSelect, onAdd, onError, onDone, onFocusLost }: Props) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false), [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [add, setAdd] = useState<string[]>([]), [remove, setRemove] = useState<string[]>([]);
  const chosen = photos.filter(p => selected.has(p.id));
  // Close the dialogs if every selected photo disappears while they're open.
  useEffect(() => { if (!chosen.length && !busy) { setEditing(false); setConfirm(false); } }, [chosen.length, busy]);
  // The selection bar (and the button that opened a dialog) disappears once nothing is selected, e.g. after Clear or a
  // removal, which drops keyboard focus to the page; hand it to the list instead.
  // Only after a bar was actually shown, so loading the page never moves focus.
  const barShown = useRef(false);
  useEffect(() => {
    if (chosen.length) { barShown.current = true; return; }
    if (busy || !barShown.current) return;
    barShown.current = false;
    if (!document.activeElement || document.activeElement === document.body) onFocusLost?.();
  }, [chosen.length, busy, onFocusLost]);
  // Buttons are disabled while a change runs, which drops focus to the page. Afterwards it goes back to the button that
  // opened the dialog (or Apply, if the categories dialog is still open after a failure); a closed bar is handled above.
  const opener = useRef<HTMLElement | null>(null), apply = useRef<HTMLButtonElement>(null), ran = useRef(false);
  useEffect(() => {
    if (busy) { ran.current = true; return; }
    if (!ran.current) return;
    ran.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    const target = editing ? apply.current : opener.current;
    if (target?.isConnected) target.focus();
  }, [busy, editing]);
  // A closing dialog returns focus to the button that opened it, set explicitly because some browsers (Safari) don't
  // focus a clicked button; if the selection bar is gone, focus goes to the list.
  // Removing every photo unmounts this component (the list hides it when empty) while focus may be inside it; layout
  // cleanup runs before it leaves the page, so focus can still be handed to the list.
  // While a change runs its (disabled) button has already dropped focus to the page, so that case counts too.
  const toolbar = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), focusLost = useRef(onFocusLost), working = useRef(busy);
  focusLost.current = onFocusLost; working.current = busy;
  useLayoutEffect(() => () => {
    const dropped = !document.activeElement || document.activeElement === document.body;
    if ((working.current && dropped) || [toolbar.current, bar.current].some(element => element?.contains(document.activeElement))) focusLost.current?.();
  }, []);
  const closeFocus = (event: Event) => {
    event.preventDefault();
    if (chosen.length && opener.current?.isConnected) opener.current.focus(); else onFocusLost?.();
  };
  const allShown = shown.length > 0 && shown.every(p => selected.has(p.id));
  const used = categories.filter(c => chosen.some(p => p.categories.some(n => same(n, c))));
  const empty = chosen.filter(p => !previewCategories(p, add, remove).length);
  const tooMany = chosen.filter(p => previewCategories(p, add, remove).length > 5);

  /** Sends the selection in batches; returns the responses of the batches that succeeded, and whether all did. */
  const run = async (path: string, body: (ids: string[]) => object): Promise<{ results: { changed?: number; ids?: string[] }[]; ok: boolean }> => {
    setBusy(true); setError("");
    const ids = chosen.map(p => p.id), results: { changed?: number; ids?: string[] }[] = [];
    try {
      for (let i = 0; i < ids.length; i += BATCH) results.push(await galleryRequest(path, body(ids.slice(i, i + BATCH))));
      return { results, ok: true };
    } catch (e) { setError(e instanceof Error ? e.message : "The change could not be completed."); onError(e); return { results, ok: false }; }
    // Stay busy until the list has refreshed, so the buttons can't resend the change for photos it already handled.
    finally { await client.invalidateQueries({ queryKey: galleryKey }).catch(() => {}); setBusy(false); }
  };
  const applyCategories = async () => {
    const { results, ok } = await run("gallery-bulk-categories", ids => ({ ids, add, remove }));
    if (!ok) return;
    setEditing(false);
    // Report what the server changed: a category renamed or removed meanwhile (e.g. in another tab) can leave less to do.
    const changed = results.reduce((sum, result) => sum + (typeof result.changed === "number" ? result.changed : 0), 0);
    done(changed ? `Updated categories on ${plural(changed, "photo")}.` : "No photos needed changes; their categories may have changed meanwhile. The list has been refreshed.");
  };
  const removeSelected = async () => {
    const count = chosen.length;
    const { results, ok } = await run("gallery-bulk-delete", ids => ({ ids }));
    // Take what was removed off every gallery view now, even if a later batch or the refresh failed, so nothing still
    // offers those photos; only the ones that weren't removed stay selected for another try.
    const removed = new Set(results.flatMap(result => Array.isArray(result.ids) ? result.ids : []));
    if (removed.size) client.setQueryData<GalleryData>(galleryKey, previous => previous && { ...previous, photos: previous.photos.filter(p => !removed.has(p.id)) });
    if (!ok) {
      if (removed.size) { onSelect(new Set([...selected].filter(id => !removed.has(id)))); onDone(`Removed ${plural(removed.size, "photo")}; the others weren't removed.`); }
      return;
    }
    onSelect(new Set()); done(`Removed ${plural(count, "photo")} from the gallery.`);
  };
  // The page notice sits above the photos, which may be scrolled out of view, so confirm with a toast too.
  const done = (message: string) => { onDone(message); toast.success(message); };
  const toggleAll = (checked: boolean) => {
    const next = new Set(selected);
    shown.forEach(p => (checked ? next.add(p.id) : next.delete(p.id)));
    onSelect(next);
  };

  return <>
    <div ref={toolbar} className="flex flex-wrap items-center gap-3 mb-5">
      <label className="flex items-center gap-2 text-sm cursor-pointer min-h-10">
        <Checkbox checked={allShown} disabled={!shown.length || busy} onCheckedChange={value => toggleAll(value === true)} aria-label={`Select all ${plural(shown.length, "shown photo")}`} />
        Select all shown
      </label>
      {!chosen.length && <p className="text-sm text-muted-foreground">Or tick photos to change several at once.</p>}
    </div>
    {chosen.length > 0 && <div ref={bar} role="region" aria-label="Selected photos" className="fixed inset-x-0 bottom-0 z-40 border-t border-primary bg-background/95 backdrop-blur shadow-[0_-8px_24px_rgba(0,0,0,0.5)] pb-[env(safe-area-inset-bottom)]">
      <div className="container mx-auto max-w-5xl flex flex-wrap items-center gap-2 px-4 py-3">
        <p className="text-sm font-medium mr-auto" aria-live="polite">{chosen.length} selected</p>
        <Button size="sm" variant="outline" disabled={busy} onClick={e => { opener.current = e.currentTarget; setAdd([]); setRemove([]); setError(""); setEditing(true); }}><Tags aria-hidden="true" />Change categories</Button>
        <Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={e => { opener.current = e.currentTarget; setError(""); setConfirm(true); }}><Trash2 aria-hidden="true" />Remove {chosen.length}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onSelect(new Set())} aria-label="Clear selection"><X aria-hidden="true" />Clear</Button>
        {error && !editing && <p role="alert" className="basis-full text-sm text-destructive">{error}</p>}
      </div>
    </div>}

    <Dialog open={editing} onOpenChange={open => { if (!busy) setEditing(open); }}>
      <DialogContent onCloseAutoFocus={closeFocus} className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>Change categories for {plural(chosen.length, "photo")}</DialogTitle>
        <DialogDescription>Other categories on each photo stay as they are.</DialogDescription>
        <div className="space-y-6">
          <CategoryPicker description="selected photos" categories={categories} selected={add} onChange={names => { setAdd(names); setRemove(previous => previous.filter(r => !names.some(n => same(n, r)))); }} onAdd={onAdd} disabled={busy} legend="Add to every selected photo" />
          {used.length > 0 && <fieldset disabled={busy} aria-label="Remove from selected photos" className="space-y-3">
            <legend className="text-sm font-medium mb-2">Remove from every selected photo</legend>
            <div className="flex flex-wrap gap-2">{used.map(c => {
              const pressed = remove.some(r => same(r, c));
              return <Button key={c} type="button" size="sm" variant={pressed ? "destructive" : "outline"} aria-pressed={pressed} aria-label={`Remove ${c} from selected photos`} disabled={add.some(a => same(a, c))}
                onClick={() => setRemove(pressed ? remove.filter(r => !same(r, c)) : [...remove, c])} className="max-w-full whitespace-normal h-auto min-h-10 break-words">{pressed && <Check aria-hidden="true" />} {c}</Button>;
            })}</div>
          </fieldset>}
          {empty.length > 0 && <p role="alert" className="text-sm text-destructive">{plural(empty.length, "photo")} would have no categories left. Add a category or deselect {empty.length === 1 ? `“${empty[0].alt}”` : "them"}.</p>}
          {tooMany.length > 0 && <p role="alert" className="text-sm text-destructive">{plural(tooMany.length, "photo")} would have more than 5 categories.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
          <Button ref={apply} disabled={busy || (!add.length && !remove.length) || empty.length > 0 || tooMany.length > 0} onClick={() => { void applyCategories(); }}>{busy ? "Saving…" : `Apply to ${plural(chosen.length, "photo")}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog open={confirm} onOpenChange={setConfirm}>
      <AlertDialogContent onCloseAutoFocus={closeFocus}>
        <AlertDialogTitle>Remove {plural(chosen.length, "photo")}?</AlertDialogTitle>
        <AlertDialogDescription>They'll be removed from the gallery. This can't be undone.</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep them</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { void removeSelected(); }}>Yes, remove {plural(chosen.length, "photo")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

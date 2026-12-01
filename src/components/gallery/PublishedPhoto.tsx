import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pencil, RotateCcw, RotateCw, Trash2, Crop } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cropEnabled, detailsSchema, galleryKey, photoSchema, photoUrl, type GalleryData, type GalleryPhoto } from "@/lib/gallery-photos";
import { galleryRequest } from "@/lib/gallery-uploads";
import PhotoDetails from "./PhotoDetails";
import CropEditor from "./CropEditor";
export default function PublishedPhoto({ photo, categories, onAdd, onError, onRemoved, onEditing, onFocusLost, checked = false, onSelect }: { photo: GalleryPhoto; categories: string[]; onAdd: (name: string) => void; onError: (error: unknown) => void; onRemoved: () => void; onEditing?: (id: string, editing: boolean) => void; onFocusLost?: () => void; checked?: boolean; onSelect?: (checked: boolean) => void }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false), [confirm, setConfirm] = useState(false), [cropping, setCropping] = useState(false);
  const [alt, setAlt] = useState(photo.alt), [selected, setSelected] = useState(photo.categories);
  // What the editor started from, so the API can refuse to overwrite details changed elsewhere meanwhile.
  const [original, setOriginal] = useState({ alt: photo.alt, categories: photo.categories });
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [error, setError] = useState("");
  // If this card leaves the list while it has keyboard focus (e.g. a saved edit no longer matches the filter, or the
  // photo was removed elsewhere), hand focus to the list. Layout cleanup runs before the card leaves the page.
  const card = useRef<HTMLElement>(null), focusLost = useRef(onFocusLost);
  focusLost.current = onFocusLost;
  useLayoutEffect(() => () => { if (card.current?.contains(document.activeElement)) focusLost.current?.(); }, []);
  // Tells the list which photos have an open editor, so it keeps them shown and their unsaved edits aren't lost.
  useEffect(() => { if (!onEditing) return; onEditing(photo.id, editing); return () => onEditing(photo.id, false); }, [photo.id, editing, onEditing]);
  // Keyboard focus: the editor's description gets it on opening and the Edit button on closing. A button that starts a
  // change is disabled while it runs, which drops focus to the page, so it gets focus back unless something else took it.
  const editButton = useRef<HTMLButtonElement>(null), removeButton = useRef<HTMLButtonElement>(null), returnFocus = useRef<HTMLElement | null>(null), wasEditing = useRef(editing);
  useEffect(() => { if (wasEditing.current && !editing) editButton.current?.focus(); wasEditing.current = editing; }, [editing]);
  useEffect(() => {
    if (busy) return;
    const target = returnFocus.current; returnFocus.current = null;
    if (target?.isConnected && (!document.activeElement || document.activeElement === document.body)) target.focus();
  }, [busy]);
  const change = async (path: string, body: unknown, success: string) => {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await galleryRequest(path, body);
      if (result.photo) {
        const updated = photoSchema.parse(result.photo);
        client.setQueryData<GalleryData>(galleryKey, previous => previous && { ...previous, photos: previous.photos.map(item => item.id === updated.id ? updated : item) });
      }
      if (path === "gallery-delete") {
        // Take it off every gallery view straight away, so it can't be changed or removed again before the refresh.
        client.setQueryData<GalleryData>(galleryKey, previous => previous && { ...previous, photos: previous.photos.filter(item => item.id !== photo.id) });
        onRemoved();
      }
      setMessage(success); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "This photo could not be updated."); onError(e); return false; }
    // Refresh even after an error: the change may have been saved with only its response lost.
    finally { setBusy(false); void client.invalidateQueries({ queryKey: galleryKey }); }
  };
  const tool = (label: string, icon: React.ReactNode, action: () => void, destructive = false, ref?: React.Ref<HTMLButtonElement>) => <Tooltip><TooltipTrigger asChild><Button ref={ref} variant="ghost" size="icon" aria-label={label} disabled={busy} onClick={e => { returnFocus.current = e.currentTarget; action(); }} className={destructive ? "text-destructive" : "text-primary"}>{icon}</Button></TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>;
  return <article ref={card} className={`border bg-card rounded-md overflow-hidden min-w-0 ${checked ? "border-primary ring-2 ring-primary" : "border-border"}`}>
    <div className="relative">
      <img src={photoUrl(photo)} alt={photo.alt} width={photo.width} height={photo.height} className="w-full aspect-[4/3] object-cover" loading="lazy" />
      {onSelect && <label className="absolute top-2 left-2 flex h-10 w-10 items-center justify-center rounded-md bg-background/80 backdrop-blur cursor-pointer">
        <Checkbox checked={checked} onCheckedChange={value => onSelect(value === true)} aria-label={`Select ${photo.alt}`} className="h-5 w-5" />
      </label>}
    </div>
    <div className="p-4 space-y-4">
      {editing ? <><PhotoDetails label={photo.alt} alt={alt} selected={selected} categories={categories} onAlt={setAlt} onCategories={setSelected} onAdd={onAdd} disabled={busy} autoFocus />
        <div className="flex gap-2"><Button disabled={busy || !detailsSchema.safeParse({ alt, categories: selected }).success} aria-label={`Save changes to ${photo.alt}`} onClick={async e => { returnFocus.current = e.currentTarget; if (await change("gallery-edit", { id: photo.id, alt: alt.trim(), categories: selected, previous: original }, "Saved")) setEditing(false); }}>Save</Button><Button variant="outline" disabled={busy} aria-label={`Cancel changes to ${photo.alt}`} onClick={() => setEditing(false)}>Cancel</Button></div></>
        : <><h3 className="font-body font-semibold break-words">{photo.alt}</h3><div className="flex flex-wrap gap-2">{photo.categories.map(c => <span key={c} className="text-xs text-primary border border-primary/25 px-2 py-1 rounded-sm break-words max-w-full">{c}</span>)}</div>
        <div className="flex items-center border-t border-border pt-2 gap-1">
          {tool(`Edit ${photo.alt}`, <Pencil />, () => { setAlt(photo.alt); setSelected(photo.categories); setOriginal({ alt: photo.alt, categories: photo.categories }); setEditing(true); setMessage(""); setError(""); }, false, editButton)}
          {tool(`Rotate ${photo.alt} left`, <RotateCcw />, () => { void change("gallery-rotate", { id: photo.id, degrees: -90, file: photo.file }, "Rotated"); })}
          {tool(`Rotate ${photo.alt} right`, <RotateCw />, () => { void change("gallery-rotate", { id: photo.id, degrees: 90, file: photo.file }, "Rotated"); })}
          {cropEnabled && tool(`Crop ${photo.alt}`, <Crop />, () => setCropping(true))}
          <span className="flex-1" />{tool(`Remove ${photo.alt}`, <Trash2 />, () => setConfirm(true), true, removeButton)}
        </div></>}
      {busy && <p role="status" className="text-sm text-muted-foreground">Updating…</p>}
      {message && <p role="status" className="text-sm text-primary">{message}</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
    <AlertDialog open={confirm} onOpenChange={setConfirm}><AlertDialogContent onCloseAutoFocus={e => { e.preventDefault(); removeButton.current?.focus(); }}><AlertDialogTitle>Remove this photo?</AlertDialogTitle><AlertDialogDescription>“{photo.alt}” will be removed from the gallery.</AlertDialogDescription><AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { void change("gallery-delete", { id: photo.id }, "Removed from the gallery"); }}>Yes, remove it</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    {cropping && <CropEditor photo={photo} busy={busy} onClose={() => setCropping(false)} onSave={async crop => { if (!await change("gallery-crop", { id: photo.id, crop }, crop ? "Crop saved" : "Crop reset")) throw new Error("The crop could not be saved. Check your session and try again."); }} />}
  </article>;
}

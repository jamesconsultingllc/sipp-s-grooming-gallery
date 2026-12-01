import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ImagePlus, X, Upload, RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { detailsSchema, galleryKey, SessionExpiredError } from "@/lib/gallery-photos";
import { GalleryRequestError, makeThumbnail, runUploadQueue, uploadPhoto, validateFile } from "@/lib/gallery-uploads";
import PhotoDetails from "./PhotoDetails";
type BatchPhoto = { id: string; file: File; preview: string; alt: string; categories: string[]; status: "waiting" | "uploading" | "published" | "failed"; error?: string };
export default function UploadBatch({ categories, onAdd, onError }: { categories: string[]; onAdd: (name: string) => void; onError: (error: unknown) => void }) {
  const [photos, setPhotos] = useState<BatchPhoto[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState("");
  const input = useRef<HTMLInputElement>(null), previews = useRef(new Set<string>());
  const choose = useRef<HTMLButtonElement>(null), uploadButton = useRef<HTMLButtonElement>(null), retryButton = useRef<HTMLButtonElement>(null);
  const client = useQueryClient();
  const unmounted = useRef(false);
  // One queue for every selection, so thumbnails are made one at a time even when photos are added repeatedly.
  const thumbnails = useRef(Promise.resolve());
  useEffect(() => () => { unmounted.current = true; previews.current.forEach(url => URL.revokeObjectURL(url)); }, []);
  const addFiles = (files: File[]) => {
    const accepted: BatchPhoto[] = []; const errors: string[] = [];
    files.forEach(file => { try { validateFile(file); accepted.push({ id: crypto.randomUUID(), file, preview: "", alt: "", categories: [], status: "waiting" }); } catch (e) { errors.push(`${file.name}: ${e instanceof Error ? e.message : "Invalid photo."}`); } });
    setPhotos(previous => [...previous, ...accepted]); setError(errors.join(" ")); setDone("");
    thumbnails.current = thumbnails.current.then(async () => {
      // One at a time, so only one original is decoded at once; fall back to the original if a browser can't resize.
      for (const photo of accepted) {
        const preview = URL.createObjectURL(await makeThumbnail(photo.file).catch(() => photo.file));
        if (unmounted.current) { URL.revokeObjectURL(preview); return; }
        // Tracked so it's released on unmount even if the photo was removed from the batch meanwhile.
        previews.current.add(preview);
        setPhotos(previous => previous.map(p => p.id === photo.id ? { ...p, preview } : p));
      }
    }).catch(() => {}); // a failed preview must not stop later ones
  };
  const update = (id: string, changes: Partial<BatchPhoto>) => setPhotos(previous => previous.map(p => p.id === id ? { ...p, ...changes } : p));
  const waiting = photos.filter(p => p.status === "waiting"), failed = photos.filter(p => p.status === "failed");
  const missing = (p: BatchPhoto) => { const result = detailsSchema.safeParse({ alt: p.alt, categories: p.categories }); return result.success ? [] : [...new Set(result.error.issues.map(issue => issue.message))]; };
  const valid = (items: BatchPhoto[]) => items.length > 0 && items.every(p => !missing(p).length);
  const incomplete = (items: BatchPhoto[]) => items.filter(p => missing(p).length).length;
  const publish = async (retry: boolean) => {
    setBusy(true); setError(""); setDone(""); let expired = false; const uploaded = new Set<string>();
    try { await runUploadQueue(retry ? failed : waiting, async photo => {
      if (expired) return;
      update(photo.id, { status: "uploading", error: undefined });
      try { await uploadPhoto(photo.file, photo.alt, photo.categories, photo.id); uploaded.add(photo.id); update(photo.id, { status: "published" }); }
      catch (e) {
        // 410: the photo was removed from the gallery while uploading, and its upload ID can never be listed again,
        // so a retry gets a new ID (and publishes it again) instead of failing the same way every time.
        const gone = e instanceof GalleryRequestError && e.status === 410;
        update(photo.id, { status: "failed", error: gone ? "This photo was removed from the gallery while it was uploading. Retry to publish it again." : e instanceof Error ? e.message : "The photo could not be uploaded.", ...(gone ? { id: crypto.randomUUID() } : {}) });
        if (e instanceof SessionExpiredError) expired = true; onError(e);
      }
    }); } finally {
      setBusy(false);
      // Refresh even after failures: an upload may have been saved with only its response lost.
      void client.invalidateQueries({ queryKey: galleryKey });
      if (uploaded.size) {
        // Finished photos leave the batch; anything that failed stays so it can be retried.
        setPhotos(previous => previous.filter(p => { if (!uploaded.has(p.id)) return true; URL.revokeObjectURL(p.preview); previews.current.delete(p.preview); return false; }));
        setDone(`Uploaded ${uploaded.size} ${uploaded.size === 1 ? "photo" : "photos"}. ${uploaded.size === 1 ? "It's" : "They're"} now in Published photos below.`);
      }
    }
  };
  // The buttons are disabled while uploading, which drops keyboard focus to the page; afterwards it goes to the next step.
  // Only after an upload run, so loading the page never moves focus.
  const ran = useRef(false);
  useEffect(() => {
    if (busy) { ran.current = true; return; }
    if (!ran.current) return;
    ran.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    const next = [retryButton.current, uploadButton.current, choose.current].find(button => button?.isConnected && !button.disabled);
    next?.focus();
  }, [busy]);
  return <section aria-labelledby="upload-heading" className="py-8 border-b border-border">
    <div className="flex items-center justify-between gap-4 mb-5"><h2 id="upload-heading" className="text-2xl text-primary">Upload photos</h2><span className="text-sm text-muted-foreground">JPEG · PNG · WebP</span></div>
    <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose photos to upload" disabled={busy} onChange={e => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
    <div className="border border-dashed border-primary/40 bg-primary/5 py-8 px-4 text-center rounded-md" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) addFiles(Array.from(e.dataTransfer.files)); }}>
      <ImagePlus className="mx-auto h-8 w-8 text-primary mb-3" aria-hidden="true" /><Button ref={choose} variant="outline" onClick={() => input.current?.click()} disabled={busy}><ImagePlus aria-hidden="true" />Choose photos</Button>
    </div>
    {error && <p role="alert" className="text-sm text-destructive mt-3">{error}</p>}
    <div role="status" aria-live="polite">{done && <p className="mt-4 flex items-center gap-2 border-l-2 border-primary bg-primary/10 px-4 py-3 text-sm text-foreground"><CheckCircle2 className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />{done}</p>}</div>
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 mt-5">{photos.map(photo => <article key={photo.id} className="bg-card border border-border rounded-md overflow-hidden min-w-0">
      <div className="relative">{photo.preview ? <img src={photo.preview} alt={photo.alt || photo.file.name} className="w-full aspect-[4/3] object-cover" /> : <div role="img" aria-label={`Preparing preview of ${photo.file.name}`} className="w-full aspect-[4/3] bg-muted animate-pulse motion-reduce:animate-none" />}<Button size="icon" variant="secondary" className="absolute top-2 right-2" aria-label={`Remove ${photo.file.name} from batch`} disabled={busy} onClick={() => { URL.revokeObjectURL(photo.preview); previews.current.delete(photo.preview); setPhotos(previous => previous.filter(p => p.id !== photo.id)); }}><X /></Button></div>
      <div className="p-4 space-y-4"><p className="text-xs text-muted-foreground break-all">{photo.file.name}</p><PhotoDetails label={photo.file.name} alt={photo.alt} selected={photo.categories} categories={categories} onAlt={alt => update(photo.id, { alt })} onCategories={values => update(photo.id, { categories: values })} onAdd={onAdd} disabled={busy || photo.status === "published"} />
        {photo.status === "waiting" && missing(photo).length > 0 ? <ul className="text-sm text-muted-foreground list-disc pl-5" aria-label={`Still needed for ${photo.file.name}`}>{missing(photo).map(message => <li key={message}>{message}</li>)}</ul>
          : <p role="status" className="text-sm text-primary">{photo.status === "waiting" ? "Ready to upload" : photo.status === "uploading" ? "Uploading…" : photo.status === "published" ? "Published" : "Failed"}</p>}
        {photo.error && <p role="alert" className="text-sm text-destructive">{photo.error}</p>}
      </div>
    </article>)}</div>
    {photos.length > 0 && <div className="mt-5 flex flex-wrap items-center gap-3">{waiting.length > 0 && <Button ref={uploadButton} onClick={() => publish(false)} disabled={busy || !valid(waiting)}><Upload aria-hidden="true" />Upload {waiting.length} {waiting.length === 1 ? "photo" : "photos"}</Button>}
      {failed.length > 0 && <Button ref={retryButton} variant="outline" onClick={() => publish(true)} disabled={busy || !valid(failed)}><RefreshCw aria-hidden="true" />Retry failed uploads</Button>}
      {!busy && waiting.length > 0 && incomplete(waiting) > 0 && <p className="text-sm text-muted-foreground">Add a description and at least one category to every photo to upload {incomplete(waiting) === 1 ? "(1 photo still needs details)" : `(${incomplete(waiting)} photos still need details)`}.</p>}
    </div>}
  </section>;
}

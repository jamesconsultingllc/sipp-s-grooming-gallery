import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { builtInPhotos } from "@/lib/gallery-builtins";
import { allCategories, getCategories, isReservedCategory, matchesCategory, photoUrl, useGalleryData, type PublicPhoto } from "@/lib/gallery-photos";
export default function PublicGallery({ compact = false }: { compact?: boolean }) {
  const { data, isError } = useGalleryData();
  const [filter, setFilter] = useState(allCategories), [selectedId, setSelectedId] = useState<string | null>(null);
  // Closing a photo returns focus to its tile, set explicitly because some browsers (Safari) don't focus a clicked button;
  // if the tile is gone (the photo was removed), focus goes to the grid instead.
  const opener = useRef<HTMLElement | null>(null), grid = useRef<HTMLDivElement>(null);
  const uploaded = data?.photos ?? [];
  // On a failed refresh React Query keeps the last list, which may already hold imported built-ins.
  // Show the built-ins until a loaded list says they were imported, so the gallery is never blank while loading.
  const fallback = isError || !data?.importedBuiltIns ? builtInPhotos.filter(b => !uploaded.some(p => p.id === b.id)) : [];
  const photos = [...uploaded, ...fallback];
  // Looked up by ID on every render, so an open photo shows its latest version and closes if it's removed.
  const selected = photos.find(p => p.id === selectedId) ?? null;
  const categories = getCategories(photos);
  // The category's current spelling, or All once it's gone, so the pressed button always matches.
  const activeFilter = categories.find(c => c.toLowerCase() === filter.toLowerCase()) ?? allCategories;
  const filtered = photos.filter(photo => matchesCategory(photo, activeFilter));
  const visible = compact ? filtered.slice(0, 6) : filtered;
  return <><div className={`flex flex-wrap gap-2 mb-8 ${compact ? "justify-center" : ""}`} aria-label="Gallery categories">{[allCategories, ...categories.filter(c => !isReservedCategory(c))].map(category => <Button key={category} variant={activeFilter === category ? "default" : "outline"} aria-pressed={activeFilter === category} onClick={() => setFilter(category)} className="font-body text-xs uppercase h-auto min-h-10 whitespace-normal max-w-full break-words">{category}</Button>)}</div>
    <div ref={grid} tabIndex={-1} role="group" aria-label="Gallery photos" className={`focus:outline-none grid gap-4 ${compact ? "grid-cols-2 md:grid-cols-3" : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"}`}>{visible.map(photo => <Button key={photo.id} variant="ghost" onClick={e => { opener.current = e.currentTarget; setSelectedId(photo.id); }} aria-label={`View ${photo.alt}`} className="relative block w-full h-auto aspect-[3/4] overflow-hidden group p-0 rounded-none border border-border bg-card">
      <img src={photoUrl(photo)} alt={photo.alt} width={photo.width} height={photo.height} className="w-full h-full object-cover transition-transform duration-700 motion-reduce:transition-none group-hover:scale-105" loading="lazy" />
      <div className="absolute inset-x-0 bottom-0 bg-background/80 p-3 text-left opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"><span className="block font-body text-xs text-primary whitespace-normal break-words">{photo.categories.join(" · ")}</span><span className="block mt-1 font-display text-sm text-foreground whitespace-normal break-words">{photo.alt}</span></div>
    </Button>)}</div>
    {!visible.length && <p className="text-center py-12 text-muted-foreground">No photos in this category yet.</p>}
    <Dialog open={selected !== null} onOpenChange={open => { if (!open) setSelectedId(null); }}><DialogContent onCloseAutoFocus={e => { e.preventDefault(); (opener.current?.isConnected ? opener.current : grid.current)?.focus(); }} className="max-w-5xl max-h-[95dvh] overflow-y-auto border-border bg-background p-4 sm:p-8">{selected && <><DialogTitle className="font-display pr-8 break-words">{selected.alt}</DialogTitle><img src={photoUrl(selected, 1600)} alt={selected.alt} className="max-h-[75dvh] max-w-full mx-auto object-contain" /><p className="text-primary text-sm">{selected.categories.join(" · ")}</p></>}</DialogContent></Dialog>
  </>;
}

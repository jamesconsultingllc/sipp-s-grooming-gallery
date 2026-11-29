import { useState } from "react";
import { Button } from "@/components/ui/button";
import { removeGalleryImage, uploadedGalleryImages } from "@/lib/gallery-uploads";

type Photo = { id: string; src: string; alt: string; category: string };
type RemovalState = { status: "confirming" | "removing" | "removed" | "failed"; error?: string };

/** Lists photos uploaded through the admin page and lets an administrator remove them. */
const PublishedPhotos = ({
  photos = uploadedGalleryImages,
  remove = removeGalleryImage,
}: {
  photos?: Photo[];
  remove?: (id: string) => Promise<unknown>;
}) => {
  const [states, setStates] = useState<Record<string, RemovalState>>({});
  const setState = (id: string, state: RemovalState | undefined) =>
    setStates((current) => {
      const next = { ...current };
      if (state) next[id] = state;
      else delete next[id];
      return next;
    });

  async function confirmRemoval(id: string) {
    setState(id, { status: "removing" });
    try {
      await remove(id);
      setState(id, { status: "removed" });
    } catch (error) {
      setState(id, { status: "failed", error: error instanceof Error ? error.message : "Removing the photo failed." });
    }
  }

  return (
    <section aria-labelledby="published-photos" className="space-y-4">
      <h2 id="published-photos" className="font-display text-2xl font-bold">Published photos</h2>
      {photos.length === 0 ? (
        <p className="text-muted-foreground">No uploaded photos yet. Newly published photos appear here after the site redeploys.</p>
      ) : (
        <ul className="space-y-3">
          {photos.map((photo) => {
            const state = states[photo.id];
            return (
              <li key={photo.id} className="flex gap-4 rounded-md border border-border p-3">
                <img src={photo.src} alt="" className="h-20 w-16 flex-none rounded object-cover" />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="font-semibold">{photo.alt}</p>
                  <p className="text-sm text-muted-foreground">{photo.category}</p>
                  {state?.status === "removed" ? (
                    <p role="status">Removed. It disappears from the gallery once the site redeploys.</p>
                  ) : state?.status === "confirming" ? (
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="destructive" onClick={() => confirmRemoval(photo.id)}>
                        Yes, remove {photo.alt}
                      </Button>
                      <Button type="button" variant="outline" onClick={() => setState(photo.id, undefined)}>
                        Keep it
                      </Button>
                    </div>
                  ) : (
                    <Button type="button" variant="outline" disabled={state?.status === "removing"}
                      onClick={() => setState(photo.id, { status: "confirming" })}>
                      {state?.status === "removing" ? "Removing..." : `Remove ${photo.alt}`}
                    </Button>
                  )}
                  {state?.status === "failed" && <p role="alert" className="text-destructive">{state.error}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default PublishedPhotos;

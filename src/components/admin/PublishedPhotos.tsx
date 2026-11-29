import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import CategoryPicker from "@/components/admin/CategoryPicker";
import { galleryPhotosQueryKey, useGalleryPhotos, type GalleryPhoto } from "@/lib/gallery-photos";
import {
  editGalleryImage, galleryCategoriesFor, isValidGalleryCategory, maxCategoryLength, maxDescriptionLength,
  removeGalleryImage, renameGalleryCategory, rotateGalleryImage,
} from "@/lib/gallery-uploads";

export type PhotoActions = {
  edit: (id: string, alt: string, categories: string[]) => Promise<unknown>;
  rotate: (id: string, degrees: 90 | -90) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  renameCategory: (from: string, to: string) => Promise<{ changed?: number; category?: string }>;
};

const defaultActions: PhotoActions = {
  edit: editGalleryImage,
  rotate: rotateGalleryImage,
  remove: removeGalleryImage,
  renameCategory: renameGalleryCategory,
};

type PhotoState =
  | { mode: "idle"; message?: string; error?: string }
  | { mode: "editing"; alt: string; categories: string[]; error?: string }
  | { mode: "confirming" }
  | { mode: "busy"; label: string };

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Please try again.");

/** Uploaded photos with edit, rotate and remove, plus renaming a category across all photos. */
const PublishedPhotos = ({ photos: provided, actions = defaultActions }: { photos?: GalleryPhoto[]; actions?: PhotoActions }) => {
  const query = useGalleryPhotos();
  const queryClient = useQueryClient();
  const photos = provided ?? query.data ?? [];
  const [states, setStates] = useState<Record<string, PhotoState>>({});
  const stateOf = (id: string): PhotoState => states[id] ?? { mode: "idle" };
  const setState = (id: string, state: PhotoState) => setStates((current) => ({ ...current, [id]: state }));
  const refresh = () => queryClient.invalidateQueries({ queryKey: galleryPhotosQueryKey });
  const categoryOptions = galleryCategoriesFor(photos);

  async function run(id: string, label: string, action: () => Promise<unknown>, message: string) {
    setState(id, { mode: "busy", label });
    try {
      await action();
      setState(id, { mode: "idle", message });
      await refresh();
    } catch (error) {
      setState(id, { mode: "idle", error: errorText(error) });
    }
  }

  async function save(photo: GalleryPhoto, state: Extract<PhotoState, { mode: "editing" }>) {
    setState(photo.id, { mode: "busy", label: "Saving..." });
    try {
      await actions.edit(photo.id, state.alt, state.categories);
      setState(photo.id, { mode: "idle", message: "Saved. The gallery shows the changes now." });
      await refresh();
    } catch (error) {
      setState(photo.id, { ...state, error: errorText(error) });
    }
  }

  return (
    <section aria-labelledby="published-photos" className="space-y-6">
      <h2 id="published-photos" className="font-display text-2xl font-bold">Published photos</h2>
      {query.isError && !provided && (
        <p role="alert" className="text-destructive">The published photos couldn't be loaded. Refresh the page to try again.</p>
      )}
      {query.isLoading && !provided ? (
        <p role="status">Loading published photos...</p>
      ) : photos.length === 0 ? (
        <p className="text-muted-foreground">No uploaded photos yet.</p>
      ) : (
        <ul className="space-y-3">
          {photos.map((photo) => {
            const state = stateOf(photo.id);
            const busy = state.mode === "busy";
            return (
              <li key={photo.id} className="flex gap-4 rounded-md border border-border p-3">
                <img src={photo.src} alt="" loading="lazy" className="h-24 w-20 flex-none rounded object-cover" />
                <div className="min-w-0 flex-1 space-y-2">
                  {state.mode === "editing" ? (
                    <div className="space-y-3">
                      <Label htmlFor={`edit-${photo.id}`}>Description</Label>
                      <Input id={`edit-${photo.id}`} aria-label={`Description for ${photo.alt}`} value={state.alt} maxLength={maxDescriptionLength}
                        onChange={(event) => setState(photo.id, { ...state, alt: event.target.value })} />
                      <CategoryPicker label="Categories" accessibleLabel={`Categories for ${photo.alt}`} value={state.categories} options={categoryOptions}
                        onChange={(categories) => setState(photo.id, { ...state, categories })} />
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" disabled={!state.alt.trim() || state.categories.length === 0}
                          aria-label={`Save changes to ${photo.alt}`} onClick={() => save(photo, state)}>Save</Button>
                        <Button type="button" variant="outline" onClick={() => setState(photo.id, { mode: "idle" })}>Cancel</Button>
                      </div>
                      {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
                    </div>
                  ) : (
                    <>
                      <p className="font-semibold">{photo.alt}</p>
                      <p className="text-sm text-muted-foreground">{photo.categories.join(" · ")}</p>
                      {state.mode === "confirming" ? (
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" variant="destructive" aria-label={`Yes, remove ${photo.alt}`}
                            onClick={() => run(photo.id, "Removing...", () => actions.remove(photo.id), "Removed from the gallery.")}>
                            Yes, remove it
                          </Button>
                          <Button type="button" variant="outline" onClick={() => setState(photo.id, { mode: "idle" })}>Keep it</Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" variant="outline" disabled={busy} aria-label={`Edit ${photo.alt}`}
                            onClick={() => setState(photo.id, { mode: "editing", alt: photo.alt, categories: [...photo.categories] })}>
                            Edit
                          </Button>
                          <Button type="button" variant="outline" size="icon" disabled={busy} aria-label={`Rotate ${photo.alt} left`}
                            onClick={() => run(photo.id, "Rotating...", () => actions.rotate(photo.id, -90), "Rotated.")}>
                            <RotateCcw />
                          </Button>
                          <Button type="button" variant="outline" size="icon" disabled={busy} aria-label={`Rotate ${photo.alt} right`}
                            onClick={() => run(photo.id, "Rotating...", () => actions.rotate(photo.id, 90), "Rotated.")}>
                            <RotateCw />
                          </Button>
                          <Button type="button" variant="outline" disabled={busy} aria-label={`Remove ${photo.alt}`}
                            onClick={() => setState(photo.id, { mode: "confirming" })}>
                            Remove
                          </Button>
                        </div>
                      )}
                      {state.mode === "busy" && <p role="status">{state.label}</p>}
                      {state.mode === "idle" && state.message && <p role="status">{state.message}</p>}
                      {state.mode === "idle" && state.error && <p role="alert" className="text-destructive">{state.error}</p>}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {photos.length > 0 && (
        <RenameCategory
          categories={galleryCategoriesFor(photos).filter((category) =>
            photos.some((photo) => photo.categories.some((used) => used.toLowerCase() === category.toLowerCase())))}
          rename={actions.renameCategory}
          onRenamed={refresh}
        />
      )}
    </section>
  );
};

/** Renames a category on every uploaded photo; choosing an existing name merges the two. */
const RenameCategory = ({
  categories,
  rename,
  onRenamed,
}: {
  categories: string[];
  rename: PhotoActions["renameCategory"];
  onRenamed: () => Promise<unknown>;
}) => {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const source = from || categories[0] || "";
  const valid = isValidGalleryCategory(to.trim().replace(/\s+/g, " "));

  async function submit() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await rename(source, to);
      const changed = result.changed ?? 0;
      setMessage(`Renamed "${source}" to "${result.category ?? to}" on ${changed} photo${changed === 1 ? "" : "s"}.`);
      setFrom("");
      setTo("");
      await onRenamed();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border border-border p-4">
      <h3 className="font-semibold">Rename or merge a category</h3>
      <p className="text-sm text-muted-foreground">
        Renames the category on every uploaded photo. Choosing an existing category's name merges the two.
      </p>
      <fieldset disabled={busy} className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="rename-from">Category to rename</Label>
          <select id="rename-from" value={source} onChange={(event) => setFrom(event.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
            {categories.map((category) => <option key={category}>{category}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="rename-to">New name</Label>
          <Input id="rename-to" value={to} maxLength={maxCategoryLength} onChange={(event) => setTo(event.target.value)} />
        </div>
        <Button type="button" disabled={!source || !valid} onClick={submit}>{busy ? "Renaming..." : "Rename category"}</Button>
      </fieldset>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
};

export default PublishedPhotos;

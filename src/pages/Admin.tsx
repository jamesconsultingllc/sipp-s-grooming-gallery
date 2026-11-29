import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import CategoryPicker from "@/components/admin/CategoryPicker";
import PublishedPhotos from "@/components/admin/PublishedPhotos";
import { galleryEnvironment, galleryPhotosQueryKey, useGalleryPhotos } from "@/lib/gallery-photos";
import {
  galleryCategoriesFor, maxDescriptionLength, mergeGalleryCategories, uploadGalleryBatch, type GalleryUploadItem,
} from "@/lib/gallery-uploads";

const sessionSchema = z.object({
  clientPrincipal: z.object({ userRoles: z.array(z.string()) }).nullable(),
});

const Admin = () => {
  const [access, setAccess] = useState<"loading" | "allowed" | "denied">("loading");
  const [items, setItems] = useState<GalleryUploadItem[]>([]);
  const queryClient = useQueryClient();
  const photos = useGalleryPhotos();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function checkAccess() {
      try {
        const response = await fetch("/.auth/me", { signal: controller.signal });
        if (!response.ok) throw new Error("Unable to check your administrator session.");
        const session = sessionSchema.parse(await response.json());
        setAccess(session.clientPrincipal?.userRoles.includes("gallery_admin") ? "allowed" : "denied");
      } catch (error) {
        if (controller.signal.aborted) return;
        setError("Unable to check your administrator session. Sign in on the deployed site.");
        setAccess("denied");
      }
    }
    void checkAccess();
    return () => controller.abort();
  }, []);

  // Existing categories, plus categories added to other photos in this batch.
  const categoryOptions = mergeGalleryCategories(
    galleryCategoriesFor(photos.data ?? []),
    items.flatMap((item) => item.categories),
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!items.length || busy) return;
    setBusy(true);
    setError("");
    try {
      await uploadGalleryBatch(items, (id, status, error) => {
        setItems((current) => current.map((item) => item.id === id ? { ...item, status, error } : item));
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: galleryPhotosQueryKey });
    }
  }

  function updateItem(id: string, changes: Partial<GalleryUploadItem>) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item));
  }

  const remaining = items.filter((item) => item.status !== "uploaded");
  const uploadedCount = items.length - remaining.length;
  const incomplete = remaining.some((item) => !item.alt.trim() || item.categories.length === 0);

  return (
    <main className="min-h-screen bg-background px-6 py-16">
      <div className="mx-auto max-w-xl space-y-8">
        <Link to="/" className="text-primary">Back to home</Link>
        <h1 className="font-display text-4xl font-bold">Gallery Admin</h1>
        {galleryEnvironment !== "production" && (
          <p role="note" className="rounded-md border border-primary/40 p-4 text-sm">
            Preview site: changes made here only affect the preview gallery, not the live site.
          </p>
        )}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {access === "loading" && <p role="status">Checking administrator access...</p>}
        {access === "denied" && (
          <div className="space-y-4">
            <p>Sign in with an account assigned the gallery_admin role to upload photos.</p>
            <a className="text-primary underline" href="/.auth/login/aad?post_login_redirect_uri=/admin">Sign in</a>
          </div>
        )}
        {access === "allowed" && (
          <>
            <p className="text-muted-foreground">Select multiple JPEG, PNG, or WebP photos. Large photos are resized automatically. Add a description and one or more categories for each photo, then upload them together. Published photos appear on the site right away.</p>
            <form onSubmit={submit} className="space-y-6">
              <fieldset disabled={busy} className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="photo">Photo</Label>
                  <Input id="photo" type="file" accept="image/jpeg,image/png,image/webp" multiple
                    onChange={(event) => {
                      const selected = Array.from(event.target.files ?? []).map((file): GalleryUploadItem => ({
                        id: crypto.randomUUID(), file, alt: "", categories: [], status: "pending",
                      }));
                      setItems((current) => [...current, ...selected]);
                      event.target.value = "";
                    }} />
                </div>
                {items.map((item) => (
                  <div key={item.id} className="space-y-3 rounded-md border border-border p-4">
                    <p className="break-all font-semibold">{item.file.name}</p>
                    <Label htmlFor={`description-${item.id}`}>Description for {item.file.name}</Label>
                    <Input id={`description-${item.id}`} value={item.alt}
                      onChange={(event) => updateItem(item.id, { alt: event.target.value })}
                      disabled={item.status === "uploaded"} required maxLength={maxDescriptionLength} placeholder="Precision skin fade" />
                    <CategoryPicker label={`Categories for ${item.file.name}`} value={item.categories} options={categoryOptions}
                      disabled={item.status === "uploaded"} onChange={(categories) => updateItem(item.id, { categories })} />
                    {item.status === "uploading" && <p>Uploading...</p>}
                    {item.status === "uploaded" && <p>Published. It's in the gallery now.</p>}
                    {item.error && <p role="alert" className="text-destructive">{item.error}</p>}
                    <Button type="button" variant="outline"
                      onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}>
                      Remove {item.file.name}
                    </Button>
                  </div>
                ))}
                <Button type="submit" disabled={!remaining.length || incomplete || busy}>
                  {busy ? "Uploading..." : `Upload ${remaining.length} photo${remaining.length === 1 ? "" : "s"}`}
                </Button>
              </fieldset>
            </form>
            {!!items.length && (
              <p role="status">
                {uploadedCount} of {items.length} photos published.
                {!busy && items.some((item) => item.status === "failed") && " Fix the errors and upload again to retry only unsuccessful photos."}
              </p>
            )}
            <PublishedPhotos />
            <a href="/.auth/logout?post_logout_redirect_uri=/" className="inline-block text-primary underline">Sign out</a>
          </>
        )}
      </div>
    </main>
  );
};

export default Admin;

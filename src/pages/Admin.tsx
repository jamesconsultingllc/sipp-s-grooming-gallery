import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import PublishedPhotos from "@/components/admin/PublishedPhotos";
import {
  galleryCategories, isValidGalleryCategory, maxCategoryLength, mergeGalleryCategories,
  normalizeGalleryCategory, uploadGalleryBatch, type GalleryUploadItem,
} from "@/lib/gallery-uploads";

const newCategoryOption = "__new__";

type AdminUploadItem = GalleryUploadItem & { creatingCategory: boolean };

const sessionSchema = z.object({
  clientPrincipal: z.object({ userRoles: z.array(z.string()) }).nullable(),
});

const Admin = () => {
  const [access, setAccess] = useState<"loading" | "allowed" | "denied">("loading");
  const [items, setItems] = useState<AdminUploadItem[]>([]);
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

  // Categories typed in this session are offered to the other photos before they are published.
  const newCategories = items
    .map((item) => normalizeGalleryCategory(item.category, galleryCategories))
    .filter(isValidGalleryCategory);
  const categoryOptions = mergeGalleryCategories(galleryCategories, newCategories);
  const categoryFor = (item: AdminUploadItem) => normalizeGalleryCategory(item.category, categoryOptions);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!items.length || busy) return;
    setBusy(true);
    setError("");
    try {
      await uploadGalleryBatch(items.map((item) => ({ ...item, category: categoryFor(item) })), (id, status, error) => {
        setItems((current) => current.map((item) => item.id === id ? { ...item, status, error } : item));
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  function updateItem(id: string, changes: Partial<AdminUploadItem>) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item));
  }

  function selectCategory(id: string, value: string) {
    updateItem(id, value === newCategoryOption
      ? { creatingCategory: true, category: "" }
      : { creatingCategory: false, category: value });
  }

  const remaining = items.filter((item) => item.status !== "uploaded");
  const uploadedCount = items.length - remaining.length;
  const incomplete = remaining.some((item) => !item.alt.trim() || !isValidGalleryCategory(categoryFor(item)));

  return (
    <main className="min-h-screen bg-background px-6 py-16">
      <div className="mx-auto max-w-xl space-y-8">
        <Link to="/" className="text-primary">Back to home</Link>
        <h1 className="font-display text-4xl font-bold">Gallery Admin</h1>
        {import.meta.env.VITE_DEPLOY_ENVIRONMENT !== "production" && (
          <p role="note" className="rounded-md border border-primary/40 p-4 text-sm">
            Preview site: photos uploaded here are published to a test branch, not the live gallery.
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
            <p className="text-muted-foreground">Select multiple JPEG, PNG, or WebP photos. Large photos are resized automatically. Add a description and choose or create a category for each photo, then upload them together.</p>
            <form onSubmit={submit} className="space-y-6">
              <fieldset disabled={busy} className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="photo">Photo</Label>
                  <Input id="photo" type="file" accept="image/jpeg,image/png,image/webp" multiple
                    onChange={(event) => {
                      const selected = Array.from(event.target.files ?? []).map((file): AdminUploadItem => ({
                        id: crypto.randomUUID(), file, alt: "", category: galleryCategories[0],
                        creatingCategory: false, status: "pending",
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
                      disabled={item.status === "uploaded"} required maxLength={160} placeholder="Precision skin fade" />
                    <Label htmlFor={`category-${item.id}`}>Category for {item.file.name}</Label>
                    <select id={`category-${item.id}`} value={item.creatingCategory ? newCategoryOption : item.category}
                      disabled={item.status === "uploaded"} onChange={(event) => selectCategory(item.id, event.target.value)}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                      {categoryOptions.map((category) => <option key={category}>{category}</option>)}
                      <option value={newCategoryOption}>New category...</option>
                    </select>
                    {item.creatingCategory && (
                      <>
                        <Label htmlFor={`new-category-${item.id}`}>New category name for {item.file.name}</Label>
                        <Input id={`new-category-${item.id}`} value={item.category}
                          onChange={(event) => updateItem(item.id, { category: event.target.value })}
                          disabled={item.status === "uploaded"} required maxLength={maxCategoryLength} placeholder="Kids Cuts" />
                        {item.category.trim() && !isValidGalleryCategory(categoryFor(item)) && (
                          <p role="alert" className="text-destructive">
                            Use up to {maxCategoryLength} letters, numbers, spaces, &amp;, &apos; or -.
                          </p>
                        )}
                      </>
                    )}
                    {item.status === "uploading" && <p>Uploading...</p>}
                    {item.status === "uploaded" && <p>Published. It appears in the gallery once the site redeploys, usually within a few minutes.</p>}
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
                {uploadedCount} of {items.length} photos published. They appear in the gallery once the site redeploys.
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

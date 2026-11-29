import { expect, it, vi } from "vitest";
import { fetchGalleryPhotos, galleryEnvironment, galleryImagesBaseUrl } from "./gallery-photos";

const entry = (id: string, extra = {}) => ({ id, file: `photos/${id}.jpg`, alt: id, categories: ["Fades"], width: 4, height: 3, uploadedAt: "t", ...extra });

it("reads the environment's gallery list without caching and builds photo URLs", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ version: 1, photos: [entry("a"), entry("b", { categories: ["Kids", "Fades"] })] }));
  const photos = await fetchGalleryPhotos(fetcher);
  expect(galleryEnvironment).toBe("preview"); // tests don't set VITE_DEPLOY_ENVIRONMENT
  expect(fetcher).toHaveBeenCalledWith(`${galleryImagesBaseUrl}/preview/gallery.json`, { cache: "no-store" });
  expect(photos.map((photo) => [photo.id, photo.src, photo.categories])).toEqual([
    ["a", `${galleryImagesBaseUrl}/preview/photos/a.jpg`, ["Fades"]],
    ["b", `${galleryImagesBaseUrl}/preview/photos/b.jpg`, ["Kids", "Fades"]],
  ]);
});

it("treats a missing list as empty, skips malformed entries, and reports outages", async () => {
  expect(await fetchGalleryPhotos(vi.fn().mockResolvedValue(new Response("", { status: 404 })))).toEqual([]);
  const mixed = { version: 1, photos: [entry("ok"), { id: "x" }, entry("bad", { file: "../../evil.js" }), entry("none", { categories: [] })] };
  expect((await fetchGalleryPhotos(vi.fn().mockResolvedValue(Response.json(mixed)))).map((photo) => photo.id)).toEqual(["ok"]);
  await expect(fetchGalleryPhotos(vi.fn().mockResolvedValue(new Response("", { status: 500 })))).rejects.toThrow("500");
});

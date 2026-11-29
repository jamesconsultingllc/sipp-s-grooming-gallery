import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

/** Public address of the R2 bucket that holds uploaded photos. */
export const galleryImagesBaseUrl = (import.meta.env.VITE_GALLERY_IMAGES_URL || "https://images.sippthesurgeon.com").replace(/\/+$/, "");
/** Only production builds read the live photos; previews read the preview folder. */
export const galleryEnvironment = import.meta.env.VITE_DEPLOY_ENVIRONMENT === "production" ? "production" : "preview";

export const galleryPhotoSchema = z.object({
  id: z.string(),
  file: z.string().regex(/^photos\/[A-Za-z0-9-]+\.(jpg|png|webp)$/),
  alt: z.string(),
  categories: z.array(z.string()).min(1),
  width: z.number(),
  height: z.number(),
  uploadedAt: z.string(),
  updatedAt: z.string().optional(),
});
export type GalleryPhoto = z.infer<typeof galleryPhotoSchema> & { src: string };

/** Reads the live gallery list. Entries that don't match the expected shape are skipped. */
export async function fetchGalleryPhotos(fetcher: typeof fetch = fetch): Promise<GalleryPhoto[]> {
  const root = `${galleryImagesBaseUrl}/${galleryEnvironment}`;
  const response = await fetcher(`${root}/gallery.json`, { cache: "no-store" });
  if (response.status === 404) return []; // nothing uploaded yet
  if (!response.ok) throw new Error(`Loading the gallery failed (${response.status}).`);
  const body = await response.json();
  const photos: unknown[] = Array.isArray(body?.photos) ? body.photos : [];
  return photos.flatMap((entry) => {
    const parsed = galleryPhotoSchema.safeParse(entry);
    return parsed.success ? [{ ...parsed.data, src: `${root}/${parsed.data.file}` }] : [];
  });
}

export const galleryPhotosQueryKey = ["gallery-photos", galleryEnvironment] as const;

/** Uploaded photos, refreshed whenever the page regains focus. Built-in photos still show if this fails. */
export function useGalleryPhotos() {
  return useQuery({ queryKey: galleryPhotosQueryKey, queryFn: () => fetchGalleryPhotos(), staleTime: 30_000, retry: 1 });
}

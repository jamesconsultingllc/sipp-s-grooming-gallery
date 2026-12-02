import { z } from "zod";
import { useQuery } from "@tanstack/react-query";

export const environment = import.meta.env.VITE_DEPLOY_ENVIRONMENT === "production" ? "production" : "preview";
export const imagesUrl = (import.meta.env.VITE_GALLERY_IMAGES_URL || "https://images.sippthesurgeon.com").replace(/\/+$/, "");
export const cropEnabled = import.meta.env.VITE_GALLERY_CROP_ENABLED === "true";
export const transformsEnabled = import.meta.env.VITE_IMAGE_TRANSFORMS === "true";
export const galleryKey = ["gallery-photos", environment] as const;
export const builtInCategories = ["Fades", "Beards", "Shop", "Sipp", "Design"];
export const categoryPattern = /^[A-Za-z0-9](?:[A-Za-z0-9 &'-]{0,28}[A-Za-z0-9])?$/;
/** "All" is the galleries' show-everything filter, so it can't also be a category (the API rejects it too). */
export const allCategories = "All";
export const reservedMessage = `"${allCategories}" is reserved for showing every photo. Choose another name.`;
export const isReservedCategory = (name: string) => name.toLowerCase() === allCategories.toLowerCase();
export const normalizeCategory = (name: string) => name.trim().replace(/ +/g, " ");
export function canonicalCategory(name: string, existing: string[]) {
  const normalized = normalizeCategory(name);
  return existing.find(c => c.toLowerCase() === normalized.toLowerCase()) ?? normalized;
}
export const cropSchema = z.object({ x: z.number().int().nonnegative(), y: z.number().int().nonnegative(), width: z.number().int().positive(), height: z.number().int().positive() });
export const detailsSchema = z.object({
  alt: z.string().trim().min(1, "Add a description.").max(160, "Descriptions must be 160 characters or fewer."),
  categories: z.array(z.string().regex(categoryPattern).refine(c => !isReservedCategory(c), reservedMessage)).min(1, "Choose at least one category.").max(5, "Choose up to 5 categories.")
    .refine(c => new Set(c.map(n => n.toLowerCase())).size === c.length, "Categories must be unique.")
    .refine(c => c.every(n => n === normalizeCategory(n)), "Normalize category names."),
});
export const photoSchema = detailsSchema.extend({
  id: z.string().uuid().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
  file: z.string().regex(/^photos\/[A-Za-z0-9-]+\.(jpg|png|webp)$/),
  width: z.number().int().positive(), height: z.number().int().positive(),
  uploadedAt: z.string().datetime({ offset: true }), updatedAt: z.string().datetime({ offset: true }).optional(), crop: cropSchema.optional(),
}).refine(p => !p.crop || (p.crop.x + p.crop.width <= p.width && p.crop.y + p.crop.height <= p.height), "Crop is outside image bounds.");
export type GalleryPhoto = z.infer<typeof photoSchema>;
export type PublicPhoto = GalleryPhoto & { src?: string };
export type GalleryList = { version: 1; photos: GalleryPhoto[] };
export const expiredMessage = "Your administrator session has expired. Sign in again.";
export class SessionExpiredError extends Error { constructor() { super(expiredMessage); } }
export function checkSession(response: Response) {
  if (response.status === 401 || response.status === 403 || response.redirected || response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) throw new SessionExpiredError();
}
export type GalleryData = { photos: GalleryPhoto[]; importedBuiltIns: boolean };
export async function readGallery(): Promise<GalleryData> {
  // Served by the public images host, not Azure sign-in, so failures here are loading errors, never expired sessions.
  const response = await fetch(`${imagesUrl}/${environment}/gallery.json`, { cache: "no-store" });
  if (response.status === 404) return { photos: [], importedBuiltIns: false };
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(typeof data?.error === "string" ? data.error : "The gallery could not be loaded. Please try again.");
  }
  const list = z.object({ version: z.literal(1), photos: z.array(z.unknown()), importedBuiltIns: z.boolean().optional() }).parse(await response.json());
  const photos = list.photos.flatMap(entry => { const result = photoSchema.safeParse(entry); return result.success ? [result.data] : []; });
  return { photos, importedBuiltIns: list.importedBuiltIns === true };
}
const galleryQuery = { queryKey: galleryKey, queryFn: readGallery, retry: false, refetchOnWindowFocus: true } as const;
export function useGalleryData() { return useQuery(galleryQuery); }
export function useGalleryPhotos() { return useQuery({ ...galleryQuery, select: (data: GalleryData) => data.photos }); }
export function getCategories(photos: Pick<GalleryPhoto, "categories">[]) {
  const names = [...builtInCategories];
  for (const photo of photos) for (const name of photo.categories) {
    const canonical = canonicalCategory(name, names);
    if (!names.includes(canonical)) names.push(canonical);
  }
  return [...builtInCategories, ...names.slice(builtInCategories.length).sort((a, b) => a.localeCompare(b))];
}
export function matchesCategory(photo: Pick<GalleryPhoto, "categories">, filter: string) {
  return filter === allCategories || photo.categories.some(c => c.toLowerCase() === filter.toLowerCase());
}
export function photoUrl(photo: PublicPhoto, size: 600 | 1600 = 600) {
  const url = photo.src ?? `${imagesUrl}/${environment}/${photo.file}`;
  const trim = cropEnabled && photo.crop && !photo.src ? `trim.left=${photo.crop.x},trim.top=${photo.crop.y},trim.width=${photo.crop.width},trim.height=${photo.crop.height},` : "";
  if (trim || transformsEnabled) {
    const source = new URL(url, window.location.origin).href;
    return `/cdn-cgi/image/${trim}${transformsEnabled ? `width=${size},` : ""}format=auto/${source}`;
  }
  return url;
}

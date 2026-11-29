import { z } from "zod";

export const defaultGalleryCategories = ["Fades", "Beards", "Shop", "Sipp", "Design"];
/** Largest photo the API accepts, after shrinking in the browser. */
export const maxImageBytes = 10 * 1024 * 1024;
/** Largest original photo the browser will try to shrink. */
export const maxOriginalBytes = 50 * 1024 * 1024;
/** Photos are scaled so their longest side is at most this many pixels. */
export const maxImageEdge = 2560;
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
export const maxCategoryLength = 30;
// Keep in sync with api/src/gallery.mjs.
const categoryPattern = /^[A-Za-z0-9](?:[A-Za-z0-9 &'-]{0,28}[A-Za-z0-9])?$/;

export function isValidGalleryCategory(value: string) {
  return categoryPattern.test(value) && !/\s{2}/.test(value);
}

/** Tidies spacing and reuses an existing category's spelling when only the case differs. */
export function normalizeGalleryCategory(value: string, existing: readonly string[]) {
  const name = value.trim().replace(/\s+/g, " ");
  return existing.find((category) => category.toLowerCase() === name.toLowerCase()) ?? name;
}

export function mergeGalleryCategories(...lists: readonly (readonly string[])[]) {
  const merged: string[] = [];
  for (const category of lists.flat()) {
    if (!merged.some((existing) => existing.toLowerCase() === category.toLowerCase())) merged.push(category);
  }
  return merged;
}

const categorySchema = z.string().refine(isValidGalleryCategory,
  "Category names must be 1-30 letters, numbers, spaces, &, ' or -, and start and end with a letter or number.");

const metadataSchema = z.object({
  alt: z.string().trim().min(1).max(160),
  category: categorySchema,
});

const metadata = import.meta.glob("../images/*.json", { eager: true, import: "default" });
const images = import.meta.glob<string>("../images/*.{jpg,png,webp}", {
  eager: true, query: "?url", import: "default",
});

const knownCategories = [...defaultGalleryCategories];
export const uploadedGalleryImages = Object.entries(metadata).map(([path, data]) => {
  const details = metadataSchema.parse(data);
  const src = images[path.replace(/\.json$/, "")];
  if (!src) throw new Error(`Gallery image is missing for ${path}`);
  const category = normalizeGalleryCategory(details.category, knownCategories);
  if (!knownCategories.includes(category)) knownCategories.push(category);
  // The image's file name (e.g. <uuid>.jpg) identifies it to the API.
  const id = path.split("/").pop()!.replace(/\.json$/, "");
  return { id, src, alt: details.alt, category };
});

/** Built-in categories first, then categories created through uploads alphabetically. */
export const galleryCategories = [
  ...defaultGalleryCategories,
  ...knownCategories.slice(defaultGalleryCategories.length).sort((a, b) => a.localeCompare(b)),
];

const publishedSchema = z.object({
  path: z.string(),
  branch: z.string(),
  commit: z.string(),
  environment: z.enum(["production", "preview"]),
});
export type PublishedPhoto = z.infer<typeof publishedSchema>;

/** Scales a photo to at most maxImageEdge pixels and re-encodes it as JPEG, dropping EXIF data. */
export async function shrinkImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file); // applies the photo's EXIF orientation
  try {
    const scale = Math.min(1, maxImageEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.fillStyle = "#ffffff"; // JPEG has no transparency
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("The photo could not be encoded.");
    return blob;
  } finally {
    bitmap.close();
  }
}

async function errorMessage(response: Response, fallback: string) {
  try {
    const body = await response.json();
    return typeof body?.error === "string" ? body.error : fallback;
  } catch {
    return fallback;
  }
}

export async function uploadGalleryImage(
  file: File,
  alt: string,
  category: string,
  prepare: (file: File) => Promise<Blob> = shrinkImage,
): Promise<PublishedPhoto> {
  const details = metadataSchema.parse({ alt, category });
  if (!imageTypes.includes(file.type) || !file.size || file.size > maxOriginalBytes) {
    throw new Error("Choose a JPEG, PNG, or WebP image up to 50 MB.");
  }
  let photo: Blob;
  try {
    photo = await prepare(file);
  } catch {
    throw new Error("This photo couldn't be read. Try saving it as a JPEG and uploading again.");
  }
  if (!photo.size || photo.size > maxImageBytes) {
    throw new Error("This photo is still larger than 10 MB after shrinking. Try a smaller photo.");
  }
  const response = await fetch("/api/gallery-upload", {
    method: "POST",
    headers: {
      "Content-Type": photo.type || file.type,
      "x-gallery-alt": encodeURIComponent(details.alt),
      "x-gallery-category": encodeURIComponent(details.category),
    },
    body: photo,
  });
  if (response.status === 401 || response.status === 403 || response.redirected) {
    throw new Error("Your administrator session has expired. Sign in again.");
  }
  if (response.status === 400 || response.status === 413) {
    throw new Error(await errorMessage(response, "The photo was rejected. Try a different photo."));
  }
  if (!response.ok) {
    throw new Error(await errorMessage(response, "Publishing the photo failed. Please try again."));
  }
  return publishedSchema.parse(await response.json());
}

const removedSchema = z.object({ id: z.string(), branch: z.string(), commit: z.string() });

/** Removes an uploaded photo; it disappears from the gallery once the site redeploys. */
export async function removeGalleryImage(id: string) {
  const response = await fetch("/api/gallery-delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (response.status === 401 || response.status === 403 || response.redirected) {
    throw new Error("Your administrator session has expired. Sign in again.");
  }
  if (!response.ok) {
    throw new Error(await errorMessage(response, "Removing the photo failed. Please try again."));
  }
  return removedSchema.parse(await response.json());
}

export type GalleryUploadItem = {
  id: string;
  file: File;
  alt: string;
  category: string;
  status: "pending" | "uploading" | "uploaded" | "failed";
  error?: string;
};

export async function uploadGalleryBatch(
  items: GalleryUploadItem[],
  onUpdate: (id: string, status: GalleryUploadItem["status"], error?: string) => void,
  upload: (file: File, alt: string, category: string) => Promise<unknown> = uploadGalleryImage,
) {
  const queue = items.filter((item) => item.status !== "uploaded");
  async function uploadNext() {
    let item: GalleryUploadItem | undefined;
    while ((item = queue.shift())) {
      onUpdate(item.id, "uploading");
      try {
        await upload(item.file, item.alt, item.category);
        onUpdate(item.id, "uploaded");
      } catch (error) {
        onUpdate(item.id, "failed", error instanceof Error ? error.message : "Upload failed.");
      }
    }
  }
  // Bound parallel transfers while allowing any number of selected photos.
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, uploadNext));
}

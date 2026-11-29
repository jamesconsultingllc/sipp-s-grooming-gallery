import { z } from "zod";
import { galleryPhotoSchema } from "./gallery-photos";

export const defaultGalleryCategories = ["Fades", "Beards", "Shop", "Sipp", "Design"];
/** Largest photo the API accepts, after shrinking in the browser. */
export const maxImageBytes = 10 * 1024 * 1024;
/** Largest original photo the browser will try to shrink. */
export const maxOriginalBytes = 50 * 1024 * 1024;
/** Photos are scaled so their longest side is at most this many pixels. */
export const maxImageEdge = 2560;
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
export const maxCategoryLength = 30;
export const maxCategoriesPerPhoto = 5;
export const maxDescriptionLength = 160;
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

/** Built-in categories first, then every other category used by a photo, alphabetically. */
export function galleryCategoriesFor(photos: readonly { categories?: readonly string[] }[]) {
  const extra = mergeGalleryCategories(photos.flatMap((photo) => photo.categories ?? []))
    .filter((category) => !defaultGalleryCategories.some((known) => known.toLowerCase() === category.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  return [...defaultGalleryCategories, ...extra];
}

const categoriesSchema = z.array(z.string().refine(isValidGalleryCategory,
  "Category names must be 1-30 letters, numbers, spaces, &, ' or -, and start and end with a letter or number."))
  .min(1, "Choose at least one category.")
  .max(maxCategoriesPerPhoto, `Choose at most ${maxCategoriesPerPhoto} categories.`);
const detailsSchema = z.object({
  alt: z.string().trim().min(1, "Add a description.").max(maxDescriptionLength),
  categories: categoriesSchema,
});

const photoResponseSchema = z.object({ photo: galleryPhotoSchema, environment: z.enum(["production", "preview"]) });
export type UploadedPhoto = z.infer<typeof photoResponseSchema>;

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

/** Turns API failures into messages an administrator can act on. */
async function checkResponse(response: Response, fallback: string) {
  if (response.status === 401 || response.status === 403 || response.redirected) {
    throw new Error("Your administrator session has expired. Sign in again.");
  }
  if (!response.ok) throw new Error(await errorMessage(response, fallback));
  return response.json();
}

async function postJson(path: string, body: unknown, fallback: string) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return checkResponse(response, fallback);
}

export async function uploadGalleryImage(
  file: File,
  alt: string,
  categories: readonly string[],
  prepare: (file: File) => Promise<Blob> = shrinkImage,
): Promise<UploadedPhoto> {
  const details = detailsSchema.parse({ alt, categories });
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
      "x-gallery-categories": encodeURIComponent(JSON.stringify(details.categories)),
    },
    body: photo,
  });
  return photoResponseSchema.parse(await checkResponse(response, "Uploading the photo failed. Please try again."));
}

export async function editGalleryImage(id: string, alt: string, categories: readonly string[]) {
  const details = detailsSchema.parse({ alt, categories });
  return photoResponseSchema.parse(await postJson("/api/gallery-edit", { id, ...details }, "Saving the changes failed. Please try again."));
}

export async function rotateGalleryImage(id: string, degrees: 90 | -90 | 180) {
  return photoResponseSchema.parse(await postJson("/api/gallery-rotate", { id, degrees }, "Rotating the photo failed. Please try again."));
}

/** Removes an uploaded photo from the gallery. */
export async function removeGalleryImage(id: string) {
  return z.object({ id: z.string() }).parse(await postJson("/api/gallery-delete", { id }, "Removing the photo failed. Please try again."));
}

/** Renames a category on every uploaded photo; renaming to an existing category merges them. */
export async function renameGalleryCategory(from: string, to: string) {
  return z.object({ changed: z.number(), category: z.string() })
    .parse(await postJson("/api/gallery-rename-category", { from, to }, "Renaming the category failed. Please try again."));
}

export type GalleryUploadItem = {
  id: string;
  file: File;
  alt: string;
  categories: string[];
  status: "pending" | "uploading" | "uploaded" | "failed";
  error?: string;
};

export async function uploadGalleryBatch(
  items: GalleryUploadItem[],
  onUpdate: (id: string, status: GalleryUploadItem["status"], error?: string) => void,
  upload: (file: File, alt: string, categories: string[]) => Promise<unknown> = uploadGalleryImage,
) {
  const queue = items.filter((item) => item.status !== "uploaded");
  async function uploadNext() {
    let item: GalleryUploadItem | undefined;
    while ((item = queue.shift())) {
      onUpdate(item.id, "uploading");
      try {
        await upload(item.file, item.alt, item.categories);
        onUpdate(item.id, "uploaded");
      } catch (error) {
        onUpdate(item.id, "failed", error instanceof Error ? error.message : "Upload failed.");
      }
    }
  }
  // Bound parallel uploads while allowing any number of selected photos.
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, uploadNext));
}

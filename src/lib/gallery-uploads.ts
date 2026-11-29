import { z } from "zod";

export const defaultGalleryCategories = ["Fades", "Beards", "Shop", "Sipp", "Design"];
export const maxImageBytes = 10 * 1024 * 1024;
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
export const maxCategoryLength = 30;
// Keep in sync with api/src/upload.mjs and gallery-worker/src/publish.mjs.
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
  return { src, alt: details.alt, category };
});

/** Built-in categories first, then categories created through uploads alphabetically. */
export const galleryCategories = [
  ...defaultGalleryCategories,
  ...knownCategories.slice(defaultGalleryCategories.length).sort((a, b) => a.localeCompare(b)),
];

const uploadSchema = z.object({
  uploadUrl: z.string().url().refine((url) => new URL(url).protocol === "https:"),
  blobName: z.string(),
  alt: z.string(),
  category: categorySchema,
});

export async function uploadGalleryImage(file: File, alt: string, category: string) {
  const details = metadataSchema.parse({ alt, category });
  if (!imageTypes.includes(file.type) || !file.size || file.size > maxImageBytes) {
    throw new Error("Choose a JPEG, PNG, or WebP image up to 10 MB.");
  }
  const response = await fetch("/api/gallery-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentType: file.type, size: file.size, ...details }),
  });
  if (!response.ok || response.redirected) {
    throw new Error(response.status === 401 || response.status === 403 || response.redirected
      ? "Your administrator session has expired. Sign in again."
      : "Unable to start the upload. Please try again or contact the site administrator.");
  }
  const ticket = uploadSchema.parse(await response.json());
  const uploaded = await fetch(ticket.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": file.type,
      "x-ms-blob-type": "BlockBlob",
      "x-ms-meta-alt": encodeURIComponent(ticket.alt),
      "x-ms-meta-category": encodeURIComponent(ticket.category),
    },
    body: file,
  });
  if (!uploaded.ok) throw new Error("The storage upload failed. Please try again or contact the site administrator.");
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
) {
  const queue = items.filter((item) => item.status !== "uploaded");
  async function uploadNext() {
    let item: GalleryUploadItem | undefined;
    while ((item = queue.shift())) {
      onUpdate(item.id, "uploading");
      try {
        await uploadGalleryImage(item.file, item.alt, item.category);
        onUpdate(item.id, "uploaded");
      } catch (error) {
        onUpdate(item.id, "failed", error instanceof Error ? error.message : "Upload failed.");
      }
    }
  }
  // Bound parallel transfers while allowing any number of selected photos.
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, uploadNext));
}

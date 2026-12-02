import { checkSession, detailsSchema, environment, photoSchema } from "./gallery-photos";
import type { GalleryPhoto } from "./gallery-photos";
export const MAX_ORIGINAL_BYTES = 50 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 2560;
export function validateFile(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG, or WebP photo.");
  if (file.size > MAX_ORIGINAL_BYTES) throw new Error("This original photo is over 50 MB.");
}
export function resizedDimensions(width: number, height: number) {
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
export async function prepareImage(file: File): Promise<Blob> {
  validateFile(file);
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("This photo could not be opened. Choose another image."); }
  try {
    const canvas = document.createElement("canvas");
    const dimensions = resizedDimensions(bitmap.width, bitmap.height);
    canvas.width = dimensions.width; canvas.height = dimensions.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not prepare this photo.");
    context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("This photo could not be prepared.")), "image/jpeg", 0.85));
    if (blob.size > MAX_UPLOAD_BYTES) throw new Error("This photo is still over 10 MB after resizing.");
    return blob;
  } finally { bitmap.close(); }
}
const THUMBNAIL_WIDTH = 480;
/** A small JPEG preview, so a batch of large originals isn't held decoded at full size while it's being edited. */
export async function makeThumbnail(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image", resizeWidth: THUMBNAIL_WIDTH, resizeQuality: "medium" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas");
    // White behind transparent areas, as prepareImage does for the published photo (JPEG would otherwise show black).
    context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("No preview")), "image/jpeg", 0.7));
  } finally { bitmap.close(); }
}
/** An error the API answered with; `status` is its HTTP status. */
export class GalleryRequestError extends Error { constructor(message: string, readonly status: number) { super(message); } }
export async function galleryRequest(path: string, body: unknown, headers?: HeadersInit) {
  const response = await fetch(`/api/${path}`, {
    method: "POST", redirect: "manual", credentials: "same-origin",
    headers: headers ?? { "Content-Type": "application/json" },
    body: body instanceof Blob ? body : JSON.stringify(body),
  });
  checkSession(response);
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new GalleryRequestError(typeof data?.error === "string" ? data.error : response.status === 413 ? "This photo is too large." : "The change could not be completed. Please try again.", response.status);
  if (data?.environment !== environment) throw new Error("The server returned a different gallery environment. Refresh before making more changes.");
  return data;
}
let lastRevision = 0;
/** Grows with every upload attempt, so the API keeps the newest attempt's details if an older one finishes late. */
export function nextUploadRevision() {
  lastRevision = Math.max(Date.now(), lastRevision + 1);
  return lastRevision;
}
/** `uploadId` must stay the same across retries of one photo, so the API can't list it twice. */
export async function uploadPhoto(file: File, alt: string, categories: string[], uploadId?: string): Promise<GalleryPhoto> {
  const details = detailsSchema.parse({ alt, categories });
  const blob = await prepareImage(file);
  const attempt = uploadId ? { "x-gallery-upload-id": uploadId, "x-gallery-upload-revision": String(nextUploadRevision()) } : {};
  const data = await galleryRequest("gallery-upload", blob, { "Content-Type": "image/jpeg", ...attempt, "x-gallery-alt": encodeURIComponent(details.alt), "x-gallery-categories": encodeURIComponent(JSON.stringify(details.categories)) });
  return photoSchema.parse(data.photo);
}
export async function runUploadQueue<T>(items: T[], task: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, async () => {
    while (next < items.length) { const index = next++; await task(items[index]); }
  }));
}

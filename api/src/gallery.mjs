import sharp from "sharp";

/** Largest photo the API accepts (the browser shrinks photos well below this first). */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_CATEGORIES = 5;
export const MAX_DESCRIPTION = 160;
/** Photo ids are random UUIDs. */
export const photoIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// Keep in sync with src/lib/gallery-uploads.ts.
const categoryPattern = /^[A-Za-z0-9](?:[A-Za-z0-9 &'-]{0,28}[A-Za-z0-9])?$/;
const formats = { jpeg: { extension: "jpg", type: "image/jpeg" }, png: { extension: "png", type: "image/png" }, webp: { extension: "webp", type: "image/webp" } };

export class GalleryError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** "All" is the galleries' show-everything filter, so it can't also be a category. */
export const RESERVED_CATEGORY = "All";
const reservedMessage = `"${RESERVED_CATEGORY}" is reserved for showing every photo. Choose another category name.`;

export function normalizeCategory(value) {
  if (typeof value !== "string") return null;
  const category = value.trim().replace(/\s+/g, " ");
  return categoryPattern.test(category) ? category : null;
}

function assertNotReserved(category) {
  if (category.toLowerCase() === RESERVED_CATEGORY.toLowerCase()) throw new GalleryError(400, reservedMessage);
}

/**
 * Validates a list of categories: 1-MAX_CATEGORIES valid names, duplicates (ignoring case) removed.
 * Names matching an existing category apart from case reuse its spelling.
 */
export function normalizeCategories(values, existing = []) {
  if (!Array.isArray(values)) throw new GalleryError(400, "Choose at least one category.");
  const result = [];
  for (const value of values) {
    const category = normalizeCategory(value);
    if (!category) throw new GalleryError(400, "Category names must be 1-30 letters, numbers, spaces, &, ' or -.");
    assertNotReserved(category);
    const spelling = [...result, ...existing].find((known) => known.toLowerCase() === category.toLowerCase()) ?? category;
    if (!result.some((known) => known.toLowerCase() === spelling.toLowerCase())) result.push(spelling);
  }
  if (result.length < 1) throw new GalleryError(400, "Choose at least one category.");
  if (result.length > MAX_CATEGORIES) throw new GalleryError(400, `Choose at most ${MAX_CATEGORIES} categories.`);
  return result;
}

export function normalizeDescription(value) {
  const alt = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!alt || alt.length > MAX_DESCRIPTION) throw new GalleryError(400, `Add a description of 1-${MAX_DESCRIPTION} characters.`);
  return alt;
}

/**
 * Decodes and re-encodes an image, which validates the whole file and strips EXIF/location data.
 * `rotate` turns it by a multiple of 90 degrees after applying its EXIF orientation.
 */
export async function processImage(buffer, { rotate = 0 } = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw new GalleryError(413, "The photo must be between 1 byte and 10 MB.");
  }
  let info;
  try {
    info = await sharp(buffer, { limitInputPixels: 40_000_000, failOn: "warning" }).metadata();
  } catch {
    throw new GalleryError(400, "That file isn't a readable JPEG, PNG, or WebP image.");
  }
  const format = formats[info.format];
  if (!format || (info.pages ?? 1) > 1) {
    throw new GalleryError(400, "Only non-animated JPEG, PNG, and WebP images are supported.");
  }
  let data;
  let output;
  try {
    ({ data, info: output } = await sharp(buffer, { limitInputPixels: 40_000_000, failOn: "warning" })
      .rotate() // apply EXIF orientation
      .rotate(rotate)
      .toFormat(info.format)
      .toBuffer({ resolveWithObject: true }));
  } catch {
    // Headers can read fine while the pixel data is damaged or too large to decode.
    throw new GalleryError(400, "That photo is damaged or larger than 40 megapixels. Choose another image.");
  }
  if (data.length > MAX_IMAGE_BYTES) throw new GalleryError(413, "The processed photo exceeds 10 MB.");
  return { content: data, width: output.width, height: output.height, ...format };
}

// ---- Gallery list (gallery.json) ----
// { "version": 1, "photos": [{ id, file, alt, categories, width, height, uploadedAt, updatedAt? }], newest first,
//   "removedIds"?: [recently removed photo IDs], "importedBuiltIns"?: true }

export function emptyManifest() {
  return { version: 1, photos: [] };
}

function findPhoto(manifest, id) {
  const photo = manifest.photos.find((entry) => entry.id === id);
  if (!photo) throw new GalleryError(404, "That photo isn't in the gallery anymore.");
  return photo;
}

function knownCategories(manifest) {
  return manifest.photos.flatMap((photo) => photo.categories);
}

/** Recently removed photo IDs kept in the list, so a late upload retry can't relist a photo whose file is gone. */
const MAX_REMOVED_IDS = 500;
function withRemoved(manifest, ids) {
  const removedIds = [...(manifest.removedIds ?? []).filter((id) => !ids.includes(id)), ...ids].slice(-MAX_REMOVED_IDS);
  return { ...manifest, removedIds };
}

export function addPhoto(manifest, photo) {
  if (manifest.photos.some((entry) => entry.id === photo.id)) return manifest;
  if (manifest.removedIds?.includes(photo.id)) throw new GalleryError(410, "This photo was removed from the gallery while it was uploading. Add it again to republish it.");
  const categories = normalizeCategories(photo.categories, knownCategories(manifest));
  return { ...manifest, photos: [{ ...photo, categories }, ...manifest.photos] };
}

/**
 * `previous` is the description and categories the editor started from. If they've changed since (another tab,
 * a bulk change), the edit is rejected instead of silently overwriting the newer details.
 */
export function editPhoto(manifest, id, { alt, categories, previous }, now = new Date().toISOString()) {
  const current = findPhoto(manifest, id);
  if (previous !== undefined) {
    const same = previous && previous.alt === current.alt && Array.isArray(previous.categories)
      && previous.categories.length === current.categories.length && previous.categories.every((c, i) => c === current.categories[i]);
    if (!same) throw new GalleryError(409, "This photo's details were changed elsewhere. Refresh to see them, then edit again.");
  }
  const others = manifest.photos.filter((entry) => entry.id !== id);
  const next = { alt: normalizeDescription(alt), categories: normalizeCategories(categories, knownCategories({ photos: others })) };
  return {
    ...manifest,
    photos: manifest.photos.map((entry) => (entry.id === id ? { ...entry, ...next, updatedAt: now } : entry)),
  };
}

export function replacePhotoFile(manifest, id, { file, width, height }, now = new Date().toISOString()) {
  findPhoto(manifest, id);
  return {
    ...manifest,
    photos: manifest.photos.map((entry) => (entry.id === id ? { ...entry, file, width, height, updatedAt: now } : entry)),
  };
}

export function removePhoto(manifest, id) {
  const photo = findPhoto(manifest, id);
  return { manifest: withRemoved({ ...manifest, photos: manifest.photos.filter((entry) => entry.id !== id) }, [id]), photo };
}

/** Renames a category on every photo; renaming to an existing category merges them. */
export function renameCategory(manifest, from, to, now = new Date().toISOString()) {
  const source = normalizeCategory(from);
  const target = normalizeCategory(to);
  if (!source || !target) throw new GalleryError(400, "Category names must be 1-30 letters, numbers, spaces, &, ' or -.");
  assertNotReserved(target);
  const matches = (category) => category.toLowerCase() === source.toLowerCase();
  if (!manifest.photos.some((photo) => photo.categories.some(matches))) {
    throw new GalleryError(404, `No uploaded photos use the category "${source}".`);
  }
  // Reuse an existing spelling of the target (other than the category being renamed).
  const existing = knownCategories(manifest).find((category) => !matches(category) && category.toLowerCase() === target.toLowerCase());
  const spelling = existing ?? target;
  let changed = 0;
  const photos = manifest.photos.map((photo) => {
    if (!photo.categories.some(matches)) return photo;
    changed++;
    const categories = [];
    for (const category of photo.categories.map((category) => (matches(category) ? spelling : category))) {
      if (!categories.some((known) => known.toLowerCase() === category.toLowerCase())) categories.push(category);
    }
    return { ...photo, categories, updatedAt: now };
  });
  return { manifest: { ...manifest, photos }, changed, category: spelling };
}

/** Most photos one bulk request may change, which keeps each request well inside the Functions time limit. */
export const MAX_BULK = 100;

/** Validates the photo ids for a bulk change: 1-MAX_BULK UUIDs, duplicates removed. */
export function bulkIds(values) {
  if (!Array.isArray(values) || !values.length) throw new GalleryError(400, "Select at least one photo.");
  if (values.length > MAX_BULK) throw new GalleryError(400, `Select at most ${MAX_BULK} photos at a time.`);
  if (!values.every((id) => typeof id === "string" && photoIdPattern.test(id))) throw new GalleryError(400, "That isn't an uploaded gallery photo.");
  return [...new Set(values)];
}

/** Removes several photos. Ids no longer in the list are skipped (someone else already removed them). */
export function removePhotos(manifest, ids) {
  const wanted = new Set(ids);
  const removed = manifest.photos.filter((photo) => wanted.has(photo.id));
  if (!removed.length) throw new GalleryError(404, "Those photos aren't in the gallery anymore.");
  return { manifest: withRemoved({ ...manifest, photos: manifest.photos.filter((photo) => !wanted.has(photo.id)) }, removed.map((p) => p.id)), removed };
}

/**
 * Adds and removes categories on several photos at once. Every photo must still have 1-MAX_CATEGORIES
 * categories afterwards, otherwise nothing changes. Ids no longer in the list are skipped.
 */
export function changeCategories(manifest, ids, { add = [], remove = [] } = {}, now = new Date().toISOString()) {
  if (!Array.isArray(add) || !Array.isArray(remove)) throw new GalleryError(400, "Choose categories to add or remove.");
  const removing = remove.map((value) => {
    const category = normalizeCategory(value);
    if (!category) throw new GalleryError(400, "Category names must be 1-30 letters, numbers, spaces, &, ' or -.");
    return category.toLowerCase();
  });
  const adding = add.length ? normalizeCategories(add, knownCategories(manifest)) : [];
  if (!adding.length && !removing.length) throw new GalleryError(400, "Choose categories to add or remove.");
  if (adding.some((category) => removing.includes(category.toLowerCase()))) {
    throw new GalleryError(400, "A category can't be added and removed at the same time.");
  }

  const wanted = new Set(ids);
  let changed = 0;
  let found = 0;
  const photos = manifest.photos.map((photo) => {
    if (!wanted.has(photo.id)) return photo;
    found++;
    const categories = photo.categories.filter((category) => !removing.includes(category.toLowerCase()));
    for (const category of adding) {
      if (!categories.some((known) => known.toLowerCase() === category.toLowerCase())) categories.push(category);
    }
    if (!categories.length) throw new GalleryError(400, `"${photo.alt}" would have no categories left. Add a category or deselect it.`);
    if (categories.length > MAX_CATEGORIES) throw new GalleryError(400, `"${photo.alt}" would have more than ${MAX_CATEGORIES} categories.`);
    if (categories.length === photo.categories.length && categories.every((category, index) => category === photo.categories[index])) return photo;
    changed++;
    return { ...photo, categories, updatedAt: now };
  });
  if (!found) throw new GalleryError(404, "Those photos aren't in the gallery anymore.");
  return { manifest: { ...manifest, photos }, changed };
}

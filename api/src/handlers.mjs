import { app } from "@azure/functions";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  GalleryError, MAX_IMAGE_BYTES, addPhoto, bulkIds, changeCategories, editPhoto, normalizeCategories, normalizeDescription,
  photoIdPattern, processImage, removePhoto, removePhotos, renameCategory, replacePhotoFile,
} from "./gallery.mjs";
import { createR2, r2Config } from "./r2.mjs";

/**
 * The deploy workflow writes api/environment.json, marking only builds of main as production.
 * App settings can't be used for this because Static Web Apps copies production settings into
 * preview environments, so anything else (including a missing file) is treated as a preview.
 */
export function deploymentEnvironment(read = () => readFileSync(new URL("../environment.json", import.meta.url), "utf8")) {
  try {
    return JSON.parse(read()).environment === "production" ? "production" : "preview";
  } catch {
    return "preview";
  }
}

const currentEnvironment = deploymentEnvironment();

export function isAdmin(header) {
  if (!header) return false;
  try {
    const principal = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
    return Array.isArray(principal.userRoles) && principal.userRoles.includes("gallery_admin");
  } catch {
    return false;
  }
}

/**
 * True when a failed list save definitely didn't commit: a validation/conflict error, or R2 rejecting the
 * request (4xx, including every retry hitting 412). After a network error or 5xx the save may have
 * succeeded with the response lost, so a newly written photo must be kept (an unlisted file is harmless).
 */
const definitelyNotSaved = (error) => !error?.uncertain && (error instanceof GalleryError || (error?.status >= 400 && error?.status < 500));

const reply = (status, jsonBody) => ({ status, headers: { "Cache-Control": "no-store" }, jsonBody });
const failure = (status, error) => reply(status, { error });

/**
 * Wraps an admin action: checks the role, connects to this environment's R2 folder, and turns
 * errors into safe responses. Tests pass { environment, env, fetcher, sleep } as the third argument.
 */
function adminAction(name, action) {
  return async (request, context, { environment = currentEnvironment, env = process.env, fetcher = fetch, sleep } = {}) => {
    // This header is trusted only behind the managed Static Web Apps API proxy.
    if (!isAdmin(request.headers.get("x-ms-client-principal"))) {
      return failure(403, "Gallery administrator access is required.");
    }
    let r2;
    try {
      r2 = createR2(r2Config(env), environment, fetcher, sleep ? { sleep } : {});
    } catch (error) {
      context.error("Gallery storage is not configured.", error);
      return failure(500, "Photo storage isn't configured. Please contact the site administrator.");
    }
    try {
      return reply(200, { ...(await action(request, r2, context)), environment });
    } catch (error) {
      if (error instanceof GalleryError) return failure(error.status, error.message);
      context.error(`Gallery ${name} failed.`, error);
      return failure(502, "The photo storage didn't respond. Please try again.");
    }
  };
}

async function readJson(request) {
  try {
    const body = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    // Rejected below.
  }
  throw new GalleryError(400, "Send the request as a JSON object.");
}

function photoId(value) {
  if (typeof value !== "string" || !photoIdPattern.test(value)) throw new GalleryError(400, "That isn't an uploaded gallery photo.");
  return value;
}

/** Reads the description and categories sent with an upload. */
export function readUploadDetails(headers) {
  let alt = "";
  let categories = null;
  try {
    alt = decodeURIComponent(headers.get("x-gallery-alt") ?? "");
    categories = JSON.parse(decodeURIComponent(headers.get("x-gallery-categories") ?? ""));
  } catch {
    throw new GalleryError(400, "Send the photo's description and categories.");
  }
  return { alt: normalizeDescription(alt), categories: normalizeCategories(categories) };
}

/** The attempt number the browser sends with an upload: a positive whole number, or null when it sent none. */
export function uploadRevision(value) {
  if (value === null || value === "") return null;
  if (!/^[1-9][0-9]{0,15}$/.test(value) || !Number.isSafeInteger(Number(value))) throw new GalleryError(400, "That upload attempt isn't valid.");
  return Number(value);
}

/**
 * Applies an upload attempt to the photo an earlier attempt with the same upload ID already listed. The newest
 * attempt's details win: an older attempt that finishes late changes nothing. Details applied this way are marked
 * (uploadEditedAt), so an edit made under Published photos is never overwritten: that's reported as a conflict.
 */
function reviseUpload(list, entry, details, revision, now) {
  if (revision !== null && revision <= (entry.uploadRevision ?? 0)) return list;
  const same = entry.alt === details.alt && entry.categories.join("\n").toLowerCase() === details.categories.join("\n").toLowerCase();
  if (!same && entry.updatedAt && entry.updatedAt !== entry.uploadEditedAt) {
    throw new GalleryError(409, "This photo was already published and then edited, so these batch details weren't applied. Edit it under Published photos instead.");
  }
  if (same && revision === null) return list;
  const edited = same ? list : editPhoto(list, entry.id, details, now);
  return {
    ...edited,
    photos: edited.photos.map((p) => (p.id !== entry.id ? p : {
      ...p, ...(same ? {} : { uploadEditedAt: now }), ...(revision === null ? {} : { uploadRevision: revision }),
    })),
  };
}

export const galleryUpload = adminAction("upload", async (request, r2) => {
  const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
    throw new GalleryError(400, "Send a JPEG, PNG, or WebP image.");
  }
  const details = readUploadDetails(request.headers);
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES) throw new GalleryError(413, "The photo is larger than 10 MB.");
  // The browser sends the same ID when it retries a photo, so a retry after a lost response can't add it twice,
  // and a revision that grows with every attempt, so an older attempt finishing late can't undo a newer one.
  const requestedId = request.headers.get("x-gallery-upload-id");
  const id = requestedId ? photoId(requestedId) : randomUUID();
  const revision = uploadRevision(request.headers.get("x-gallery-upload-revision"));
  const image = await processImage(Buffer.from(await request.arrayBuffer()));
  const now = new Date().toISOString();
  // Attempts with the same ID may overlap, so whether the photo is already listed is decided inside each
  // conditional save, never from an earlier read.
  const revise = (list, entry) => reviseUpload(list, entry, details, revision, now);

  if ((await r2.readList()).manifest.photos.some((entry) => entry.id === id)) {
    const manifest = await r2.updateList((list) => {
      const entry = list.photos.find((p) => p.id === id);
      if (!entry) throw new GalleryError(409, "This photo changed while it was uploading. Refresh and try again.");
      return revise(list, entry);
    });
    return { photo: manifest.photos.find((entry) => entry.id === id) };
  }

  const file = `photos/${id}.${image.extension}`;
  const photo = {
    id, file, alt: details.alt, categories: details.categories,
    width: image.width, height: image.height, uploadedAt: now,
    ...(revision === null ? {} : { uploadRevision: revision }),
  };
  try {
    await r2.putPhoto(file, image.content, image.type);
  } catch (error) {
    // 412: an earlier attempt of this same upload stored the file but didn't list it; reuse that file.
    if (error.status !== 412) throw error;
  }
  try {
    const manifest = await r2.updateList((list) => {
      // Another attempt listed it since the read above: apply these details to it like any retry.
      const entry = list.photos.find((p) => p.id === id);
      return entry ? revise(list, entry) : addPhoto(list, photo);
    });
    return { photo: manifest.photos.find((entry) => entry.id === id) };
  } catch (error) {
    // Attempts that share an upload ID share this file, so another attempt may have listed it: only clean up
    // files that belong to this request alone. A leftover unlisted file only costs a little storage.
    // 410: the photo was removed meanwhile and its ID can never be listed again, so the file is safe to delete.
    if ((!requestedId && definitelyNotSaved(error)) || error.status === 410) await r2.deletePhoto(file).catch(() => {});
    throw error;
  }
});

export const galleryEdit = adminAction("edit", async (request, r2) => {
  const body = await readJson(request);
  const id = photoId(body.id);
  const manifest = await r2.updateList((list) => editPhoto(list, id, { alt: body.alt, categories: body.categories, previous: body.previous }));
  return { photo: manifest.photos.find((entry) => entry.id === id) };
});

export const galleryRotate = adminAction("rotate", async (request, r2) => {
  const body = await readJson(request);
  const id = photoId(body.id);
  if (![90, 180, 270, -90].includes(body.degrees)) throw new GalleryError(400, "Rotate by 90, 180 or 270 degrees.");
  const { manifest } = await r2.readList();
  const current = manifest.photos.find((entry) => entry.id === id);
  if (!current) throw new GalleryError(404, "That photo isn't in the gallery anymore.");
  // The browser sends the file it saw, so a repeated click (e.g. after a lost response) can't rotate an already rotated
  // photo a second time; it's refused until the page shows the current version.
  if (body.file !== undefined && body.file !== current.file) throw new GalleryError(409, "This photo was changed since the page loaded it. Refresh and try again.");

  const image = await processImage(await r2.getPhoto(current.file), { rotate: body.degrees });
  // A new, unique file name: photos are cached for a year under their old name, and two rotations at once
  // must not collide before the list-level conflict check.
  const file = `photos/${id}-${randomUUID()}.${image.extension}`;
  await r2.putPhoto(file, image.content, image.type);
  let previous;
  let updated;
  try {
    updated = await r2.updateList((list) => {
      previous = list.photos.find((entry) => entry.id === id)?.file;
      // Our own earlier attempt already saved this rotation (its response was lost); nothing more to do.
      if (previous === file) { previous = current.file; return list; }
      // Another change (e.g. a second rotate) replaced the file we rotated; saving would undo it.
      if (previous && previous !== current.file) throw new GalleryError(409, "This photo was changed at the same time. Refresh and try again.");
      return replacePhotoFile(list, id, { file, width: image.width, height: image.height });
    });
  } catch (error) {
    // Only a definite failure proves the list doesn't reference this file. After an uncertain save, even a fresh list
    // without it proves nothing: a save whose connection dropped may still commit later. An unlisted file only costs
    // a little storage, while deleting a listed one breaks the gallery.
    if (definitelyNotSaved(error)) await r2.deletePhoto(file).catch(() => {});
    throw error;
  }
  if (previous && previous !== file) await r2.deletePhoto(previous).catch(() => {});
  return { photo: updated.photos.find((entry) => entry.id === id) };
});

/**
 * Deletes every stored file of removed photos: the upload and any rotations, including files an uncertain save left
 * unlisted. Every file a photo has is named photos/<id>…, and only IDs in removedIds are passed, which can never be
 * listed again. The removal is already saved, so a file that can't be deleted only costs a little storage.
 */
async function deleteFilesOf(r2, ids, context) {
  await Promise.all(ids.map(async (id) => {
    try {
      const files = await r2.listFiles(`photos/${id}`);
      const results = await Promise.allSettled(files.map((file) => r2.deletePhoto(file)));
      results.forEach((result, index) => { if (result.status === "rejected") context.warn(`Couldn't delete ${files[index]}.`, result.reason); });
    } catch (error) {
      context.warn(`Couldn't list the files of ${id}.`, error);
    }
  }));
}

/** The requested IDs the list records as removed (so a retry can finish their cleanup), or a 404 if none are. */
async function alreadyRemoved(r2, ids, error) {
  if (error.status !== 404) throw error;
  const removedIds = new Set((await r2.readList()).manifest.removedIds ?? []);
  const found = ids.filter((id) => removedIds.has(id));
  if (!found.length) throw error;
  return found;
}

export const galleryDelete = adminAction("delete", async (request, r2, context) => {
  const body = await readJson(request);
  const id = photoId(body.id);
  // Remove it from the list first so it disappears from the gallery immediately. A retry after a lost response (or a
  // save that committed despite an error) finds it already removed: that's success, and the file cleanup still runs.
  await r2.updateList((list) => removePhoto(list, id)).catch((error) => alreadyRemoved(r2, [id], error));
  await deleteFilesOf(r2, [id], context);
  return { id };
});

export const galleryBulkDelete = adminAction("bulk delete", async (request, r2, context) => {
  const ids = bulkIds((await readJson(request)).ids);
  // As for a single removal, photos already removed (e.g. by an earlier attempt whose response was lost) count as
  // removed, and their files are cleaned up too.
  const removed = await r2.updateList((list) => removePhotos(list, ids))
    .then(({ manifest }) => ids.filter((id) => manifest.removedIds?.includes(id)), (error) => alreadyRemoved(r2, ids, error));
  await deleteFilesOf(r2, removed, context);
  return { ids: removed };
});

export const galleryBulkCategories = adminAction("bulk category change", async (request, r2) => {
  const body = await readJson(request);
  const ids = bulkIds(body.ids);
  const { changed } = await r2.updateList((list) => changeCategories(list, ids, { add: body.add, remove: body.remove }));
  return { changed };
});

export const galleryRenameCategory = adminAction("category rename", async (request, r2) => {
  const body = await readJson(request);
  const { changed, category } = await r2.updateList((list) => renameCategory(list, body.from, body.to));
  return { changed, category };
});

for (const [name, route, handler] of [
  ["galleryUpload", "gallery-upload", galleryUpload],
  ["galleryEdit", "gallery-edit", galleryEdit],
  ["galleryRotate", "gallery-rotate", galleryRotate],
  ["galleryDelete", "gallery-delete", galleryDelete],
  ["galleryRenameCategory", "gallery-rename-category", galleryRenameCategory],
  ["galleryBulkDelete", "gallery-bulk-delete", galleryBulkDelete],
  ["galleryBulkCategories", "gallery-bulk-categories", galleryBulkCategories],
]) {
  app.http(name, { route, methods: ["POST"], authLevel: "anonymous", handler: (request, context) => handler(request, context) });
}

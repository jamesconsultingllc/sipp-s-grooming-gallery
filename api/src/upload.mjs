import { app } from "@azure/functions";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { MAX_IMAGE_BYTES, commitImages, normalizeCategory, prepareImage, publishConfig } from "./gallery.mjs";

export { MAX_IMAGE_BYTES };
const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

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

/** Reads the photo details sent alongside the image body. */
export function readUploadHeaders(headers) {
  const contentType = (headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  let alt = "";
  let category = null;
  try {
    alt = decodeURIComponent(headers.get("x-gallery-alt") ?? "").trim();
    category = normalizeCategory(decodeURIComponent(headers.get("x-gallery-category") ?? ""));
  } catch {
    // Malformed percent-encoding is rejected below.
  }
  if (!Object.hasOwn(extensions, contentType) || !alt || alt.length > 160 || !category) {
    throw new Error("Send a JPEG, PNG, or WebP image with a description (1-160 characters) and a category " +
      "(1-30 letters, numbers, spaces, &, ' or -).");
  }
  return { extension: extensions[contentType], alt, category };
}

const error = (status, message) => ({ status, jsonBody: { error: message } });

export async function galleryUpload(request, context, { environment = currentEnvironment, env = process.env, fetcher = fetch } = {}) {
  // This header is trusted only behind the managed Static Web Apps API proxy.
  if (!isAdmin(request.headers.get("x-ms-client-principal"))) {
    return error(403, "Gallery administrator access is required.");
  }
  let details;
  try {
    details = readUploadHeaders(request.headers);
  } catch (err) {
    return error(400, err.message);
  }
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES) {
    return error(413, "The photo is larger than 10 MB.");
  }
  const buffer = Buffer.from(await request.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    return error(413, "The photo must be between 1 byte and 10 MB.");
  }

  let files;
  try {
    files = await prepareImage(`${randomUUID()}.${details.extension}`, buffer, details);
  } catch (err) {
    return error(400, err instanceof Error ? err.message : "The photo could not be processed.");
  }

  let config;
  try {
    config = publishConfig(environment, env);
    if (!config.repository || !config.token) throw new Error("GALLERY_GITHUB_REPOSITORY and GALLERY_GITHUB_TOKEN must be set.");
  } catch (err) {
    context.error("Gallery publishing is not configured.", err);
    return error(500, "Publishing isn't configured. Please contact the site administrator.");
  }

  try {
    const commit = await commitImages(files, config, fetcher);
    context.log(`Published ${files[0].path} to ${config.branch} in commit ${commit}.`);
    return {
      status: 200,
      headers: { "Cache-Control": "no-store" },
      jsonBody: { path: files[0].path, branch: config.branch, commit, environment },
    };
  } catch (err) {
    context.error("Publishing the photo to GitHub failed.", err);
    return error(502, "Publishing the photo failed. Please try again.");
  }
}

app.http("galleryUpload", {
  route: "gallery-upload",
  methods: ["POST"],
  authLevel: "anonymous",
  handler: (request, context) => galleryUpload(request, context),
});

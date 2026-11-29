import { app } from "@azure/functions";
import { BlobServiceClient, BlobSASPermissions, SASProtocol } from "@azure/storage-blob";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
// Keep in sync with src/lib/gallery-uploads.ts and gallery-worker/src/publish.mjs.
const categoryPattern = /^[A-Za-z0-9](?:[A-Za-z0-9 &'-]{0,28}[A-Za-z0-9])?$/;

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

const environment = deploymentEnvironment();

export function normalizeCategory(value) {
  if (typeof value !== "string") return null;
  const category = value.trim().replace(/\s+/g, " ");
  return categoryPattern.test(category) ? category : null;
}

export function isAdmin(header) {
  if (!header) return false;
  try {
    const principal = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
    return Array.isArray(principal.userRoles) && principal.userRoles.includes("gallery_admin");
  } catch {
    return false;
  }
}

export function validateUpload(body) {
  const category = normalizeCategory(body?.category);
  if (!body || typeof body.contentType !== "string" || !Object.hasOwn(extensions, body.contentType) ||
      !Number.isInteger(body.size) || body.size <= 0 || body.size > MAX_IMAGE_BYTES ||
      typeof body.alt !== "string" || !body.alt.trim() || body.alt.trim().length > 160 || !category) {
    throw new Error("Provide a JPEG, PNG, or WebP up to 10 MB, a description (1-160 characters), and a category " +
      "(1-30 letters, numbers, spaces, &, ' or -).");
  }
  return { extension: extensions[body.contentType], alt: body.alt.trim(), category };
}

export async function galleryUpload(request, context) {
  // This header is trusted only behind the managed Static Web Apps API proxy.
  if (!isAdmin(request.headers.get("x-ms-client-principal"))) {
    return { status: 403, jsonBody: { error: "Gallery administrator access is required." } };
  }
  let input;
  let details;
  try {
    input = await request.json();
    details = validateUpload(input);
  } catch (error) {
    return { status: 400, jsonBody: { error: error instanceof Error ? error.message : "Invalid upload request." } };
  }
  try {
    const connection = process.env.GALLERY_STORAGE_CONNECTION_STRING;
    if (!connection) throw new Error("GALLERY_STORAGE_CONNECTION_STRING is not configured.");
    // The folder is chosen here, not by the browser; the SAS only covers this exact blob.
    const blobName = `${environment}/${randomUUID()}.${details.extension}`;
    const blob = BlobServiceClient.fromConnectionString(connection)
      .getContainerClient("gallery-uploads").getBlockBlobClient(blobName);
    const uploadUrl = await blob.generateSasUrl({
      permissions: BlobSASPermissions.parse("c"),
      protocol: SASProtocol.Https,
      startsOn: new Date(Date.now() - 60_000),
      expiresOn: new Date(Date.now() + 5 * 60_000),
    });
    return {
      status: 200,
      headers: { "Cache-Control": "no-store" },
      jsonBody: { uploadUrl, blobName, alt: details.alt, category: details.category, environment },
    };
  } catch (error) {
    context.error("Unable to issue gallery upload URL.", error);
    return { status: 500, jsonBody: { error: "Uploads are unavailable. Please contact the site administrator." } };
  }
}

app.http("galleryUpload", {
  route: "gallery-upload",
  methods: ["POST"],
  authLevel: "anonymous",
  handler: galleryUpload,
});

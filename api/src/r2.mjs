import { AwsClient } from "aws4fetch";
import { GalleryError, emptyManifest } from "./gallery.mjs";

/** Long-lived cache for photos: every file name is unique, so a photo's bytes never change. */
const PHOTO_CACHE = "public, max-age=31536000, immutable";
/** The gallery list must never be served stale. */
const LIST_CACHE = "no-cache, no-store, must-revalidate";

export function r2Config(env = process.env) {
  const names = { accountId: "R2_ACCOUNT_ID", accessKeyId: "R2_ACCESS_KEY_ID", secretAccessKey: "R2_SECRET_ACCESS_KEY", bucket: "R2_BUCKET" };
  const config = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, env[name]]));
  const missing = Object.entries(names).filter(([key]) => !config[key]).map(([, name]) => name);
  if (missing.length) throw new Error(`Missing R2 settings: ${missing.join(", ")}`);
  if (!/^[a-f0-9]{32}$/.test(config.accountId)) throw new Error("R2_ACCOUNT_ID must be the 32-character account ID.");
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(config.bucket)) throw new Error("R2_BUCKET is not a valid bucket name.");
  return config;
}

/**
 * Minimal R2 client (S3-compatible API). `prefix` is "production" or "preview", so preview sites can
 * never touch live photos. `fetcher` is injectable for tests.
 */
/** R2 returns these when a key is written too often (about once per second per object) or it's briefly overloaded. */
const THROTTLED = new Set([429, 503]);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Wait before retrying a throttled request: Retry-After if R2 sends one, otherwise exponential backoff. */
function backoff(response, attempt) {
  const after = Number(response.headers.get("retry-after"));
  if (after > 0) return Math.min(after * 1000, 5000);
  return Math.min(250 * 2 ** attempt, 4000) + Math.random() * 250;
}

export function createR2(config, prefix, fetcher = fetch, { sleep = pause } = {}) {
  if (prefix !== "production" && prefix !== "preview") throw new Error(`Unknown gallery environment: ${prefix}`);
  const aws = new AwsClient({ accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey, service: "s3", region: "auto" });
  const base = `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}/${prefix}/`;
  const listKey = "gallery.json";

  async function send(key, init = {}) {
    const signed = await aws.sign(base + key.split("/").map(encodeURIComponent).join("/"), init);
    return fetcher(signed);
  }
  async function fail(response, action) {
    const detail = await response.text().catch(() => "");
    const error = new Error(`R2 ${action} failed (${response.status}): ${detail.slice(0, 300)}`);
    error.status = response.status;
    return error;
  }

  async function readList() {
    // Cloudflare weakens ETags (W/"...") on compressed responses, and R2's If-Match never matches a weak
    // ETag, so ask for the raw bytes and strip any weak marker (the tag itself is the object's hash).
    const response = await send(listKey, { method: "GET", headers: { "Accept-Encoding": "identity" } });
    if (response.status === 404) return { manifest: emptyManifest(), etag: null };
    if (!response.ok) throw await fail(response, "reading the gallery list");
    const manifest = await response.json();
    if (manifest?.version !== 1 || !Array.isArray(manifest.photos)) throw new Error("The gallery list is not in the expected format.");
    return { manifest, etag: response.headers.get("etag")?.replace(/^W\//, "") ?? null };
  }

  return {
    readList,

    /**
     * Applies `change(manifest)` and saves it only if nobody changed the list meanwhile (conditional
     * write), retrying with the latest list otherwise. `change` returns the new manifest, or an
     * object with a `manifest` property plus anything else to hand back to the caller.
     */
    async updateList(change) {
      // A 503 can arrive after R2 committed the write. If the next read returns exactly what we wrote, it did:
      // return that outcome instead of applying the change twice (which could report a false conflict or 404).
      let uncertain = null;
      try {
        return await attempts();
      } catch (error) {
        // After an uncertain save, no later failure (a re-read or re-save rejected, the change refusing the
        // re-read list, retries running out) proves that save didn't happen, so callers must not clean up.
        if (uncertain && error && typeof error === "object") error.uncertain = true;
        throw error;
      }

      async function attempts() {
        for (let attempt = 0; attempt < 8; attempt++) {
          const { manifest, etag } = await readList();
          if (uncertain && JSON.stringify(manifest, null, 2) + "\n" === uncertain.body) return uncertain.outcome;
          const outcome = change(manifest);
          const next = outcome?.manifest ?? outcome;
          const body = `${JSON.stringify(next, null, 2)}\n`;
          const response = await send(listKey, {
            method: "PUT",
            body,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": LIST_CACHE,
              ...(etag ? { "If-Match": etag } : { "If-None-Match": "*" }),
            },
          });
          if (response.ok) return outcome;
          if (response.status >= 500) uncertain = { body, outcome };
          if (THROTTLED.has(response.status)) {
            // Several uploads at once all save this one list, which R2 throttles. Back off, then re-read and retry.
            await sleep(backoff(response, attempt));
            continue;
          }
          if (response.status !== 412) throw await fail(response, "saving the gallery list");
          // Someone else saved first; retry against their version.
          await sleep(50 * (attempt + 1) + Math.random() * 50);
        }
        throw new GalleryError(503, "The gallery is busy. Please try again.");
      }
    },

    async getPhoto(file) {
      const response = await send(file, { method: "GET" });
      if (!response.ok) throw await fail(response, `reading ${file}`);
      return Buffer.from(await response.arrayBuffer());
    },

    async putPhoto(file, content, contentType) {
      let response, throttled = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        response = await send(file, {
          method: "PUT",
          body: content,
          headers: { "Content-Type": contentType, "Cache-Control": PHOTO_CACHE, "If-None-Match": "*" },
        });
        // Safe to repeat: the write is create-only, so a retry after a committed attempt gets 412. That 412 means our
        // own earlier attempt stored this file (callers write a new name each time, or share it on purpose), so it's done.
        if (throttled && response.status === 412) return;
        if (!THROTTLED.has(response.status)) break;
        throttled = true;
        await sleep(backoff(response, attempt));
      }
      if (!response.ok) throw await fail(response, `saving ${file}`);
    },

    /** Names (relative to this environment's folder) of the stored files whose names start with `keyPrefix`. */
    async listFiles(keyPrefix) {
      const url = `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}?list-type=2&prefix=${encodeURIComponent(`${prefix}/${keyPrefix}`)}`;
      const response = await fetcher(await aws.sign(url, { method: "GET" }));
      if (!response.ok) throw await fail(response, `listing ${keyPrefix}`);
      const xml = await response.text();
      return [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)]
        .map((match) => match[1].replace(/&amp;/g, "&"))
        .filter((key) => key.startsWith(`${prefix}/${keyPrefix}`))
        .map((key) => key.slice(prefix.length + 1));
    },

    async deletePhoto(file) {
      const response = await send(file, { method: "DELETE" });
      if (!response.ok && response.status !== 404) throw await fail(response, `deleting ${file}`);
    },
  };
}

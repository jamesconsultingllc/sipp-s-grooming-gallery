import { createHash } from "node:crypto";

/** In-memory stand-in for R2's S3 API: GET/PUT/DELETE with ETags and conditional writes. */
/** `weakEtags` mimics Cloudflare compressing a response, which turns its ETag into W/"..." */
export function fakeR2({ bucket = "sipp-gallery", failWith = null, weakEtags = false } = {}) {
  const objects = new Map();
  const log = [];
  const fetcher = async (request) => {
    const url = new URL(request.url);
    const [, bucketName, ...rest] = url.pathname.split("/");
    const key = rest.map(decodeURIComponent).join("/");
    log.push({ method: request.method, key, auth: request.headers.get("authorization") ?? "", headers: request.headers });
    if (failWith) return new Response("InternalError", { status: failWith });
    if (url.hostname !== "0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com" || bucketName !== bucket) {
      return new Response("NoSuchBucket", { status: 404 });
    }
    // Each branch reads the current object and acts on it without an intervening await, so conditional
    // writes are atomic like R2's.
    if (request.method === "GET" && url.searchParams.get("list-type") === "2") {
      const keys = [...objects.keys()].filter((name) => name.startsWith(url.searchParams.get("prefix") ?? "")).sort();
      return new Response(`<ListBucketResult>${keys.map((name) => `<Contents><Key>${name}</Key></Contents>`).join("")}</ListBucketResult>`, { headers: { "content-type": "application/xml" } });
    }
    if (request.method === "GET") {
      const existing = objects.get(key);
      if (!existing) return new Response("NoSuchKey", { status: 404 });
      return new Response(existing.body, { headers: { etag: weakEtags ? `W/${existing.etag}` : existing.etag, "content-type": existing.type } });
    }
    if (request.method === "PUT") {
      const body = Buffer.from(await request.arrayBuffer());
      const existing = objects.get(key);
      const ifMatch = request.headers.get("if-match");
      const ifNoneMatch = request.headers.get("if-none-match");
      if ((ifMatch && ifMatch !== existing?.etag) || (ifNoneMatch === "*" && existing)) {
        return new Response("PreconditionFailed", { status: 412 });
      }
      const etag = `"${createHash("md5").update(body).digest("hex")}"`;
      objects.set(key, { body, etag, type: request.headers.get("content-type"), cache: request.headers.get("cache-control") });
      return new Response(null, { status: 200, headers: { etag } });
    }
    if (request.method === "DELETE") {
      objects.delete(key);
      return new Response(null, { status: 204 });
    }
    return new Response("MethodNotAllowed", { status: 405 });
  };
  return {
    fetcher, objects, log,
    list: (prefix) => JSON.parse(objects.get(`${prefix}/gallery.json`)?.body ?? '{"version":1,"photos":[]}'),
  };
}

export const r2Env = {
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "test-key",
  R2_SECRET_ACCESS_KEY: "test-secret",
  R2_BUCKET: "sipp-gallery",
};

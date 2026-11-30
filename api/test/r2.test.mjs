import test from "node:test";
import assert from "node:assert/strict";
import { createR2, r2Config } from "../src/r2.mjs";
import { addPhoto } from "../src/gallery.mjs";
import { fakeR2, r2Env } from "./fake-r2.mjs";

const photo = (id) => ({ id, file: `photos/${id}.jpg`, alt: id, categories: ["Fades"], width: 1, height: 1, uploadedAt: "t" });

test("settings are required and validated", () => {
  assert.deepEqual(r2Config(r2Env), { accountId: r2Env.R2_ACCOUNT_ID, accessKeyId: "test-key", secretAccessKey: "test-secret", bucket: "sipp-gallery" });
  assert.throws(() => r2Config({}), /R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET/);
  assert.throws(() => r2Config({ ...r2Env, R2_ACCOUNT_ID: "nope" }), /32-character/);
  assert.throws(() => r2Config({ ...r2Env, R2_BUCKET: "Bad_Bucket" }), /bucket name/);
  assert.throws(() => createR2(r2Config(r2Env), "../production"), /Unknown gallery environment/);
});

test("requests are signed and stay inside the environment's folder", async () => {
  const r2 = fakeR2();
  const client = createR2(r2Config(r2Env), "preview", r2.fetcher);
  await client.putPhoto("photos/a.jpg", Buffer.from("x"), "image/jpeg");
  assert.ok(r2.objects.has("preview/photos/a.jpg"));
  assert.match(r2.log[0].auth, /^AWS4-HMAC-SHA256 Credential=test-key\/\d{8}\/auto\/s3\/aws4_request/);
  assert.equal(r2.objects.get("preview/photos/a.jpg").cache, "public, max-age=31536000, immutable");
  await assert.rejects(client.putPhoto("photos/a.jpg", Buffer.from("y"), "image/jpeg"), /412/, "photos are never overwritten");
});

test("the first save creates the list, later saves are conditional, and the list is never cached", async () => {
  const r2 = fakeR2();
  const client = createR2(r2Config(r2Env), "production", r2.fetcher);
  assert.deepEqual((await client.readList()).manifest, { version: 1, photos: [] });
  await client.updateList((list) => addPhoto(list, photo("a")));
  assert.equal(r2.log.at(-1).headers.get("if-none-match"), "*");
  await client.updateList((list) => addPhoto(list, photo("b")));
  assert.match(r2.log.at(-1).headers.get("if-match"), /^"[0-9a-f]{32}"$/);
  assert.equal(r2.objects.get("production/gallery.json").cache, "no-cache, no-store, must-revalidate");
  assert.deepEqual(r2.list("production").photos.map((p) => p.id), ["b", "a"]);
});

test("saves still work when Cloudflare returns a weak ETag for the list", async () => {
  const r2 = fakeR2({ weakEtags: true });
  const client = createR2(r2Config(r2Env), "preview", r2.fetcher);
  await client.updateList((list) => addPhoto(list, photo("a")));
  await client.updateList((list) => addPhoto(list, photo("b")));
  const read = r2.log.findLast((entry) => entry.method === "GET");
  assert.equal(read.headers.get("accept-encoding"), "identity");
  assert.match(r2.log.at(-1).headers.get("if-match"), /^"[0-9a-f]{32}"$/);
  assert.deepEqual(r2.list("preview").photos.map((p) => p.id), ["b", "a"]);
});

test("simultaneous saves are retried so no change is lost", async () => {
  const r2 = fakeR2();
  const client = createR2(r2Config(r2Env), "production", r2.fetcher);
  await Promise.all(["a", "b", "c", "d", "e"].map((id) => client.updateList((list) => addPhoto(list, photo(id)))));
  assert.deepEqual(r2.list("production").photos.map((p) => p.id).sort(), ["a", "b", "c", "d", "e"]);
  assert.ok(r2.log.some((entry) => entry.method === "PUT") );
});

test("a corrupt list or storage errors fail clearly", async () => {
  const r2 = fakeR2();
  r2.objects.set("production/gallery.json", { body: Buffer.from('{"photos":"oops"}'), etag: '"1"' });
  await assert.rejects(createR2(r2Config(r2Env), "production", r2.fetcher).readList(), /expected format/);
  const down = fakeR2({ failWith: 500 });
  await assert.rejects(createR2(r2Config(r2Env), "production", down.fetcher).readList(), /R2 reading the gallery list failed \(500\)/);
});

test("the fake R2's conditional writes are atomic, like R2's", async () => {
  const r2 = fakeR2();
  const url = `https://${r2Env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/sipp-gallery/preview/photos/x.jpg`;
  const put = (n) => r2.fetcher(new Request(url, { method: "PUT", headers: { "If-None-Match": "*" }, body: Buffer.alloc(1000 * n) }));
  const statuses = (await Promise.all([1, 2, 3].map(put))).map((response) => response.status);
  assert.deepEqual(statuses.sort(), [200, 412, 412]);
});

test("throttled list saves and photo writes are retried with backoff", async () => {
  const r2 = fakeR2();
  let throttled = 0;
  const fetcher = (request) => {
    if (request.method === "PUT" && throttled < 3) {
      throttled++;
      return new Response("SlowDown", { status: throttled === 1 ? 429 : 503, headers: throttled === 2 ? { "Retry-After": "1" } : {} });
    }
    return r2.fetcher(request);
  };
  const waits = [];
  const client = createR2(r2Config(r2Env), "preview", fetcher, { sleep: async (ms) => { waits.push(ms); } });
  await client.putPhoto("photos/a.jpg", Buffer.from("x"), "image/jpeg");
  await client.updateList((list) => addPhoto(list, photo("a")));
  assert.deepEqual(r2.list("preview").photos.map((p) => p.id), ["a"]);
  assert.equal(waits.length, 3);
  assert.equal(waits[1], 1000, "honors Retry-After");
});

test("persistent throttling eventually reports the gallery as busy", async () => {
  const r2 = fakeR2();
  const fetcher = (request) => (request.method === "PUT" ? new Response("SlowDown", { status: 429 }) : r2.fetcher(request));
  const client = createR2(r2Config(r2Env), "preview", fetcher, { sleep: async () => {} });
  await assert.rejects(client.updateList((list) => addPhoto(list, photo("a"))), (error) => error.status === 503 && /busy/.test(error.message));
});

test("a busy error after an uncertain save is marked uncertain", async () => {
  const r2 = fakeR2();
  const fetcher = (request) => (request.method === "PUT" ? new Response("ServiceUnavailable", { status: 503 }) : r2.fetcher(request));
  const client = createR2(r2Config(r2Env), "preview", fetcher, { sleep: async () => {} });
  await assert.rejects(client.updateList((list) => addPhoto(list, photo("a"))), (error) => error.status === 503 && error.uncertain === true);
});

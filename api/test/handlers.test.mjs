import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  deploymentEnvironment, galleryBulkCategories, galleryBulkDelete, galleryDelete, galleryEdit, galleryRenameCategory, galleryRotate, galleryUpload, isAdmin, readUploadDetails,
} from "../src/handlers.mjs";
import { MAX_IMAGE_BYTES } from "../src/gallery.mjs";
import { fakeR2, r2Env } from "./fake-r2.mjs";

const admin = Buffer.from(JSON.stringify({ userRoles: ["gallery_admin"] })).toString("base64");
const context = () => ({ log() {}, error() {}, warn() {} });
const jpeg = (width = 30, height = 20) => sharp({ create: { width, height, channels: 3, background: "blue" } }).jpeg().toBuffer();

function upload(body, { alt = "Sipp's skin fade", categories = ["Fades", "Kids & Teens"], headers = {} } = {}) {
  return {
    headers: new Headers({
      "x-ms-client-principal": admin,
      "content-type": "image/jpeg",
      "x-gallery-alt": encodeURIComponent(alt),
      "x-gallery-categories": encodeURIComponent(JSON.stringify(categories)),
      ...headers,
    }),
    arrayBuffer: async () => body,
  };
}
const json = (body, principal = admin) => ({
  headers: new Headers(principal ? { "x-ms-client-principal": principal } : {}),
  json: async () => body,
});
const setup = (environment = "production") => {
  const r2 = fakeR2();
  return { r2, options: { environment, env: r2Env, fetcher: r2.fetcher } };
};

test("only gallery administrators can change the gallery", async () => {
  assert.equal(isAdmin(null), false);
  assert.equal(isAdmin("malformed"), false);
  assert.equal(isAdmin(Buffer.from(JSON.stringify({ userRoles: ["authenticated"] })).toString("base64")), false);
  assert.equal(isAdmin(admin), true);
  const { r2, options } = setup();
  for (const handler of [galleryUpload, galleryEdit, galleryRotate, galleryDelete, galleryRenameCategory, galleryBulkDelete, galleryBulkCategories]) {
    assert.equal((await handler(json({}, null), context(), options)).status, 403);
  }
  assert.deepEqual(r2.log, [], "nothing reaches storage");
});

test("upload details are validated", () => {
  assert.deepEqual(readUploadDetails(upload(Buffer.alloc(1)).headers), { alt: "Sipp's skin fade", categories: ["Fades", "Kids & Teens"] });
  for (const options of [{ alt: " " }, { alt: "a".repeat(161) }, { categories: [] }, { categories: ["../x"] }, { categories: "Fades" },
    { headers: { "x-gallery-categories": "%E0%A4" } }, { categories: ["A", "B", "C", "D", "E", "F"] }]) {
    assert.throws(() => readUploadDetails(upload(Buffer.alloc(1), options).headers), undefined, JSON.stringify(options));
  }
});

test("an upload stores the photo and lists it immediately in this environment's folder", async () => {
  for (const environment of ["production", "preview"]) {
    const { r2, options } = setup(environment);
    const response = await galleryUpload(upload(await jpeg()), context(), options);
    assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
    const { photo } = response.jsonBody;
    assert.equal(response.jsonBody.environment, environment);
    assert.match(photo.id, /^[0-9a-f-]{36}$/);
    assert.equal(photo.file, `photos/${photo.id}.jpg`);
    assert.deepEqual([photo.width, photo.height, photo.categories], [30, 20, ["Fades", "Kids & Teens"]]);
    assert.ok(r2.objects.has(`${environment}/${photo.file}`));
    assert.deepEqual(r2.list(environment).photos, [photo]);
    const other = environment === "production" ? "preview" : "production";
    assert.ok(![...r2.objects.keys()].some((key) => key.startsWith(`${other}/`)), "the other environment is untouched");
  }
});

test("bad or oversized images are rejected before anything is stored", async () => {
  const { r2, options } = setup();
  const statuses = [];
  for (const request of [
    upload(Buffer.from("not an image")),
    upload(await jpeg(), { headers: { "content-type": "image/svg+xml" } }),
    upload(Buffer.alloc(0)),
    upload(Buffer.alloc(1), { headers: { "content-length": String(MAX_IMAGE_BYTES + 1) } }),
    upload(Buffer.alloc(MAX_IMAGE_BYTES + 1)),
    upload(await jpeg(), { categories: [] }),
  ]) statuses.push((await galleryUpload(request, context(), options)).status);
  assert.deepEqual(statuses, [400, 400, 413, 413, 413, 400]);
  assert.deepEqual(r2.log, []);
});

test("a photo with a valid header but damaged image data is rejected as invalid, not a storage error", async () => {
  const { r2, options } = setup();
  const whole = await sharp({ create: { width: 400, height: 300, channels: 3, background: "red" } }).png().toBuffer();
  const response = await galleryUpload(upload(whole.subarray(0, Math.floor(whole.length / 2)), { headers: { "content-type": "image/png" } }), context(), options);
  assert.equal(response.status, 400, JSON.stringify(response.jsonBody));
  assert.match(response.jsonBody.error, /damaged/);
  assert.deepEqual(r2.log, []);
});

test("three uploads at once are all listed", async () => {
  const { r2, options } = setup();
  const responses = await Promise.all([1, 2, 3].map(async () => galleryUpload(upload(await jpeg()), context(), options)));
  assert.deepEqual(responses.map((r) => r.status), [200, 200, 200]);
  assert.equal(r2.list("production").photos.length, 3);
});

test("editing changes the description and categories", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg()), context(), options)).jsonBody;
  const edited = await galleryEdit(json({ id: photo.id, alt: "Clean lineup", categories: ["beards", "Design"] }), context(), options);
  assert.equal(edited.status, 200, JSON.stringify(edited.jsonBody));
  assert.deepEqual(r2.list("production").photos[0].categories, ["beards", "Design"]);
  assert.equal(r2.list("production").photos[0].alt, "Clean lineup");
  assert.equal((await galleryEdit(json({ id: photo.id, alt: "", categories: ["Fades"] }), context(), options)).status, 400);
  assert.equal((await galleryEdit(json({ id: "../gallery", alt: "x", categories: ["Fades"] }), context(), options)).status, 400);
  assert.equal((await galleryEdit(json({ id: "f622fa81-1635-4a5f-8c27-7de8c208ef88", alt: "x", categories: ["Fades"] }), context(), options)).status, 404);
});

test("an edit started from outdated details is rejected instead of overwriting newer ones", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg(), { alt: "Fade", categories: ["Fades"] }), context(), options)).jsonBody;
  const opened = { alt: photo.alt, categories: photo.categories };
  // Someone else adds a category after the editor was opened.
  assert.equal((await galleryBulkCategories(json({ ids: [photo.id], add: ["Kids"] }), context(), options)).status, 200);
  const stale = await galleryEdit(json({ id: photo.id, alt: "New", categories: ["Fades"], previous: opened }), context(), options);
  assert.equal(stale.status, 409);
  assert.deepEqual(r2.list("production").photos[0].categories, ["Fades", "Kids"]);
  const fresh = await galleryEdit(json({ id: photo.id, alt: "New", categories: ["Fades"], previous: { alt: "Fade", categories: ["Fades", "Kids"] } }), context(), options);
  assert.equal(fresh.status, 200, JSON.stringify(fresh.jsonBody));
});

test("rotating replaces the file under a new name and deletes the old one", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg(30, 20)), context(), options)).jsonBody;
  const rotated = await galleryRotate(json({ id: photo.id, degrees: 90 }), context(), options);
  assert.equal(rotated.status, 200, JSON.stringify(rotated.jsonBody));
  const next = rotated.jsonBody.photo;
  assert.notEqual(next.file, photo.file);
  assert.deepEqual([next.width, next.height], [20, 30]);
  assert.ok(r2.objects.has(`production/${next.file}`));
  assert.ok(!r2.objects.has(`production/${photo.file}`));
  const stored = await sharp(r2.objects.get(`production/${next.file}`).body).metadata();
  assert.deepEqual([stored.width, stored.height], [20, 30]);
  assert.equal((await galleryRotate(json({ id: photo.id, degrees: 45 }), context(), options)).status, 400);
});

test("removing takes the photo off the list and deletes its file", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg()), context(), options)).jsonBody;
  const removed = await galleryDelete(json({ id: photo.id }), context(), options);
  assert.equal(removed.status, 200, JSON.stringify(removed.jsonBody));
  assert.deepEqual(r2.list("production").photos, []);
  assert.ok(!r2.objects.has(`production/${photo.file}`));
  // Removing it again (e.g. a retry) succeeds; a photo that was never listed is still a 404.
  assert.equal((await galleryDelete(json({ id: photo.id }), context(), options)).status, 200);
  assert.equal((await galleryDelete(json({ id: "5e1f0c4a-1b2c-4d3e-8f90-0123456789ab" }), context(), options)).status, 404);
});

test("a removal retried after a lost response still deletes the photo's files, including unlisted rotations", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg()), context(), options)).jsonBody;
  // A rotation file an uncertain save left unlisted.
  r2.objects.set(`production/photos/${photo.id}-11111111-2222-4333-8444-555555555555.jpg`, { body: Buffer.from("x"), etag: '"x"' });
  // The removal's list save commits, then the connection drops before the file cleanup.
  const lost = async (request) => { const response = await r2.fetcher(request); if (request.method === "PUT" && request.url.endsWith("/gallery.json")) throw new TypeError("network"); return response; };
  assert.equal((await galleryDelete(json({ id: photo.id }), context(), { ...options, fetcher: lost, sleep: async () => {} })).status, 502);
  assert.deepEqual(r2.list("production").photos, []);
  assert.ok(r2.objects.has(`production/${photo.file}`), "the first attempt never reached the cleanup");
  const retry = await galleryDelete(json({ id: photo.id }), context(), options);
  assert.equal(retry.status, 200, JSON.stringify(retry.jsonBody));
  assert.deepEqual([...r2.objects.keys()].filter((key) => key.includes("/photos/")), [], "every file of the photo is gone");
});

test("an upload keeps its photo when the list save may have succeeded, and cleans up when it definitely failed", async () => {
  const { r2, options } = setup();
  const isListPut = (request) => request.method === "PUT" && request.url.endsWith("/gallery.json");
  // The save commits but the response is lost.
  const lost = async (request) => { const response = await r2.fetcher(request); if (isListPut(request)) throw new TypeError("network"); return response; };
  assert.equal((await galleryUpload(upload(await jpeg()), context(), { ...options, fetcher: lost })).status, 502);
  const [saved] = r2.list("production").photos;
  assert.ok(r2.objects.has(`production/${saved.file}`), "the listed photo still exists");

  // R2 rejects the save outright.
  const rejected = (request) => (isListPut(request) ? new Response("AccessDenied", { status: 403 }) : r2.fetcher(request));
  assert.equal((await galleryUpload(upload(await jpeg()), context(), { ...options, fetcher: rejected })).status, 502);
  assert.deepEqual([...r2.objects.keys()].filter((key) => key.includes("/photos/")), [`production/${saved.file}`], "no orphan");
});

test("retrying an upload with the same upload ID never lists the photo twice", async () => {
  const { r2, options } = setup();
  const uploadId = "5e1f0c4a-1b2c-4d3e-8f90-0123456789ab";
  const isListPut = (request) => request.method === "PUT" && request.url.endsWith("/gallery.json");
  const lost = async (request) => { const response = await r2.fetcher(request); if (isListPut(request)) throw new TypeError("network"); return response; };
  const attempt = (fetcher) => galleryUpload(upload(Buffer.from(jpegBytes), { headers: { "x-gallery-upload-id": uploadId } }), context(), { ...options, fetcher });
  const jpegBytes = await jpeg();
  assert.equal((await attempt(lost)).status, 502);
  const retry = await attempt(r2.fetcher);
  assert.equal(retry.status, 200, JSON.stringify(retry.jsonBody));
  assert.equal(retry.jsonBody.photo.id, uploadId);
  assert.equal(r2.list("production").photos.length, 1);
  assert.equal([...r2.objects.keys()].filter((key) => key.includes("/photos/")).length, 1);

  // The list save definitely failed, but the file stayed (e.g. its cleanup failed): the retry reuses it.
  const other = "6e1f0c4a-1b2c-4d3e-8f90-0123456789ab";
  const listRejected = (request) => (isListPut(request) ? new Response("AccessDenied", { status: 403 }) : request.method === "DELETE" ? new Response(null, { status: 500 }) : r2.fetcher(request));
  const send = (fetcher) => galleryUpload(upload(Buffer.from(jpegBytes), { headers: { "x-gallery-upload-id": other } }), context(), { ...options, fetcher });
  assert.equal((await send(listRejected)).status, 502);
  assert.equal((await send(r2.fetcher)).status, 200);
  assert.equal(r2.list("production").photos.length, 2);

  assert.equal((await galleryUpload(upload(Buffer.from(jpegBytes), { headers: { "x-gallery-upload-id": "../x" } }), context(), options)).status, 400);
});

test("a retry after a lost response applies details edited since the first attempt", async () => {
  const { r2, options } = setup();
  const uploadId = "8e1f0c4a-1b2c-4d3e-8f90-0123456789ab";
  const bytes = await jpeg();
  const lost = async (request) => { const response = await r2.fetcher(request); if (request.method === "PUT" && request.url.endsWith("/gallery.json")) throw new TypeError("network"); return response; };
  const send = (alt, categories, fetcher) => galleryUpload(upload(Buffer.from(bytes), { alt, categories, headers: { "x-gallery-upload-id": uploadId } }), context(), { ...options, fetcher });
  assert.equal((await send("Fade", ["Fades"], lost)).status, 502);
  const retry = await send("Low skin fade", ["Fades", "Kids"], r2.fetcher);
  assert.equal(retry.status, 200, JSON.stringify(retry.jsonBody));
  const photos = r2.list("production").photos;
  assert.equal(photos.length, 1);
  assert.deepEqual([photos[0].alt, photos[0].categories], ["Low skin fade", ["Fades", "Kids"]]);
});

test("a retry never overwrites an edit made to the published photo after the first attempt", async () => {
  const { r2, options } = setup();
  const uploadId = "ae1f0c4a-1b2c-4d3e-8f90-0123456789ab";
  const bytes = await jpeg();
  const send = (alt) => galleryUpload(upload(Buffer.from(bytes), { alt, headers: { "x-gallery-upload-id": uploadId } }), context(), options);
  assert.equal((await send("First")).status, 200);
  assert.equal((await galleryEdit(json({ id: uploadId, alt: "Edited in the list", categories: ["Fades"] }), context(), options)).status, 200);
  const conflict = await send("Batch text");
  assert.equal(conflict.status, 409, "reported, not silently ignored");
  assert.match(conflict.jsonBody.error, /Published photos/);
  assert.equal(r2.list("production").photos[0].alt, "Edited in the list");
});

test("successive retries can keep revising the batch details", async () => {
  const { r2, options } = setup();
  const uploadId = "be1f0c4a-1b2c-4d3e-8f90-0123456789ab";
  const bytes = await jpeg();
  const send = (alt) => galleryUpload(upload(Buffer.from(bytes), { alt, headers: { "x-gallery-upload-id": uploadId } }), context(), options);
  for (const alt of ["First", "Second", "Third"]) assert.equal((await send(alt)).status, 200);
  assert.equal(r2.list("production").photos[0].alt, "Third");
});

test("a retry that overlaps a still-running first attempt keeps its revised details, whichever finishes last", async () => {
  for (const firstFinishesLast of [false, true]) {
    const { r2, options } = setup();
    const uploadId = "ce1f0c4a-1b2c-4d3e-8f90-0123456789ab";
    const bytes = await jpeg();
    const send = (alt, revision, fetcher) => galleryUpload(upload(Buffer.from(bytes), { alt, headers: { "x-gallery-upload-id": uploadId, "x-gallery-upload-revision": String(revision) } }), context(), { ...options, fetcher });
    // The first attempt's list save is held until the retry has read the list (and, in the second run, has saved).
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const held = async (request) => { if (request.method === "PUT" && request.url.endsWith("/gallery.json")) await gate; return r2.fetcher(request); };
    let readOnce = false;
    const retryFetcher = async (request) => {
      const response = await r2.fetcher(request);
      if (!firstFinishesLast && !readOnce && request.method === "GET" && request.url.endsWith("/gallery.json")) {
        readOnce = true;
        release();
        await new Promise((resolve) => setTimeout(resolve, 50)); // the first attempt saves after this read
      }
      return response;
    };
    const first = send("Original", 1, held);
    await new Promise((resolve) => setTimeout(resolve, 30));
    const retry = await send("Revised", 2, retryFetcher);
    release();
    assert.equal((await first).status, 200);
    assert.equal(retry.status, 200, JSON.stringify(retry.jsonBody));
    assert.equal(retry.jsonBody.photo.alt, "Revised", "the retry reports the details it saved");
    const photos = r2.list("production").photos;
    assert.equal(photos.length, 1);
    assert.equal(photos[0].alt, "Revised", `first attempt finishing ${firstFinishesLast ? "last" : "first"} doesn't undo the retry`);
  }
});

test("an upload attempt number must be a positive whole number", async () => {
  const { options } = setup();
  const bytes = await jpeg();
  for (const revision of ["0", "-1", "1.5", "abc", "99999999999999999"]) {
    const response = await galleryUpload(upload(Buffer.from(bytes), { headers: { "x-gallery-upload-id": "de1f0c4a-1b2c-4d3e-8f90-0123456789ab", "x-gallery-upload-revision": revision } }), context(), options);
    assert.equal(response.status, 400, revision);
  }
});

test("a late upload retry can't relist a photo removed meanwhile", async () => {
  const { r2, options } = setup();
  const uploadId = "9e1f0c4a-1b2c-4d3e-8f90-0123456789ab";
  const bytes = await jpeg();
  const send = () => galleryUpload(upload(Buffer.from(bytes), { headers: { "x-gallery-upload-id": uploadId } }), context(), options);
  assert.equal((await send()).status, 200);
  assert.equal((await galleryDelete(json({ id: uploadId }), context(), options)).status, 200);
  const late = await send();
  assert.equal(late.status, 410, JSON.stringify(late.jsonBody));
  assert.deepEqual(r2.list("production").photos, []);
  assert.deepEqual([...r2.objects.keys()].filter((key) => key.includes("/photos/")), [], "no orphaned file");
  assert.deepEqual(r2.list("production").removedIds, [uploadId]);
});

test("a failed attempt never deletes the file another attempt with the same upload ID published", async () => {
  const { r2, options } = setup();
  const uploadId = "7e1f0c4a-1b2c-4d3e-8f90-0123456789ab";
  const bytes = await jpeg();
  const send = (fetcher) => galleryUpload(upload(Buffer.from(bytes), { headers: { "x-gallery-upload-id": uploadId } }), context(), { ...options, fetcher });
  // Attempt B reads the list before attempt A publishes, then its own list save is rejected.
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const slowRejecting = async (request) => {
    if (request.method === "PUT" && request.url.endsWith("/gallery.json")) { await gate; return new Response("AccessDenied", { status: 403 }); }
    return r2.fetcher(request);
  };
  const b = send(slowRejecting);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal((await send(r2.fetcher)).status, 200, "attempt A publishes");
  release();
  assert.equal((await b).status, 502, "attempt B fails");
  const [listed] = r2.list("production").photos;
  assert.ok(r2.objects.has(`production/${listed.file}`), "the published photo keeps its file");
});

test("a rotation whose save committed but answered 503 keeps its new file", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg(30, 20)), context(), options)).jsonBody;
  let failed = false;
  const committedThen503 = async (request) => {
    const response = await r2.fetcher(request);
    if (!failed && request.method === "PUT" && request.url.endsWith("/gallery.json")) { failed = true; return new Response("ServiceUnavailable", { status: 503 }); }
    return response;
  };
  const response = await galleryRotate(json({ id: photo.id, degrees: 90 }), context(), { ...options, fetcher: committedThen503 });
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  const [saved] = r2.list("production").photos;
  assert.notEqual(saved.file, photo.file);
  assert.ok(r2.objects.has(`production/${saved.file}`), "the referenced file still exists");
  assert.ok(!r2.objects.has(`production/${photo.file}`), "the old file was cleaned up");
});

test("a rotation keeps its new file after an uncertain save, even if a later read doesn't list it", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg(30, 20)), context(), options)).jsonBody;
  // Every list save loses its connection before R2 answers, so any of them may still commit after the re-read.
  const dropped = async (request) => { if (request.method === "PUT" && request.url.endsWith("/gallery.json")) throw new TypeError("network connection lost"); return r2.fetcher(request); };
  const response = await galleryRotate(json({ id: photo.id, degrees: 90 }), context(), { ...options, fetcher: dropped, sleep: async () => {} });
  assert.equal(response.status, 502);
  assert.equal(r2.list("production").photos[0].file, photo.file);
  const files = [...r2.objects.keys()].filter((key) => key.includes("/photos/"));
  assert.equal(files.length, 2, "the rotated file is kept, in case a dropped save commits later");
  assert.ok(files.includes(`production/${photo.file}`));
});

test("a rotation whose save committed but answered 503 keeps its new file when the re-read is then refused", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg(30, 20)), context(), options)).jsonBody;
  let stage = 0;
  const fetcher = async (request) => {
    const list = request.url.endsWith("/gallery.json");
    if (stage === 0 && list && request.method === "PUT") { stage = 1; await r2.fetcher(request); return new Response("ServiceUnavailable", { status: 503 }); }
    if (stage === 1 && list && request.method === "GET") { stage = 2; return new Response("AccessDenied", { status: 403 }); }
    return r2.fetcher(request);
  };
  const response = await galleryRotate(json({ id: photo.id, degrees: 90 }), context(), { ...options, fetcher, sleep: async () => {} });
  assert.equal(response.status, 502);
  const [saved] = r2.list("production").photos;
  assert.notEqual(saved.file, photo.file, "the rotation was saved");
  assert.ok(r2.objects.has(`production/${saved.file}`), "the referenced file still exists");
});

test("an upload keeps its file when a list save answered 503 and the next save was rejected", async () => {
  const { r2, options } = setup();
  let stage = 0;
  const fetcher = async (request) => {
    const list = request.url.endsWith("/gallery.json");
    if (stage === 0 && list && request.method === "PUT") { stage = 1; await r2.fetcher(request); return new Response("ServiceUnavailable", { status: 503 }); }
    // Another change lands before the re-read, so the committed save isn't recognized, and the next save is refused.
    if (stage === 1 && list && request.method === "GET") {
      stage = 2;
      const current = r2.list("production");
      r2.objects.set("production/gallery.json", { ...r2.objects.get("production/gallery.json"), body: Buffer.from(JSON.stringify({ ...current, importedBuiltIns: true })), etag: '"changed"' });
    }
    if (stage === 2 && list && request.method === "PUT") return new Response("AccessDenied", { status: 403 });
    return r2.fetcher(request);
  };
  const response = await galleryUpload(upload(await jpeg()), context(), { ...options, fetcher, sleep: async () => {} });
  assert.equal(response.status, 502);
  const [listed] = r2.list("production").photos;
  assert.ok(listed, "the first save committed");
  assert.ok(r2.objects.has(`production/${listed.file}`), "the listed photo keeps its file");
});

test("a removal whose save committed but answered 503 still reports success", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg()), context(), options)).jsonBody;
  let failed = false;
  const committedThen503 = async (request) => {
    const response = await r2.fetcher(request);
    if (!failed && request.method === "PUT" && request.url.endsWith("/gallery.json")) { failed = true; return new Response("ServiceUnavailable", { status: 503 }); }
    return response;
  };
  const response = await galleryDelete(json({ id: photo.id }), context(), { ...options, fetcher: committedThen503 });
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.deepEqual(r2.list("production").photos, []);
});

test("an upload keeps its file when every list save answered 503", async () => {
  const { r2, options } = setup();
  const always503 = (request) => (request.method === "PUT" && request.url.endsWith("/gallery.json") ? new Response("ServiceUnavailable", { status: 503 }) : r2.fetcher(request));
  const response = await galleryUpload(upload(await jpeg()), context(), { ...options, fetcher: always503, sleep: async () => {} });
  assert.equal(response.status, 503);
  assert.equal([...r2.objects.keys()].filter((key) => key.includes("/photos/")).length, 1, "kept: a save may have gone through");
});

test("a rotation sent for an outdated version of the photo is refused instead of rotating it again", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg(30, 20)), context(), options)).jsonBody;
  const first = await galleryRotate(json({ id: photo.id, degrees: 90, file: photo.file }), context(), options);
  assert.equal(first.status, 200);
  // The same click again (its response was lost, so the page still shows the original file).
  const repeat = await galleryRotate(json({ id: photo.id, degrees: 90, file: photo.file }), context(), options);
  assert.equal(repeat.status, 409, JSON.stringify(repeat.jsonBody));
  const [saved] = r2.list("production").photos;
  assert.equal(saved.file, first.jsonBody.photo.file);
  assert.deepEqual([saved.width, saved.height], [20, 30], "rotated once, not twice");
});

test("a rotation still lists its file when R2 stored it but answered 503, so the retry got 412", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg(30, 20)), context(), options)).jsonBody;
  let throttled = false;
  const storedThen503 = async (request) => {
    const response = await r2.fetcher(request);
    if (!throttled && request.method === "PUT" && request.url.includes("/photos/")) { throttled = true; return new Response("SlowDown", { status: 503 }); }
    return response;
  };
  const response = await galleryRotate(json({ id: photo.id, degrees: 90, file: photo.file }), context(), { ...options, fetcher: storedThen503, sleep: async () => {} });
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  const [saved] = r2.list("production").photos;
  assert.notEqual(saved.file, photo.file);
  assert.ok(r2.objects.has(`production/${saved.file}`), "the stored rotation is the listed file");
  assert.deepEqual([...r2.objects.keys()].filter((key) => key.includes("/photos/")), [`production/${saved.file}`], "nothing left unlisted");
});

test("two rotations at once can't silently lose one", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg(30, 20)), context(), options)).jsonBody;
  const results = await Promise.all([90, 90].map((degrees) => galleryRotate(json({ id: photo.id, degrees }), context(), options)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const [saved] = r2.list("production").photos;
  assert.deepEqual([saved.width, saved.height], [20, 30]);
  assert.deepEqual([...r2.objects.keys()].filter((key) => key.includes("/photos/")), [`production/${saved.file}`], "no orphaned files");
});

test("a removal still succeeds when the file cleanup fails", async () => {
  const { r2, options } = setup();
  const { photo } = (await galleryUpload(upload(await jpeg()), context(), options)).jsonBody;
  const fetcher = (request) => (request.method === "DELETE" ? new Response("InternalError", { status: 500 }) : r2.fetcher(request));
  const response = await galleryDelete(json({ id: photo.id }), context(), { ...options, fetcher });
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.deepEqual(r2.list("production").photos, []);
});

test('"All" is reserved for the show-everything filter', async () => {
  const { options } = setup();
  const response = await galleryUpload(upload(await jpeg(), { categories: ["all"] }), context(), options);
  assert.equal(response.status, 400);
  assert.match(response.jsonBody.error, /reserved/);
  await galleryUpload(upload(await jpeg(), { categories: ["Kids"] }), context(), options);
  assert.equal((await galleryRenameCategory(json({ from: "Kids", to: "ALL" }), context(), options)).status, 400);
});

test("bulk removal takes several photos off the list in one save and deletes their files", async () => {
  const { r2, options } = setup();
  const ids = [];
  for (const alt of ["One", "Two", "Three"]) ids.push((await galleryUpload(upload(await jpeg(), { alt }), context(), options)).jsonBody.photo.id);
  const files = r2.list("production").photos.map((p) => p.file);
  const saves = r2.log.filter((entry) => entry.method === "PUT" && entry.key.endsWith("gallery.json")).length;
  const response = await galleryBulkDelete(json({ ids: [ids[0], ids[2], ids[0]] }), context(), options);
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.deepEqual(response.jsonBody.ids.sort(), [ids[0], ids[2]].sort());
  assert.deepEqual(r2.list("production").photos.map((p) => p.alt), ["Two"]);
  assert.equal(r2.log.filter((entry) => entry.method === "PUT" && entry.key.endsWith("gallery.json")).length, saves + 1);
  assert.deepEqual(files.filter((file) => r2.objects.has(`production/${file}`)).length, 1);
  // Already removed: success again (finishing any cleanup); never-listed IDs alone are a 404.
  assert.deepEqual((await galleryBulkDelete(json({ ids: [ids[0]] }), context(), options)).jsonBody.ids, [ids[0]]);
  assert.equal((await galleryBulkDelete(json({ ids: ["5e1f0c4a-1b2c-4d3e-8f90-0123456789ab"] }), context(), options)).status, 404);
  assert.equal((await galleryBulkDelete(json({ ids: [] }), context(), options)).status, 400);
  assert.equal((await galleryBulkDelete(json({ ids: ["../gallery.json"] }), context(), options)).status, 400);
  assert.equal((await galleryBulkDelete(json({ ids: Array(101).fill(ids[1]) }), context(), options)).status, 400);
});

test("bulk category changes add and remove categories, all or nothing", async () => {
  const { r2, options } = setup();
  const a = (await galleryUpload(upload(await jpeg(), { alt: "A", categories: ["Fades", "Kids"] }), context(), options)).jsonBody.photo.id;
  const b = (await galleryUpload(upload(await jpeg(), { alt: "B", categories: ["Kids"] }), context(), options)).jsonBody.photo.id;
  const c = (await galleryUpload(upload(await jpeg(), { alt: "C", categories: ["Shop"] }), context(), options)).jsonBody.photo.id;
  const categories = () => Object.fromEntries(r2.list("production").photos.map((p) => [p.alt, p.categories]));

  let response = await galleryBulkCategories(json({ ids: [a, b], add: ["design", "fades"], remove: ["kids"] }), context(), options);
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.equal(response.jsonBody.changed, 2);
  assert.deepEqual(categories(), { A: ["Fades", "design"], B: ["design", "Fades"], C: ["Shop"] });

  response = await galleryBulkCategories(json({ ids: [b, c], remove: ["Shop"] }), context(), options);
  assert.equal(response.status, 400);
  assert.match(response.jsonBody.error, /"C" would have no categories left/);
  assert.deepEqual(categories().B, ["design", "Fades"], "nothing changed");
  assert.equal((await galleryBulkCategories(json({ ids: [a] }), context(), options)).status, 400);
  assert.equal((await galleryBulkCategories(json({ ids: [a], add: ["Kids"], remove: ["kids"] }), context(), options)).status, 400);
  assert.equal((await galleryBulkCategories(json({ ids: [a], add: ["B1", "B2", "B3", "B4"] }), context(), options)).status, 400);
});

test("renaming a category updates every photo, merging duplicates", async () => {
  const { r2, options } = setup();
  await galleryUpload(upload(await jpeg(), { categories: ["Kids Cuts", "Fades"] }), context(), options);
  await galleryUpload(upload(await jpeg(), { categories: ["Kids"] }), context(), options);
  await galleryUpload(upload(await jpeg(), { categories: ["kids cuts", "Kids"] }), context(), options);
  const response = await galleryRenameCategory(json({ from: "Kids Cuts", to: "kids" }), context(), options);
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.deepEqual([response.jsonBody.changed, response.jsonBody.category], [2, "Kids"]);
  assert.deepEqual(r2.list("production").photos.map((p) => p.categories), [["Kids"], ["Kids"], ["Kids", "Fades"]]);
  assert.equal((await galleryRenameCategory(json({ from: "Nope", to: "X" }), context(), options)).status, 404);
});

test("missing settings and storage outages return safe errors", async () => {
  const missing = await galleryEdit(json({ id: "x" }), context(), { environment: "production", env: {}, fetcher: fakeR2().fetcher });
  assert.equal(missing.status, 500);
  assert.match(missing.jsonBody.error, /isn't configured/);
  const down = fakeR2({ failWith: 503 });
  const failed = await galleryUpload(upload(await jpeg()), context(), { environment: "production", env: r2Env, fetcher: down.fetcher });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(failed.jsonBody.error, /R2|503|key/i);
});

test("only an explicit production marker uses the live folder", () => {
  assert.equal(deploymentEnvironment(() => '{"environment":"production"}'), "production");
  for (const content of ['{"environment":"preview"}', '{"environment":"Production"}', "{}", "not json"]) {
    assert.equal(deploymentEnvironment(() => content), "preview");
  }
  assert.equal(deploymentEnvironment(() => { throw new Error("ENOENT"); }), "preview");
});

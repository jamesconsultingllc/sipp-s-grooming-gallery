import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { deploymentEnvironment, galleryDelete, galleryUpload, isAdmin, readUploadHeaders, MAX_IMAGE_BYTES } from "../src/upload.mjs";

const admin = Buffer.from(JSON.stringify({ userRoles: ["gallery_admin"] })).toString("base64");
const env = { GALLERY_GITHUB_REPOSITORY: "owner/repo", GALLERY_GITHUB_TOKEN: "token", GALLERY_GITHUB_BRANCH: "main" };
const context = () => ({ log() {}, error() {} });
const sha = (data) => createHash("sha1").update(`blob ${data.length}\0`).update(data).digest("hex");
const jpeg = () => sharp({ create: { width: 8, height: 8, channels: 3, background: "blue" } }).jpeg().toBuffer();

function request(body, headers = {}) {
  const all = {
    "x-ms-client-principal": admin,
    "content-type": "image/jpeg",
    "x-gallery-alt": encodeURIComponent("Sipp's skin fade"),
    "x-gallery-category": encodeURIComponent("Kids & Teens"),
    ...headers,
  };
  return {
    headers: new Headers(Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined))),
    arrayBuffer: async () => body,
  };
}

/** Fake GitHub API: an empty repository whose branches are created on demand. */
function github() {
  const refs = { main: "main-head" };
  const calls = [];
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname.replace("/repos/owner/repo", "");
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push(`${options.method} ${path}`);
    if (path === "/git/blobs") return Response.json({ sha: sha(Buffer.from(body.content, "base64")) });
    const ref = path.match(/^\/git\/ref\/heads\/(.+)$/);
    if (ref) return refs[ref[1]] ? Response.json({ object: { sha: refs[ref[1]] } }) : new Response("Not Found", { status: 404 });
    if (path === "/git/refs") { refs[body.ref.replace("refs/heads/", "")] = body.sha; return Response.json({}); }
    if (path.startsWith("/git/commits/")) return Response.json({ tree: { sha: "tree" } });
    if (path === "/git/trees/tree") return Response.json({ tree: [] });
    if (path === "/git/trees") return Response.json({ sha: "new-tree" });
    if (path === "/git/commits") return Response.json({ sha: "new-commit" });
    const update = path.match(/^\/git\/refs\/heads\/(.+)$/);
    if (update) { refs[update[1]] = body.sha; return Response.json({}); }
    return new Response("Unexpected", { status: 500 });
  };
  return { fetcher, calls, refs };
}

test("only a gallery administrator may upload", async () => {
  assert.equal(isAdmin(null), false);
  assert.equal(isAdmin("malformed"), false);
  assert.equal(isAdmin(Buffer.from(JSON.stringify({ userRoles: ["authenticated"] })).toString("base64")), false);
  assert.equal(isAdmin(admin), true);
  let read = false;
  const response = await galleryUpload({ headers: new Headers(), arrayBuffer: async () => { read = true; } }, context());
  assert.equal(response.status, 403);
  assert.equal(read, false, "the body must not be read for non-administrators");
});

test("photo details are validated", () => {
  assert.deepEqual(readUploadHeaders(request().headers), { extension: "jpg", alt: "Sipp's skin fade", category: "Kids & Teens" });
  for (const headers of [
    { "content-type": "image/svg+xml" }, { "content-type": undefined }, { "x-gallery-alt": "%20" },
    { "x-gallery-alt": "a".repeat(161) }, { "x-gallery-alt": "%E0%A4%A" }, { "x-gallery-category": "..%2Foutside" },
    { "x-gallery-category": "a".repeat(31) },
  ]) {
    assert.throws(() => readUploadHeaders(request(Buffer.alloc(1), headers).headers));
  }
});

test("a live upload is committed to the production branch", async () => {
  const fake = github();
  const response = await galleryUpload(request(await jpeg()), context(), { environment: "production", env, fetcher: fake.fetcher });
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.equal(response.jsonBody.branch, "main");
  assert.equal(response.jsonBody.environment, "production");
  assert.match(response.jsonBody.path, /^src\/images\/[0-9a-f-]{36}\.jpg$/);
  assert.ok(fake.calls.includes("PATCH /git/refs/heads/main"));
});

test("a preview upload goes to the preview branch and never changes the production branch", async () => {
  const fake = github();
  const response = await galleryUpload(request(await jpeg()), context(), { environment: "preview", env, fetcher: fake.fetcher });
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.equal(response.jsonBody.branch, "gallery-preview-uploads");
  assert.ok(fake.calls.includes("POST /git/refs"), "preview branch is created on first use");
  assert.ok(!fake.calls.includes("PATCH /git/refs/heads/main"));
  assert.equal(fake.refs.main, "main-head");
});

test("invalid or oversized images are rejected before anything is committed", async () => {
  const fake = github();
  const options = { environment: "production", env, fetcher: fake.fetcher };
  assert.equal((await galleryUpload(request(Buffer.from("not an image")), context(), options)).status, 400);
  assert.equal((await galleryUpload(request(await jpeg(), { "content-type": "image/png" }), context(), options)).status, 400);
  assert.equal((await galleryUpload(request(Buffer.alloc(0)), context(), options)).status, 413);
  assert.equal((await galleryUpload(request(Buffer.alloc(1), { "content-length": String(MAX_IMAGE_BYTES + 1) }), context(), options)).status, 413);
  assert.equal((await galleryUpload(request(Buffer.alloc(MAX_IMAGE_BYTES + 1)), context(), options)).status, 413);
  assert.deepEqual(fake.calls, []);
});

test("missing configuration and GitHub failures return clear errors", async () => {
  const image = await jpeg();
  const missing = await galleryUpload(request(image), context(), { environment: "production", env: {}, fetcher: github().fetcher });
  assert.equal(missing.status, 500);
  assert.match(missing.jsonBody.error, /isn't configured/);
  const failing = async () => new Response("Bad credentials", { status: 401 });
  const failed = await galleryUpload(request(image), context(), { environment: "production", env, fetcher: failing });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(failed.jsonBody.error, /token|credentials/i);
});

test("only an explicit production marker publishes to the live branch", () => {
  assert.equal(deploymentEnvironment(() => '{"environment":"production"}'), "production");
  for (const content of ['{"environment":"preview"}', '{"environment":"Production"}', "{}", "not json"]) {
    assert.equal(deploymentEnvironment(() => content), "preview");
  }
  assert.equal(deploymentEnvironment(() => { throw new Error("ENOENT"); }), "preview");
});

const photoId = "f622fa81-1635-4a5f-8c27-7de8c208ef88.jpg";
const deleteRequest = (body, principal = admin) => ({
  headers: new Headers(principal ? { "x-ms-client-principal": principal } : {}),
  json: async () => body,
});

/** Fake GitHub API holding one uploaded photo and its sidecar on every branch. */
function githubWithPhoto(files = [`src/images/${photoId}`, `src/images/${photoId}.json`]) {
  const fake = github();
  const base = fake.fetcher;
  fake.trees = [];
  fake.fetcher = async (url, options) => {
    const path = new URL(url).pathname.replace("/repos/owner/repo", "");
    if (path === "/git/trees/tree") {
      return Response.json({ tree: [{ path: "src", type: "tree", sha: "d" }, ...files.map((file) => ({ path: file, type: "blob", sha: "x" }))] });
    }
    if (path === "/git/trees") fake.trees.push(JSON.parse(options.body));
    return base(url, options);
  };
  return fake;
}

test("only a gallery administrator may remove photos, and only uploaded photo names are accepted", async () => {
  const fake = githubWithPhoto();
  const options = { environment: "production", env, fetcher: fake.fetcher };
  assert.equal((await galleryDelete(deleteRequest({ id: photoId }, null), context(), options)).status, 403);
  for (const id of ["../package.json", "fade-1.jpg", `${photoId}.json`, "", 42]) {
    assert.equal((await galleryDelete(deleteRequest({ id }), context(), options)).status, 400, String(id));
  }
  assert.equal((await galleryDelete({ headers: new Headers({ "x-ms-client-principal": admin }), json: async () => { throw new SyntaxError("bad"); } }, context(), options)).status, 400);
  assert.deepEqual(fake.calls, []);
});

test("removing a live photo deletes the image and its sidecar from main in one commit", async () => {
  const fake = githubWithPhoto();
  const response = await galleryDelete(deleteRequest({ id: photoId }), context(), { environment: "production", env, fetcher: fake.fetcher });
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.equal(response.jsonBody.branch, "main");
  assert.equal(fake.trees.length, 1);
  assert.deepEqual(fake.trees[0].tree, [
    { path: `src/images/${photoId}`, mode: "100644", type: "blob", sha: null },
    { path: `src/images/${photoId}.json`, mode: "100644", type: "blob", sha: null },
  ]);
  assert.ok(fake.calls.includes("PATCH /git/refs/heads/main"));
});

test("removing on a preview only changes the preview branch", async () => {
  const fake = githubWithPhoto();
  const response = await galleryDelete(deleteRequest({ id: photoId }), context(), { environment: "preview", env, fetcher: fake.fetcher });
  assert.equal(response.status, 200, JSON.stringify(response.jsonBody));
  assert.equal(response.jsonBody.branch, "gallery-preview-uploads");
  assert.ok(!fake.calls.includes("PATCH /git/refs/heads/main"));
});

test("a photo that is already gone is reported without committing, and GitHub failures are clear", async () => {
  const gone = githubWithPhoto([]);
  const response = await galleryDelete(deleteRequest({ id: photoId }), context(), { environment: "production", env, fetcher: gone.fetcher });
  assert.equal(response.status, 404);
  assert.deepEqual(gone.trees, []);
  const failing = async () => new Response("Bad credentials", { status: 401 });
  const failed = await galleryDelete(deleteRequest({ id: photoId }), context(), { environment: "production", env, fetcher: failing });
  assert.equal(failed.status, 502);
  const missing = await galleryDelete(deleteRequest({ id: photoId }), context(), { environment: "production", env: {}, fetcher: gone.fetcher });
  assert.equal(missing.status, 500);
});

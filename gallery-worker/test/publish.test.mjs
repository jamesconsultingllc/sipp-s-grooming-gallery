import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { prepareImage, commitImages, publishBlob } from "../src/publish.mjs";

const name = "f622fa81-1635-4a5f-8c27-7de8c208ef88.png";
const metadata = { alt: encodeURIComponent("Sipp's precision fade"), category: "Fades" };
const image = () => sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } }).png().toBuffer();
const sha = (data) => createHash("sha1").update(`blob ${data.length}\0`).update(data).digest("hex");
const config = { repository: "owner/repo", branch: "main", token: "test-token" };

test("valid image yields image and matching metadata; unsafe uploads are rejected", async () => {
  const bytes = await image();
  const files = await prepareImage(name, bytes, metadata);
  assert.equal(files[0].path, `src/images/${name}`);
  assert.deepEqual(JSON.parse(files[1].content), { alt: "Sipp's precision fade", category: "Fades" });
  await assert.rejects(prepareImage("../outside.png", bytes, metadata));
  await assert.rejects(prepareImage(name, Buffer.from("not an image"), metadata));
  await assert.rejects(prepareImage(name.replace(".png", ".jpg"), bytes, metadata));
  await assert.rejects(prepareImage(name, bytes, { ...metadata, category: "..%2Foutside" }));
  await assert.rejects(prepareImage(name, bytes, { ...metadata, category: "a".repeat(31) }));
  await assert.rejects(prepareImage(name, Buffer.alloc(10 * 1024 * 1024 + 1), metadata));
  const custom = await prepareImage(name, bytes, { ...metadata, category: "Kids%20%26%20Teens" });
  assert.equal(JSON.parse(custom[1].content).category, "Kids & Teens");
});

test("commits image and metadata atomically, retries branch races, and skips duplicate publication", async () => {
  const files = await prepareImage(name, await image(), metadata);
  const entries = files.map((file) => ({ path: file.path, sha: sha(file.content) }));
  let published = false;
  let refUpdates = 0;
  let createdTrees = 0;
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname.replace("/repos/owner/repo", "");
    const body = options.body ? JSON.parse(options.body) : undefined;
    let result;
    if (path === "/git/blobs") {
      result = { sha: sha(Buffer.from(body.content, "base64")) };
    } else if (path === "/git/ref/heads/main") {
      result = { object: { sha: published ? "published" : `head-${refUpdates}` } };
    } else if (path.startsWith("/git/commits/")) {
      result = { tree: { sha: "base-tree" } };
    } else if (path === "/git/trees/base-tree") {
      result = { tree: published ? entries : [] };
    } else if (path === "/git/trees") {
      assert.equal(body.base_tree, "base-tree");
      assert.equal(body.tree.length, 2);
      assert.deepEqual(body.tree.map(({ path }) => path), files.map(({ path }) => path));
      createdTrees++;
      result = { sha: "new-tree" };
    } else if (path === "/git/commits") {
      assert.deepEqual(body.parents, [`head-${refUpdates}`]);
      result = { sha: "published" };
    } else if (path === "/git/refs/heads/main") {
      assert.equal(body.force, false);
      refUpdates++;
      if (refUpdates === 1) return new Response("Branch advanced", { status: 422 });
      published = true;
      result = {};
    } else {
      assert.fail(`Unexpected GitHub request: ${path}`);
    }
    return Response.json(result);
  };
  assert.equal(await commitImages(files, config, fetcher), "published");
  assert.equal(refUpdates, 2);
  assert.equal(createdTrees, 2);
  assert.equal(await commitImages(files, config, fetcher), "published");
  assert.equal(refUpdates, 2);
});

test("blob is deleted conditionally only after successful publication", async () => {
  const bytes = await image();
  let deleted = false;
  let committed = false;
  const blob = {
    name,
    getProperties: async () => ({ contentLength: bytes.length, metadata, etag: '"version-1"' }),
    downloadToBuffer: async (_offset, _count, options) => {
      assert.equal(options.conditions.ifMatch, '"version-1"');
      return bytes;
    },
    deleteIfExists: async (options) => {
      assert.equal(committed, true);
      assert.equal(options.conditions.ifMatch, '"version-1"');
      deleted = true;
      return { succeeded: true };
    },
  };
  await assert.rejects(publishBlob(blob, config, { log() {} }, async () => { throw new Error("GitHub unavailable"); }));
  assert.equal(deleted, false);
  await publishBlob(blob, config, { log() {} }, async () => { committed = true; return "commit"; });
  assert.equal(deleted, true);
});

test("duplicate invocation after blob deletion does not fail or publish again", async () => {
  let warned = false;
  const blob = {
    name,
    getProperties: async () => { throw Object.assign(new Error("Blob not found"), { statusCode: 404 }); },
  };
  await publishBlob(blob, config, { warn: () => { warned = true; } }, async () => assert.fail("must not publish"));
  assert.equal(warned, true);
});

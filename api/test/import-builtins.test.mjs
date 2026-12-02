import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { addBuiltIns, loadSettings, readBuiltIns, shrink } from "../scripts/import-builtins.mjs";

test("reads every built-in photo from the site's list", async () => {
  const source = await readFile(new URL("../../src/lib/gallery-builtins.ts", import.meta.url), "utf8");
  const photos = readBuiltIns(source);
  assert.equal(photos.length, (source.match(/\{ id: "/g) ?? []).length);
  assert.deepEqual(photos[0], {
    id: "00000000-0000-4000-8000-000000000001", asset: "fade-1.jpg", alt: "Precision skin fade",
    categories: ["Fades"], uploadedAt: "2026-01-01T00:00:00Z",
  });
});

test("appends built-ins after uploads, skips ones already there and marks the import", () => {
  const uploaded = { id: "u", categories: ["fades", "Kids"] };
  const builtIn = (id) => ({ id, file: `photos/${id}.jpg`, alt: id, categories: ["Fades"] });
  const { manifest, added } = addBuiltIns({ version: 1, photos: [uploaded, builtIn("a")] }, [builtIn("a"), builtIn("b")]);
  assert.equal(added, 1);
  assert.equal(manifest.importedBuiltIns, true);
  assert.deepEqual(manifest.photos.map((photo) => photo.id), ["u", "a", "b"]);
  assert.deepEqual(manifest.photos[2].categories, ["fades"], "reuses the existing spelling");
});

test("shrinks large photos to a web size and strips metadata", async () => {
  const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#808080" } })
    .withMetadata({ exif: { IFD0: { Copyright: "secret" } } }).jpeg().toBuffer();
  const { content, width, height } = await shrink(big);
  assert.deepEqual([width, height], [2400, 1800]);
  assert.equal((await sharp(content).metadata()).exif, undefined);
});

test("reads local.settings.json saved with a byte-order mark and reports broken files", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "settings-"));
  const good = path.join(dir, "good.json"), bad = path.join(dir, "bad.json");
  await writeFile(good, '\uFEFF{ "Values": { "R2_BUCKET": "sipp-gallery" } }');
  await writeFile(bad, '{ "Values": { "R2_BUCKET": "sipp-gallery", } }');
  assert.equal((await loadSettings(good, {})).R2_BUCKET, "sipp-gallery");
  await assert.rejects(loadSettings(bad, {}), /isn't valid JSON/);
  assert.deepEqual(await loadSettings(path.join(dir, "missing.json"), { R2_BUCKET: "env" }), { R2_BUCKET: "env" });
});

test("a finished import never runs again, so removed built-ins stay removed", () => {
  const imported = { version: 1, importedBuiltIns: true, photos: [] };
  const { manifest, added } = addBuiltIns(imported, [{ id: "a", categories: ["Fades"] }]);
  assert.equal(added, 0);
  assert.deepEqual(manifest.photos, []);
});

import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  addPhoto, editPhoto, emptyManifest, normalizeCategories, processImage, removePhoto, renameCategory, replacePhotoFile,
} from "../src/gallery.mjs";

const photo = (id, categories, extra = {}) => ({ id, file: `photos/${id}.jpg`, alt: `Photo ${id}`, categories, width: 1, height: 1, uploadedAt: "t", ...extra });

test("categories are validated, de-duplicated ignoring case, and reuse existing spellings", () => {
  assert.deepEqual(normalizeCategories([" Kids   & Teens ", "kids & teens", "Fades"]), ["Kids & Teens", "Fades"]);
  assert.deepEqual(normalizeCategories(["beards"], ["Beards"]), ["Beards"]);
  for (const bad of [[], "Fades", ["../x"], ["a".repeat(31)], ["A", "B", "C", "D", "E", "F"], [42]]) {
    assert.throws(() => normalizeCategories(bad), undefined, JSON.stringify(bad));
  }
});

test("images are re-encoded without EXIF, rotated on request, and non-images are rejected", async () => {
  const jpeg = await sharp({ create: { width: 40, height: 20, channels: 3, background: "red" } })
    .withMetadata({ exif: { IFD0: { Copyright: "secret-location" } } }).jpeg().toBuffer();
  assert.ok((await sharp(jpeg).metadata()).exif, "fixture has EXIF");
  const processed = await processImage(jpeg);
  assert.equal(processed.type, "image/jpeg");
  assert.equal(processed.extension, "jpg");
  assert.equal((await sharp(processed.content).metadata()).exif, undefined);
  assert.deepEqual([processed.width, processed.height], [40, 20]);
  const turned = await processImage(jpeg, { rotate: 90 });
  assert.deepEqual([turned.width, turned.height], [20, 40]);
  const png = await processImage(await sharp({ create: { width: 4, height: 4, channels: 4, background: "#0000" } }).png().toBuffer());
  assert.equal(png.extension, "png");
  await assert.rejects(processImage(Buffer.from("not an image")), /readable/);
  await assert.rejects(processImage(Buffer.alloc(0)), /10 MB/);
  const gif = await sharp({ create: { width: 2, height: 2, channels: 3, background: "blue" } }).gif().toBuffer();
  await assert.rejects(processImage(gif), /JPEG, PNG, and WebP/);
});

test("gallery list changes: add newest first, edit, replace file, remove", () => {
  let list = addPhoto(emptyManifest(), photo("a", ["Fades"]));
  list = addPhoto(list, photo("b", ["fades", "Design"]));
  assert.deepEqual(list.photos.map((p) => p.id), ["b", "a"]);
  assert.deepEqual(list.photos[0].categories, ["Fades", "Design"], "reuses the existing spelling");
  assert.equal(addPhoto(list, photo("b", ["Fades"])), list, "adding the same id twice is a no-op");

  list = editPhoto(list, "a", { alt: "  New   text ", categories: ["Beards", "Kids"] }, "now");
  assert.deepEqual(list.photos[1], { ...photo("a", ["Beards", "Kids"]), alt: "New text", updatedAt: "now" });
  assert.throws(() => editPhoto(list, "zzz", { alt: "x", categories: ["Fades"] }), /isn't in the gallery/);
  assert.throws(() => editPhoto(list, "a", { alt: "", categories: ["Fades"] }), /description/);

  list = replacePhotoFile(list, "a", { file: "photos/a-2.jpg", width: 9, height: 8 }, "later");
  assert.equal(list.photos[1].file, "photos/a-2.jpg");
  const { manifest, photo: removed } = removePhoto(list, "b");
  assert.equal(removed.id, "b");
  assert.deepEqual(manifest.photos.map((p) => p.id), ["a"]);
  assert.throws(() => removePhoto(manifest, "b"), /isn't in the gallery/);
});

test("renaming a category updates every photo and merges into an existing category", () => {
  const list = { version: 1, photos: [photo("a", ["Kids Cuts", "Fades"]), photo("b", ["kids cuts"]), photo("c", ["Kids", "Kids Cuts"]), photo("d", ["Design"])] };
  const renamed = renameCategory(list, "Kids Cuts", "Children", "now");
  assert.equal(renamed.changed, 3);
  assert.deepEqual(renamed.manifest.photos.map((p) => p.categories), [["Children", "Fades"], ["Children"], ["Kids", "Children"], ["Design"]]);
  assert.equal(renamed.manifest.photos[3].updatedAt, undefined, "untouched photos keep their timestamps");

  const merged = renameCategory(list, "kids cuts", "KIDS");
  assert.equal(merged.category, "Kids", "uses the existing spelling");
  assert.deepEqual(merged.manifest.photos.map((p) => p.categories), [["Kids", "Fades"], ["Kids"], ["Kids"], ["Design"]]);

  assert.throws(() => renameCategory(list, "Nope", "X"), /No uploaded photos/);
  assert.throws(() => renameCategory(list, "Kids", "../bad"), /letters, numbers/);
});

test("the removed-ID list stays bounded", async () => {
  const { removePhotos } = await import("../src/gallery.mjs");
  let manifest = { version: 1, photos: [], removedIds: Array.from({ length: 500 }, (_, i) => `old-${i}`) };
  manifest = { ...manifest, photos: [{ id: "new", categories: ["Fades"] }] };
  const { manifest: next } = removePhotos(manifest, ["new"]);
  assert.equal(next.removedIds.length, 500);
  assert.equal(next.removedIds.at(-1), "new");
  assert.equal(next.removedIds[0], "old-1");
});

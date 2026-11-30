#!/usr/bin/env node
/**
 * One-time import of the photos built into the site (src/lib/gallery-builtins.ts) into R2, so they can be
 * edited and removed from /admin like uploaded photos.
 *
 *   node scripts/import-builtins.mjs preview      # then check the preview site
 *   node scripts/import-builtins.mjs production
 *
 * Reads R2_* settings from the environment or api/local.settings.json. Safe to re-run: photos already in
 * the list are skipped, and once an import has finished, reruns do nothing (so removed photos stay removed). Once done, the list is marked `importedBuiltIns: true` and the site stops showing
 * its built-in copies (so removing an imported photo in /admin really removes it).
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";
import { normalizeCategories, normalizeDescription, photoIdPattern } from "../src/gallery.mjs";
import { createR2, r2Config } from "../src/r2.mjs";

const MAX_SIDE = 2400;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function readBuiltIns(source) {
  const imports = new Map([...source.matchAll(/^import (\w+) from "@\/assets\/([\w.-]+)";$/gm)].map(([, name, file]) => [name, file]));
  const entries = [...source.matchAll(/\{ id: "([^"]+)", src: (\w+), file: "[^"]+", alt: "([^"]+)", categories: (\[[^\]]*\]),[^}]*uploadedAt: "([^"]+)" \}/g)];
  const photos = entries.map(([, id, src, alt, categories, uploadedAt]) => {
    const asset = imports.get(src);
    if (!asset || !photoIdPattern.test(id)) throw new Error(`Unexpected built-in photo entry for ${src}`);
    return { id, asset, alt: normalizeDescription(alt), categories: JSON.parse(categories), uploadedAt };
  });
  const declared = (source.match(/\{ id: "/g) ?? []).length;
  if (!photos.length || photos.length !== declared) throw new Error(`Read ${photos.length} of ${declared} built-in photos; the file format changed.`);
  return photos;
}

/** Same clean-up as uploads (EXIF orientation applied, metadata stripped), plus a web-friendly size. */
export async function shrink(buffer) {
  const { data, info } = await sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return { content: data, width: info.width, height: info.height };
}

/** Appends the built-ins after existing photos (keeping their original order) and marks the import done. */
export function addBuiltIns(manifest, photos) {
  // A finished import must never run again: the owner may have removed some of these photos since.
  if (manifest.importedBuiltIns) return { manifest, added: 0 };
  const known = new Set(manifest.photos.map((photo) => photo.id));
  const existing = manifest.photos.flatMap((photo) => photo.categories);
  const added = photos.filter((photo) => !known.has(photo.id)).map((photo) => ({
    ...photo,
    categories: normalizeCategories(photo.categories, existing),
  }));
  return { manifest: { ...manifest, importedBuiltIns: true, photos: [...manifest.photos, ...added] }, added: added.length };
}

export async function loadSettings(file = path.join(root, "api/local.settings.json"), env = process.env) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      console.log(`No ${file}; using environment variables.`);
      return env;
    }
    throw error;
  }
  let settings;
  try {
    settings = JSON.parse(text.replace(/^\uFEFF/, "")); // Windows editors may add a byte-order mark
  } catch (error) {
    throw new Error(`${file} isn't valid JSON: ${error.message}`);
  }
  if (!settings?.Values) throw new Error(`${file} needs the R2_* settings inside "Values": { ... }.`);
  return { ...settings.Values, ...env };
}

async function main() {
  const target = process.argv[2];
  if (target !== "preview" && target !== "production") {
    console.error("Usage: node scripts/import-builtins.mjs <preview|production>");
    process.exit(1);
  }
  const r2 = createR2(r2Config(await loadSettings()), target);
  const builtIns = readBuiltIns(await readFile(path.join(root, "src/lib/gallery-builtins.ts"), "utf8"));
  const { manifest } = await r2.readList();
  if (manifest.importedBuiltIns) {
    console.log(`The built-in photos were already imported into ${target}; nothing to do.`);
    return;
  }
  const present = new Set(manifest.photos.map((photo) => photo.id));

  const photos = [];
  for (const { asset, ...photo } of builtIns) {
    const file = `photos/${photo.id}.jpg`;
    if (present.has(photo.id)) {
      console.log(`skip  ${photo.alt} (already in the gallery)`);
      continue;
    }
    const { content, width, height } = await shrink(await readFile(path.join(root, "src/assets", asset)));
    try {
      await r2.putPhoto(file, content, "image/jpeg");
    } catch (error) {
      if (error.status !== 412) throw error; // 412: uploaded by an earlier, interrupted run
    }
    photos.push({ ...photo, file, width, height });
    console.log(`photo ${photo.alt} (${width}×${height}, ${Math.round(content.length / 1024)} KB)`);
  }

  const { added } = await r2.updateList((latest) => addBuiltIns(latest, photos));
  console.log(`Done: added ${added} photos to ${target}/gallery.json.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

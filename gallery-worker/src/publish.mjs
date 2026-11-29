import { createHash } from "node:crypto";
import sharp from "sharp";

const maxBytes = 10 * 1024 * 1024;
// Keep in sync with src/lib/gallery-uploads.ts and api/src/upload.mjs.
const categoryPattern = /^[A-Za-z0-9](?:[A-Za-z0-9 &'-]{0,28}[A-Za-z0-9])?$/;

export async function prepareImage(name, buffer, metadata) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/.test(name)) {
    throw new Error("Invalid gallery upload filename.");
  }
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > maxBytes) {
    throw new Error("Gallery image must be between 1 byte and 10 MB.");
  }
  const alt = decodeURIComponent(metadata?.alt ?? "").trim();
  const category = decodeURIComponent(metadata?.category ?? "").trim().replace(/\s+/g, " ");
  if (!alt || alt.length > 160 || !categoryPattern.test(category)) {
    throw new Error("Invalid gallery description or category.");
  }
  const format = name.endsWith(".jpg") ? "jpeg" : name.split(".").at(-1);
  const image = sharp(buffer, { limitInputPixels: 40_000_000, failOn: "warning" });
  const info = await image.metadata();
  if (info.format !== format || (info.pages ?? 1) > 1) {
    throw new Error("Only non-animated JPEG, PNG, and WebP images matching their extension are supported.");
  }
  // Decode and re-encode to validate the full image and strip private EXIF data.
  const content = await image.rotate().toFormat(format).toBuffer();
  if (content.length > maxBytes) throw new Error("Processed image exceeds 10 MB.");
  return [
    { path: `src/images/${name}`, content },
    { path: `src/images/${name}.json`, content: Buffer.from(`${JSON.stringify({ alt, category }, null, 2)}\n`) },
  ];
}

function gitBlobSha(content) {
  return createHash("sha1").update(`blob ${content.length}\0`).update(content).digest("hex");
}

const encodeBranch = (branch) => branch.split("/").map(encodeURIComponent).join("/");

/** Chooses the branch for an upload folder; preview uploads can never target the production branch. */
export function publishConfig(environment, env = process.env) {
  const repository = env.GALLERY_GITHUB_REPOSITORY;
  const token = env.GALLERY_GITHUB_TOKEN;
  const productionBranch = env.GALLERY_GITHUB_BRANCH;
  if (environment === "production") return { repository, token, branch: productionBranch };
  if (environment !== "preview") throw new Error(`Unknown gallery upload folder: ${environment}`);
  const branch = env.GALLERY_PREVIEW_BRANCH || "gallery-preview-uploads";
  if (!productionBranch || branch === productionBranch) {
    throw new Error("GALLERY_PREVIEW_BRANCH must differ from GALLERY_GITHUB_BRANCH, so test uploads never reach the live site.");
  }
  return { repository, token, branch, createFrom: productionBranch, label: "preview " };
}

export async function commitImages(files, { repository, branch, token, createFrom, label = "" }, fetcher = fetch) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? "") || !branch || !token) {
    throw new Error("Configure GALLERY_GITHUB_REPOSITORY, GALLERY_GITHUB_BRANCH, and GALLERY_GITHUB_TOKEN.");
  }
  const root = `https://api.github.com/repos/${repository}`;
  async function request(path, method = "GET", body) {
    const response = await fetcher(`${root}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      const error = new Error(`GitHub ${method} ${path} failed (${response.status}): ${await response.text()}`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }
  const entries = [];
  for (const file of files) {
    const blob = await request("/git/blobs", "POST", { content: file.content.toString("base64"), encoding: "base64" });
    if (blob.sha !== gitBlobSha(file.content)) throw new Error("GitHub returned an unexpected blob checksum.");
    entries.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    let ref;
    try {
      ref = await request(`/git/ref/heads/${encodeBranch(branch)}`);
    } catch (error) {
      if (error.status !== 404 || !createFrom) throw error;
      // The preview branch is created from the production branch on first use.
      const base = await request(`/git/ref/heads/${encodeBranch(createFrom)}`);
      try {
        await request("/git/refs", "POST", { ref: `refs/heads/${branch}`, sha: base.object.sha });
      } catch (createError) {
        if (createError.status !== 422) throw createError; // 422: another upload created it first
      }
      continue;
    }
    const head = await request(`/git/commits/${ref.object.sha}`);
    const tree = await request(`/git/trees/${head.tree.sha}?recursive=1`);
    if (tree.truncated) throw new Error("Repository tree is too large to verify gallery publication.");
    if (entries.every((entry) => tree.tree.some((existing) => existing.path === entry.path && existing.sha === entry.sha))) {
      return ref.object.sha;
    }
    for (const entry of entries) {
      if (tree.tree.some((existing) => existing.path === entry.path && existing.sha !== entry.sha)) {
        throw new Error(`Refusing to overwrite existing gallery file: ${entry.path}`);
      }
    }
    const nextTree = await request("/git/trees", "POST", { base_tree: head.tree.sha, tree: entries });
    const commit = await request("/git/commits", "POST", {
      message: `Add ${label}gallery photo ${files[0].path.split("/").at(-1)}`,
      tree: nextTree.sha,
      parents: [ref.object.sha],
    });
    try {
      await request(`/git/refs/heads/${encodeBranch(branch)}`, "PATCH", {
        sha: commit.sha, force: false,
      });
      return commit.sha;
    } catch (error) {
      if (![409, 422].includes(error.status) || attempt === 4) throw error;
      // Another upload or a developer push may have advanced the branch.
      await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
  throw new Error("Gallery publication retries exhausted.");
}

export async function publishBlob(blob, config, context, commit = commitImages) {
  let properties;
  try {
    properties = await blob.getProperties();
  } catch (error) {
    if (error.statusCode !== 404) throw error;
    context.warn(`Gallery blob ${blob.name} no longer exists; skipping duplicate or deleted upload.`);
    return;
  }
  if (!properties.contentLength || properties.contentLength > maxBytes) throw new Error("Invalid gallery blob size.");
  const buffer = await blob.downloadToBuffer(0, undefined, { conditions: { ifMatch: properties.etag } });
  // Blob names are "<folder>/<uuid>.<ext>"; the repository file uses only the final segment.
  const files = await prepareImage(blob.name.split("/").at(-1), buffer, properties.metadata);
  const sha = await commit(files, config);
  context.log(`Published gallery image ${blob.name} to ${config.branch} in commit ${sha}.`);
  const deletion = await blob.deleteIfExists({ conditions: { ifMatch: properties.etag } });
  if (!deletion.succeeded) context.log(`Gallery blob ${blob.name} was already removed after publication.`);
}

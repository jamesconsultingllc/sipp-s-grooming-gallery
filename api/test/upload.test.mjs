import test from "node:test";
import assert from "node:assert/strict";
import { deploymentEnvironment, galleryUpload, isAdmin, validateUpload, MAX_IMAGE_BYTES } from "../src/upload.mjs";

const valid = { contentType: "image/jpeg", size: 100, alt: " Skin fade ", category: "Fades" };

test("upload validation restricts formats, sizes, descriptions, and categories", () => {
  assert.deepEqual(validateUpload(valid), { extension: "jpg", alt: "Skin fade", category: "Fades" });
  assert.equal(validateUpload({ ...valid, category: "  Kids   & Teens " }).category, "Kids & Teens");
  for (const patch of [
    { contentType: "image/svg+xml" }, { contentType: "__proto__" }, { size: 0 },
    { size: MAX_IMAGE_BYTES + 1 }, { size: 1.5 }, { alt: "  " },
    { alt: "a".repeat(161) }, { category: "../outside" }, { category: "" },
    { category: "a".repeat(31) }, { category: "-Fades" }, { category: ["Fades"] },
  ]) {
    assert.throws(() => validateUpload({ ...valid, ...patch }));
  }
});

test("only a gallery administrator may request upload credentials", async () => {
  assert.equal(isAdmin(null), false);
  assert.equal(isAdmin("malformed"), false);
  assert.equal(isAdmin(Buffer.from(JSON.stringify({ userRoles: ["authenticated"] })).toString("base64")), false);
  assert.equal(isAdmin(Buffer.from(JSON.stringify({ userRoles: ["gallery_admin"] })).toString("base64")), true);
  const response = await galleryUpload({ headers: new Headers(), json: () => { throw new Error("must not read"); } }, {});
  assert.equal(response.status, 403);
});

test("administrator upload ticket is create-only, short-lived, and not cached", async () => {
  const original = process.env.GALLERY_STORAGE_CONNECTION_STRING;
  process.env.GALLERY_STORAGE_CONNECTION_STRING =
    `DefaultEndpointsProtocol=https;AccountName=testgallery;AccountKey=${Buffer.alloc(32, 1).toString("base64")};EndpointSuffix=core.windows.net`;
  try {
    const principal = Buffer.from(JSON.stringify({ userRoles: ["gallery_admin"] })).toString("base64");
    const response = await galleryUpload({
      headers: new Headers({ "x-ms-client-principal": principal }),
      json: async () => valid,
    }, { error: () => assert.fail("Unexpected API error") });
    assert.equal(response.status, 200);
    assert.equal(response.headers["Cache-Control"], "no-store");
    const url = new URL(response.jsonBody.uploadUrl);
    assert.equal(url.searchParams.get("sp"), "c");
    assert.equal(url.searchParams.get("spr"), "https");
    assert.ok(Date.parse(url.searchParams.get("se")) - Date.now() <= 5 * 60_000);
    assert.match(url.pathname, /^\/gallery-uploads\/preview\/[0-9a-f-]+\.jpg$/);
    assert.equal(response.jsonBody.environment, "preview");
    assert.equal(response.jsonBody.alt, "Skin fade");
  } finally {
    if (original === undefined) delete process.env.GALLERY_STORAGE_CONNECTION_STRING;
    else process.env.GALLERY_STORAGE_CONNECTION_STRING = original;
  }
});

test("only an explicit production marker publishes to the live folder", () => {
  assert.equal(deploymentEnvironment(() => '{"environment":"production"}'), "production");
  for (const content of ['{"environment":"preview"}', '{"environment":"Production"}', "{}", "not json"]) {
    assert.equal(deploymentEnvironment(() => content), "preview");
  }
  assert.equal(deploymentEnvironment(() => { throw new Error("ENOENT"); }), "preview");
});

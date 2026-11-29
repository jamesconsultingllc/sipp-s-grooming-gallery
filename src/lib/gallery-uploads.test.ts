import { afterEach, describe, expect, it, vi } from "vitest";
import {
  editGalleryImage, galleryCategoriesFor, maxImageBytes, maxOriginalBytes, removeGalleryImage, renameGalleryCategory,
  rotateGalleryImage, uploadGalleryBatch, uploadGalleryImage, type GalleryUploadItem,
} from "./gallery-uploads";

afterEach(() => vi.unstubAllGlobals());

const photo = { id: "p1", file: "photos/p1.jpg", alt: "Fade", categories: ["Fades"], width: 1, height: 1, uploadedAt: "t" };
const uploaded = () => Response.json({ photo, environment: "production" });
const shrunk = new Blob(["small"], { type: "image/jpeg" });
const prepare = vi.fn(async () => shrunk);
const file = (type = "image/jpeg") => new File(["photo"], "fade.jpg", { type });

describe("gallery uploads", () => {
  it("sends the shrunk photo with its description and categories", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(uploaded());
    vi.stubGlobal("fetch", fetcher);
    const result = await uploadGalleryImage(file("image/png"), " Precision fade ", ["Kids & Teens", "Fades"], prepare);
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe("/api/gallery-upload");
    expect(options).toMatchObject({
      method: "POST",
      body: shrunk,
      headers: {
        "Content-Type": "image/jpeg",
        "x-gallery-alt": "Precision%20fade",
        "x-gallery-categories": encodeURIComponent('["Kids & Teens","Fades"]'),
      },
    });
    expect(result.photo.id).toBe("p1");
  });

  it("rejects invalid input before sending anything", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(uploadGalleryImage(file("image/svg+xml"), "Photo", ["Fades"], prepare)).rejects.toThrow("JPEG");
    const huge = file();
    Object.defineProperty(huge, "size", { value: maxOriginalBytes + 1 });
    await expect(uploadGalleryImage(huge, "Photo", ["Fades"], prepare)).rejects.toThrow("50 MB");
    await expect(uploadGalleryImage(file(), " ", ["Fades"], prepare)).rejects.toThrow();
    for (const categories of [[], ["../outside"], ["a".repeat(31)], ["A", "B", "C", "D", "E", "F"]]) {
      await expect(uploadGalleryImage(file(), "Photo", categories, prepare)).rejects.toThrow();
    }
    await expect(uploadGalleryImage(file(), "Photo", ["Fades"], async () => { throw new Error("decode"); })).rejects.toThrow("couldn't be read");
    const stillLarge = new Blob(["x"], { type: "image/jpeg" });
    Object.defineProperty(stillLarge, "size", { value: maxImageBytes + 1 });
    await expect(uploadGalleryImage(file(), "Photo", ["Fades"], async () => stillLarge)).rejects.toThrow("10 MB");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reports expired sessions and server errors", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ error: "Only non-animated JPEG, PNG, and WebP images are supported." }, { status: 400 }))
      .mockResolvedValueOnce(new Response("gateway timeout", { status: 504 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(uploadGalleryImage(file(), "Photo", ["Fades"], prepare)).rejects.toThrow("Sign in again");
    await expect(uploadGalleryImage(file(), "Photo", ["Fades"], prepare)).rejects.toThrow("non-animated");
    await expect(uploadGalleryImage(file(), "Photo", ["Fades"], prepare)).rejects.toThrow("Uploading the photo failed");
  });

  it("edits, rotates, removes and renames through the API", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(uploaded())
      .mockResolvedValueOnce(uploaded())
      .mockResolvedValueOnce(Response.json({ id: "p1", environment: "production" }))
      .mockResolvedValueOnce(Response.json({ changed: 2, category: "Kids", environment: "production" }))
      .mockResolvedValueOnce(Response.json({ error: "That photo isn't in the gallery anymore." }, { status: 404 }));
    vi.stubGlobal("fetch", fetcher);
    await editGalleryImage("p1", " Lineup ", ["Beards", "Design"]);
    await rotateGalleryImage("p1", 90);
    await removeGalleryImage("p1");
    await expect(renameGalleryCategory("Kids Cuts", "Kids")).resolves.toEqual({ changed: 2, category: "Kids" });
    expect(fetcher.mock.calls.map(([url, options]) => [url, JSON.parse(options.body)])).toEqual([
      ["/api/gallery-edit", { id: "p1", alt: "Lineup", categories: ["Beards", "Design"] }],
      ["/api/gallery-rotate", { id: "p1", degrees: 90 }],
      ["/api/gallery-delete", { id: "p1" }],
      ["/api/gallery-rename-category", { from: "Kids Cuts", to: "Kids" }],
    ]);
    await expect(removeGalleryImage("p1")).rejects.toThrow("isn't in the gallery anymore");
    await expect(editGalleryImage("p1", "x", [])).rejects.toThrow();
  });

  it("lists built-in categories first, then every other category alphabetically", () => {
    expect(galleryCategoriesFor([{ categories: ["Kids", "fades"] }, { categories: ["Design", "Color"] }]))
      .toEqual(["Fades", "Beards", "Shop", "Sipp", "Design", "Color", "Kids"]);
  });

  it("tracks partial batch failures and retries only unsuccessful photos", async () => {
    const items: GalleryUploadItem[] = [
      { id: "done", file: file(), alt: "Already uploaded", categories: ["Fades"], status: "uploaded" },
      { id: "good", file: file(), alt: "Good", categories: ["Beards"], status: "pending" },
      { id: "bad", file: file(), alt: "Bad", categories: ["Fades", "Kids"], status: "pending" },
    ];
    let rejectBad = true;
    const upload = vi.fn(async (_file: File, alt: string) => {
      if (alt === "Bad" && rejectBad) throw new Error("Uploading the photo failed. Please try again.");
    });
    const onUpdate = (id: string, status: GalleryUploadItem["status"], error?: string) => {
      const item = items.find((entry) => entry.id === id)!;
      item.status = status;
      item.error = error;
    };
    await uploadGalleryBatch(items, onUpdate, upload);
    expect(items.map((item) => item.status)).toEqual(["uploaded", "uploaded", "failed"]);
    expect(upload).toHaveBeenCalledWith(items[2].file, "Bad", ["Fades", "Kids"]);
    upload.mockClear();
    rejectBad = false;
    await uploadGalleryBatch(items, onUpdate, upload);
    expect(items.every((item) => item.status === "uploaded")).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("uploads three photos at a time and queues the rest", async () => {
    const items: GalleryUploadItem[] = Array.from({ length: 4 }, (_, index) => ({
      id: `${index}`, file: file(), alt: `Photo ${index}`, categories: ["Fades"], status: "pending",
    }));
    const pending: (() => void)[] = [];
    const upload = vi.fn(() => new Promise<void>((resolve) => { pending.push(resolve); }));
    const updates = vi.fn();
    const batch = uploadGalleryBatch(items, updates, upload);
    expect(upload).toHaveBeenCalledTimes(3);
    pending[0]();
    await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(4));
    pending.slice(1).forEach((resolve) => resolve());
    await batch;
    expect(updates.mock.calls.filter(([, status]) => status === "uploaded")).toHaveLength(4);
  });
});

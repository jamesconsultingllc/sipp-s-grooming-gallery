import { afterEach, describe, expect, it, vi } from "vitest";
import {
  maxImageBytes, maxOriginalBytes, removeGalleryImage, uploadGalleryImage, uploadGalleryBatch, type GalleryUploadItem,
} from "./gallery-uploads";

afterEach(() => vi.unstubAllGlobals());

const published = (environment = "production") =>
  Response.json({ path: "src/images/abc.jpg", branch: "main", commit: "c1", environment });
const shrunk = new Blob(["small"], { type: "image/jpeg" });
const prepare = vi.fn(async () => shrunk);

describe("gallery image uploads", () => {
  const file = (type = "image/jpeg") => new File(["photo"], "fade.jpg", { type });

  it("sends the shrunk photo with its description and category to the API", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(published());
    vi.stubGlobal("fetch", fetcher);
    const original = file("image/png");
    const result = await uploadGalleryImage(original, " Precision fade ", "Kids & Teens", prepare);
    expect(prepare).toHaveBeenCalledWith(original);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe("/api/gallery-upload");
    expect(options).toMatchObject({
      method: "POST",
      body: shrunk,
      headers: {
        "Content-Type": "image/jpeg",
        "x-gallery-alt": "Precision%20fade",
        "x-gallery-category": "Kids%20%26%20Teens",
      },
    });
    expect(result).toEqual({ path: "src/images/abc.jpg", branch: "main", commit: "c1", environment: "production" });
  });

  it("rejects invalid input before sending anything", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(uploadGalleryImage(file("image/svg+xml"), "Photo", "Fades", prepare)).rejects.toThrow("JPEG");
    const huge = file();
    Object.defineProperty(huge, "size", { value: maxOriginalBytes + 1 });
    await expect(uploadGalleryImage(huge, "Photo", "Fades", prepare)).rejects.toThrow("50 MB");
    await expect(uploadGalleryImage(file(), " ", "Fades", prepare)).rejects.toThrow();
    for (const category of ["", "../outside", "-Fades", "a".repeat(31), "Kids/Cuts"]) {
      await expect(uploadGalleryImage(file(), "Photo", category, prepare)).rejects.toThrow();
    }
    await expect(uploadGalleryImage(file(), "Photo", "Fades", async () => { throw new Error("decode"); }))
      .rejects.toThrow("couldn't be read");
    const stillLarge = new Blob(["x"], { type: "image/jpeg" });
    Object.defineProperty(stillLarge, "size", { value: maxImageBytes + 1 });
    await expect(uploadGalleryImage(file(), "Photo", "Fades", async () => stillLarge)).rejects.toThrow("10 MB");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reports expired sessions, rejected photos and publishing failures", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ error: "Only non-animated JPEG, PNG, and WebP images are supported." }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ error: "Publishing the photo failed. Please try again." }, { status: 502 }))
      .mockResolvedValueOnce(new Response("gateway timeout", { status: 504 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(uploadGalleryImage(file(), "Photo", "Fades", prepare)).rejects.toThrow("Sign in again");
    await expect(uploadGalleryImage(file(), "Photo", "Fades", prepare)).rejects.toThrow("non-animated");
    await expect(uploadGalleryImage(file(), "Photo", "Fades", prepare)).rejects.toThrow("Publishing the photo failed");
    await expect(uploadGalleryImage(file(), "Photo", "Fades", prepare)).rejects.toThrow("Publishing the photo failed");
  });

  it("tracks partial batch failures and retries only unsuccessful photos", async () => {
    const items: GalleryUploadItem[] = [
      { id: "done", file: file(), alt: "Already uploaded", category: "Fades", status: "uploaded" },
      { id: "good", file: file(), alt: "Good", category: "Beards", status: "pending" },
      { id: "bad", file: file(), alt: "Bad", category: "Fades", status: "pending" },
    ];
    let rejectBad = true;
    const upload = vi.fn(async (_file: File, alt: string) => {
      if (alt === "Bad" && rejectBad) throw new Error("Publishing the photo failed. Please try again.");
    });
    const onUpdate = (id: string, status: GalleryUploadItem["status"], error?: string) => {
      const item = items.find((item) => item.id === id)!;
      item.status = status;
      item.error = error;
    };
    await uploadGalleryBatch(items, onUpdate, upload);
    expect(items.map((item) => item.status)).toEqual(["uploaded", "uploaded", "failed"]);
    expect(items[2].error).toContain("Publishing the photo failed");
    expect(upload).toHaveBeenCalledTimes(2);
    upload.mockClear();
    rejectBad = false;
    await uploadGalleryBatch(items, onUpdate, upload);
    expect(items.every((item) => item.status === "uploaded")).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("uploads three photos at a time and queues the rest", async () => {
    const items: GalleryUploadItem[] = Array.from({ length: 4 }, (_, index) => ({
      id: `${index}`, file: file(), alt: `Photo ${index}`, category: "Fades", status: "pending",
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

  it("asks the API to remove a photo and reports failures", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: "a.jpg", branch: "main", commit: "c2", environment: "production" }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ error: "That photo is already gone from main." }, { status: 404 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(removeGalleryImage("a.jpg")).resolves.toMatchObject({ id: "a.jpg", branch: "main" });
    expect(fetcher.mock.calls[0]).toEqual(["/api/gallery-delete", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "a.jpg" }),
    }]);
    await expect(removeGalleryImage("a.jpg")).rejects.toThrow("Sign in again");
    await expect(removeGalleryImage("a.jpg")).rejects.toThrow("already gone");
  });
});

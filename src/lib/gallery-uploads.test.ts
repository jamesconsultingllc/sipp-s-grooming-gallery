import { afterEach, describe, expect, it, vi } from "vitest";
import { maxImageBytes, uploadGalleryImage, uploadGalleryBatch, type GalleryUploadItem } from "./gallery-uploads";

afterEach(() => vi.unstubAllGlobals());

describe("gallery image uploads", () => {
  const file = () => new File(["photo"], "fade.jpg", { type: "image/jpeg" });
  it("uploads directly to storage with gallery metadata", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({
        uploadUrl: "https://gallery.blob.core.windows.net/gallery-uploads/photo.jpg?sig=test",
        blobName: "photo.jpg", alt: "Precision fade", category: "Fades",
      }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetcher);
    const photo = file();
    await uploadGalleryImage(photo, " Precision fade ", "Fades");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
      contentType: "image/jpeg", size: photo.size, alt: "Precision fade", category: "Fades",
    });
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      method: "PUT", body: photo,
      headers: { "x-ms-blob-type": "BlockBlob", "x-ms-meta-alt": "Precision%20fade", "x-ms-meta-category": "Fades" },
    });
  });

  it("rejects invalid files before requesting upload credentials", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(uploadGalleryImage(new File(["svg"], "image.svg", { type: "image/svg+xml" }), "Photo", "Fades")).rejects.toThrow("JPEG");
    const oversized = file();
    Object.defineProperty(oversized, "size", { value: maxImageBytes + 1 });
    await expect(uploadGalleryImage(oversized, "Photo", "Fades")).rejects.toThrow("10 MB");
    await expect(uploadGalleryImage(file(), " ", "Fades")).rejects.toThrow();
    for (const category of ["", "../outside", "-Fades", "a".repeat(31), "Kids/Cuts"]) {
      await expect(uploadGalleryImage(file(), "Photo", category)).rejects.toThrow();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sends a newly created category to storage URL-encoded", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({
        uploadUrl: "https://gallery.blob.core.windows.net/gallery-uploads/photo.jpg?sig=test",
        blobName: "photo.jpg", alt: "First cut", category: "Kids & Teens",
      }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetcher);
    await uploadGalleryImage(file(), "First cut", "Kids & Teens");
    expect(JSON.parse(fetcher.mock.calls[0][1].body).category).toBe("Kids & Teens");
    expect(fetcher.mock.calls[1][1].headers["x-ms-meta-category"]).toBe("Kids%20%26%20Teens");
  });

  it("surfaces expired sessions and storage failures rather than reporting success", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(uploadGalleryImage(file(), "Photo", "Fades")).rejects.toThrow("Sign in again");
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockResolvedValueOnce(Response.json({
      uploadUrl: "https://gallery.blob.core.windows.net/gallery-uploads/photo.jpg",
      blobName: "photo.jpg", alt: "Photo", category: "Fades",
    })).mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(uploadGalleryImage(file(), "Photo", "Fades")).rejects.toThrow("storage upload failed");
  });

  it("tracks partial batch failures and retries only unsuccessful photos", async () => {
    const items: GalleryUploadItem[] = [
      { id: "done", file: file(), alt: "Already uploaded", category: "Fades", status: "uploaded" },
      { id: "good", file: file(), alt: "Good", category: "Beards", status: "pending" },
      { id: "bad", file: file(), alt: "Bad", category: "Fades", status: "pending" },
    ];
    let rejectBad = true;
    const fetcher = vi.fn(async (url: string, options: RequestInit) => {
      if (url === "/api/gallery-upload") {
        const body = JSON.parse(options.body as string);
        return Response.json({
          uploadUrl: `https://gallery.blob.core.windows.net/${body.alt}`,
          blobName: body.alt, alt: body.alt, category: body.category,
        });
      }
      return new Response(null, { status: url.endsWith("/Bad") && rejectBad ? 500 : 201 });
    });
    vi.stubGlobal("fetch", fetcher);
    const onUpdate = (id: string, status: GalleryUploadItem["status"], error?: string) => {
      const item = items.find((item) => item.id === id)!;
      item.status = status;
      item.error = error;
    };
    await uploadGalleryBatch(items, onUpdate);
    expect(items.map((item) => item.status)).toEqual(["uploaded", "uploaded", "failed"]);
    expect(items[2].error).toContain("storage upload failed");
    expect(fetcher).toHaveBeenCalledTimes(4);
    fetcher.mockClear();
    rejectBad = false;
    await uploadGalleryBatch(items, onUpdate);
    expect(items.every((item) => item.status === "uploaded")).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("starts three photos concurrently and queues further transfers", async () => {
    const items: GalleryUploadItem[] = Array.from({ length: 4 }, (_, index) => ({
      id: `${index}`, file: file(), alt: `Photo ${index}`, category: "Fades", status: "pending",
    }));
    const tickets: { resolve: (response: Response) => void; alt: string }[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string, options: RequestInit) => {
      if (url !== "/api/gallery-upload") return Promise.resolve(new Response(null, { status: 201 }));
      const { alt } = JSON.parse(options.body as string);
      return new Promise<Response>((resolve) => { tickets.push({ resolve, alt }); });
    }));
    const updates = vi.fn();
    const batch = uploadGalleryBatch(items, updates);
    expect(tickets).toHaveLength(3);
    const release = (ticket: typeof tickets[number]) => ticket.resolve(Response.json({
      uploadUrl: "https://gallery.blob.core.windows.net/photo.jpg",
      blobName: "photo.jpg", alt: ticket.alt, category: "Fades",
    }));
    release(tickets[0]);
    await vi.waitFor(() => expect(tickets).toHaveLength(4));
    tickets.slice(1).forEach(release);
    await batch;
    expect(updates.mock.calls.filter(([, status]) => status === "uploaded")).toHaveLength(4);
  });
});

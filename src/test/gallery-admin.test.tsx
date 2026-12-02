import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { vi, beforeEach, test, expect } from "vitest";
import Admin from "@/pages/Admin";
import PublicGallery from "@/components/gallery/PublicGallery";
import App from "@/App";
import { galleryKey, getCategories } from "@/lib/gallery-photos";
import { makeThumbnail, prepareImage } from "@/lib/gallery-uploads";

const photo = { id: "11111111-1111-4111-8111-111111111111", file: "photos/a.jpg", alt: "Sharp fade", categories: ["Fades", "Kids"], width: 100, height: 100, uploadedAt: "2026-01-01T00:00:00Z" };
type Handler = (url: string, init?: RequestInit) => Response | undefined;
let handler: Handler;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  handler = () => undefined;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const custom = handler(String(url), init); if (custom) return custom;
    if (String(url).endsWith("/.auth/me")) return json({ clientPrincipal: { userRoles: ["gallery_admin"] } });
    if (String(url).endsWith("gallery.json")) return json({ version: 1, photos: [photo, { bad: true }] });
    return json({ error: "unexpected" }, 500);
  }));
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 2000, close: vi.fn() })));
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: "" })) as never;
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) { cb(new Blob(["x"], { type: "image/jpeg" })); };
  URL.createObjectURL = vi.fn(() => "blob:preview"); URL.revokeObjectURL = vi.fn();
});
const view = (ui: JSX.Element) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TooltipProvider><MemoryRouter>{ui}</MemoryRouter></TooltipProvider></QueryClientProvider>);
/** Browsers drop focus from a button once it's disabled; jsdom keeps it there, so tests do it by hand. */
const dropFocus = () => {
  const element = document.activeElement as HTMLElement | null;
  if (!element || element === document.body) return;
  const disabled = element.hasAttribute("disabled");
  element.removeAttribute("disabled"); element.blur(); if (disabled) element.setAttribute("disabled", "");
};
const calls = (path: string) => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith(path));

test("non-admins see sign in instead of tools", async () => {
  handler = url => url.endsWith("/.auth/me") ? json({ clientPrincipal: { userRoles: ["authenticated"] } }) : undefined;
  view(<Admin />);
  expect(await screen.findByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/.auth/login/aad?post_login_redirect_uri=/admin");
  expect(screen.queryByText("Upload photos")).not.toBeInTheDocument();
});

test("uploads a batch with a new category", async () => {
  handler = (url, init) => url.endsWith("gallery-upload") ? json({ photo: { ...photo, id: "22222222-2222-4222-8222-222222222222", categories: JSON.parse(decodeURIComponent((init?.headers as Record<string, string>)["x-gallery-categories"])) }, environment: "preview" }) : undefined;
  view(<Admin />);
  const input = await screen.findByLabelText("Choose photos to upload");
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(input, { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" }), new File(["b"], "two.jpg", { type: "image/jpeg" })] } });
  expect(screen.getByRole("button", { name: "Upload 2 photos" })).toBeDisabled();
  expect(screen.getByLabelText("Still needed for one.jpg")).toHaveTextContent("Add a description.Choose at least one category.");
  expect(screen.getByText(/2 photos still need details/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Description for one.jpg"), { target: { value: "First" } });
  fireEvent.change(screen.getByLabelText("New category for one.jpg"), { target: { value: "  kids  " } });
  fireEvent.click(screen.getByLabelText("Add category for one.jpg"));
  fireEvent.click(screen.getByLabelText("Fades for one.jpg"));
  fireEvent.change(screen.getByLabelText("Description for two.jpg"), { target: { value: "Second" } });
  fireEvent.click(screen.getByLabelText("Kids for two.jpg"));
  fireEvent.click(screen.getByRole("button", { name: "Upload 2 photos" }));
  expect(await screen.findByText("Uploaded 2 photos. They're now in Published photos below.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Description for one.jpg")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Upload/ })).not.toBeInTheDocument();
  const headers = calls("gallery-upload")[0][1]?.headers as Record<string, string>;
  expect(JSON.parse(decodeURIComponent(headers["x-gallery-categories"]))).toEqual(["Kids", "Fades"]);
});

test("limits each photo to five categories", async () => {
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(await screen.findByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" })] } });
  for (const c of ["Fades", "Beards", "Shop", "Sipp", "Design"]) fireEvent.click(screen.getByLabelText(`${c} for one.jpg`));
  expect(screen.getByLabelText("Kids for one.jpg")).toBeDisabled();
});

test("edits, rotates, removes after confirmation and renames", async () => {
  handler = (url, init) => {
    if (url.endsWith("gallery-edit")) return json({ photo: { ...photo, alt: "New fade" }, environment: "preview" });
    if (url.endsWith("gallery-rotate")) return json({ photo: { ...photo, file: "photos/b.jpg" }, environment: "preview" });
    if (url.endsWith("gallery-delete")) return json({ id: photo.id, environment: "preview" });
    if (url.endsWith("gallery-rename-category")) return json({ changed: 1, category: JSON.parse(String(init?.body)).to, environment: "preview" });
  };
  view(<Admin />);
  fireEvent.click(await screen.findByLabelText("Edit Sharp fade"));
  fireEvent.change(screen.getByLabelText("Description for Sharp fade"), { target: { value: "New fade" } });
  fireEvent.click(screen.getByLabelText("Save changes to Sharp fade"));
  expect(await screen.findByText("Saved")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Rotate Sharp fade left"));
  expect(await screen.findByText("Rotated")).toBeInTheDocument();
  expect(JSON.parse(String(calls("gallery-rotate")[0][1]?.body))).toMatchObject({ degrees: -90, file: "photos/a.jpg" });
  fireEvent.click(screen.getByLabelText("Remove Sharp fade"));
  expect(calls("gallery-delete")).toHaveLength(0);
  fireEvent.click(await screen.findByRole("button", { name: "Keep it" }));
  expect(calls("gallery-delete")).toHaveLength(0);
  fireEvent.click(screen.getByLabelText("Remove Sharp fade"));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove it" }));
  await waitFor(() => expect(calls("gallery-delete")).toHaveLength(1));
  fireEvent.change(screen.getByLabelText("Category to rename"), { target: { value: "Kids" } });
  fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "fades" } });
  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  expect(await screen.findByText("Renamed Kids to Fades on 1 photos.")).toBeInTheDocument();
});

test("shows API errors and expired sessions", async () => {
  handler = url => url.endsWith("gallery-edit") ? json({ error: "Photo no longer exists." }, 404) : url.endsWith("gallery-rotate") ? json({}, 401) : undefined;
  view(<Admin />);
  fireEvent.click(await screen.findByLabelText("Edit Sharp fade"));
  fireEvent.click(screen.getByLabelText("Save changes to Sharp fade"));
  expect(await screen.findByText("Photo no longer exists.")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Cancel changes to Sharp fade"));
  fireEvent.click(screen.getByLabelText("Rotate Sharp fade right"));
  expect(await screen.findByText("Your administrator session has expired. Sign in again.")).toBeInTheDocument();
});

test("public gallery filters by any category and falls back to built-ins", async () => {
  view(<PublicGallery />);
  fireEvent.click(await screen.findByRole("button", { name: "Kids" }));
  expect(screen.getByLabelText("View Sharp fade")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Beards" }));
  expect(screen.queryByLabelText("View Sharp fade")).not.toBeInTheDocument();
});

test("gallery shows built-in photos when the list fails", async () => {
  handler = url => url.endsWith("gallery.json") ? json({}, 500) : undefined;
  view(<PublicGallery />);
  expect(await screen.findByLabelText("View Precision skin fade")).toBeInTheDocument();
});

test("gallery shows built-in photos while the list is still loading", async () => {
  vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
  view(<PublicGallery />);
  expect(await screen.findByLabelText("View Precision skin fade")).toBeInTheDocument();
});

test("gallery shows built-in photos until they are imported", async () => {
  view(<PublicGallery />);
  expect(await screen.findByLabelText("View Precision skin fade")).toBeInTheDocument();
});

test("gallery hides built-in copies once they are imported into the list", async () => {
  handler = url => url.endsWith("gallery.json") ? json({ version: 1, importedBuiltIns: true, photos: [photo] }) : undefined;
  view(<PublicGallery />);
  expect(await screen.findByLabelText("View Sharp fade")).toBeInTheDocument();
  expect(screen.queryByLabelText("View Precision skin fade")).not.toBeInTheDocument();
});

test("orders built-in categories before others alphabetically", () => {
  expect(getCategories([{ categories: ["zebra", "Apple", "fades"] }])).toEqual(["Fades", "Beards", "Shop", "Sipp", "Design", "Apple", "zebra"]);
});

test("retries only failed photos and preserves server error messages", async () => {
  let attempts = 0;
  handler = (url, init) => {
    if (!url.endsWith("gallery-upload")) return;
    attempts++;
    const headers = init?.headers as Record<string, string>;
    return decodeURIComponent(headers["x-gallery-alt"]) === "Second" && attempts <= 2
      ? json({ error: "Please try this photo again." }, 400)
      : json({ photo, environment: "preview" });
  };
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" }), new File(["b"], "two.jpg", { type: "image/jpeg" })] } });
  for (const [name, description] of [["one.jpg", "First"], ["two.jpg", "Second"]]) {
    fireEvent.change(screen.getByLabelText(`Description for ${name}`), { target: { value: description } });
    fireEvent.click(screen.getByLabelText(`Fades for ${name}`));
  }
  fireEvent.click(screen.getByRole("button", { name: "Upload 2 photos" }));
  await screen.findByText("Please try this photo again.");
  expect(screen.getByText("Uploaded 1 photo. It's now in Published photos below.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Description for one.jpg")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Description for two.jpg")).toHaveValue("Second");
  await waitFor(() => expect(screen.getByRole("button", { name: "Retry failed uploads" })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Retry failed uploads" }));
  await waitFor(() => expect(screen.queryByLabelText("Description for two.jpg")).not.toBeInTheDocument());
  expect(screen.getByText("Uploaded 1 photo. It's now in Published photos below.")).toBeInTheDocument();
  expect(calls("gallery-upload")).toHaveLength(3);
  const headers = calls("gallery-upload")[2][1]?.headers as Record<string, string>;
  expect(decodeURIComponent(headers["x-gallery-alt"])).toBe("Second");
  const ids = calls("gallery-upload").map(([, init]) => (init?.headers as Record<string, string>)["x-gallery-upload-id"]);
  expect(ids[2]).toBe(ids.find((_, i) => decodeURIComponent((calls("gallery-upload")[i][1]?.headers as Record<string, string>)["x-gallery-alt"]) === "Second"));
  expect(new Set(ids).size).toBe(2);
  // Each attempt carries a higher revision, so the API keeps the retry's details if the first attempt lands late.
  const revisions = calls("gallery-upload").map(([, init]) => Number((init?.headers as Record<string, string>)["x-gallery-upload-revision"]));
  const first = ids.findIndex(id => id === ids[2]);
  expect(first).toBeLessThan(2);
  expect(revisions[2]).toBeGreaterThan(revisions[first]);
});

test.each([401, 403, 302])("expires the session for access response %s", async status => {
  handler = url => url.endsWith("/.auth/me") ? json({}, status) : undefined;
  view(<Admin />);
  expect(await screen.findByText("Your administrator session has expired. Sign in again.")).toBeInTheDocument();
  expect(screen.queryByText("Upload photos")).not.toBeInTheDocument();
});

test("null principal has no administrator tools", async () => {
  handler = url => url.endsWith("/.auth/me") ? json({ clientPrincipal: null }) : undefined;
  view(<Admin />);
  await screen.findByRole("link", { name: "Sign in" });
  expect(screen.queryByText("Upload photos")).not.toBeInTheDocument();
});

const second = { ...photo, id: "33333333-3333-4333-8333-333333333333", file: "photos/b.jpg", alt: "Beard trim", categories: ["Beards"] };
const twoPhotos = (extra: Handler = () => undefined): Handler => (url, init) => extra(url, init) ?? (url.endsWith("gallery.json") ? json({ version: 1, photos: [photo, second] }) : undefined);
const body = (path: string) => JSON.parse(String(calls(path)[0][1]?.body));

test("changes categories on several selected photos at once", async () => {
  handler = twoPhotos(url => url.endsWith("gallery-bulk-categories") ? json({ changed: 2, environment: "preview" }) : undefined);
  view(<Admin />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select Sharp fade" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select Beard trim" }));
  expect(screen.getByText("2 selected")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Change categories" }));
  fireEvent.click(await screen.findByLabelText("Design for selected photos"));
  fireEvent.click(screen.getByLabelText("Remove Kids from selected photos"));
  fireEvent.click(screen.getByRole("button", { name: "Apply to 2 photos" }));
  expect(await screen.findByText("Updated categories on 2 photos.")).toBeInTheDocument();
  expect(body("gallery-bulk-categories")).toEqual({ ids: [photo.id, second.id], add: ["Design"], remove: ["Kids"] });
});

test("won't leave a selected photo without categories", async () => {
  handler = twoPhotos();
  view(<Admin />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select Beard trim" }));
  fireEvent.click(screen.getByRole("button", { name: "Change categories" }));
  fireEvent.click(await screen.findByLabelText("Remove Beards from selected photos"));
  expect(screen.getByText(/1 photo would have no categories left/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Apply to 1 photo" })).toBeDisabled();
});

test("selects all shown photos and removes them after confirmation", async () => {
  handler = twoPhotos(url => url.endsWith("gallery-bulk-delete") ? json({ ids: [photo.id, second.id], environment: "preview" }) : undefined);
  view(<Admin />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select all 2 shown photos" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove 2" }));
  expect(calls("gallery-bulk-delete")).toHaveLength(0);
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove 2 photos" }));
  expect(await screen.findByText("Removed 2 photos from the gallery.")).toBeInTheDocument();
  expect(body("gallery-bulk-delete")).toEqual({ ids: [photo.id, second.id] });
});

test("adding a category clears it from the removal list", async () => {
  handler = twoPhotos(url => url.endsWith("gallery-bulk-categories") ? json({ changed: 1, environment: "preview" }) : undefined);
  view(<Admin />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select Sharp fade" }));
  fireEvent.click(screen.getByRole("button", { name: "Change categories" }));
  fireEvent.click(await screen.findByLabelText("Remove Kids from selected photos"));
  fireEvent.click(screen.getByLabelText("Kids for selected photos"));
  fireEvent.click(screen.getByLabelText("Design for selected photos"));
  expect(screen.getByLabelText("Remove Kids from selected photos")).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(screen.getByRole("button", { name: "Apply to 1 photo" }));
  await screen.findByText("Updated categories on 1 photo.");
  expect(body("gallery-bulk-categories")).toEqual({ ids: [photo.id], add: ["Kids", "Design"], remove: [] });
});

test("a bulk category change reports what the server changed, not just what was selected", async () => {
  // E.g. the category was renamed in another tab, so removing it changed nothing.
  handler = twoPhotos(url => url.endsWith("gallery-bulk-categories") ? json({ changed: 0, environment: "preview" }) : undefined);
  view(<Admin />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select Sharp fade" }));
  fireEvent.click(screen.getByRole("button", { name: "Change categories" }));
  fireEvent.click(await screen.findByLabelText("Remove Kids from selected photos"));
  fireEvent.click(screen.getByRole("button", { name: "Apply to 1 photo" }));
  expect(await screen.findAllByText(/No photos needed changes/)).not.toHaveLength(0);
  expect(screen.queryByText("Updated categories on 1 photo.")).not.toBeInTheDocument();
});

test("removed photos leave every view at once, even if the refresh after it fails", async () => {
  let removed = false;
  handler = twoPhotos(url => {
    if (url.endsWith("gallery.json") && removed) return json({ error: "The gallery could not be loaded." }, 500);
    if (url.endsWith("gallery-delete")) { removed = true; return json({ id: photo.id, environment: "preview" }); }
    if (url.endsWith("gallery-bulk-delete")) return json({ ids: [second.id], environment: "preview" });
  });
  view(<Admin />);
  fireEvent.click(await screen.findByLabelText("Remove Sharp fade"));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove it" }));
  await waitFor(() => expect(screen.queryByLabelText("Remove Sharp fade")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("checkbox", { name: `Select ${second.alt}` }));
  fireEvent.click(screen.getByRole("button", { name: /^Remove 1/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove 1 photo" }));
  await waitFor(() => expect(screen.queryByLabelText(`Remove ${second.alt}`)).not.toBeInTheDocument());
  expect(calls("gallery-delete")).toHaveLength(1);
  expect(calls("gallery-bulk-delete")).toHaveLength(1);
});

test("bulk tools stay disabled until the list has refreshed after a change", async () => {
  let release = () => {};
  let applied = false;
  handler = twoPhotos(url => {
    if (url.endsWith("gallery-bulk-categories")) { applied = true; return json({ changed: 1, environment: "preview" }); }
    return undefined;
  });
  const base = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (applied && String(url).endsWith("gallery.json")) await new Promise<void>(resolve => { release = resolve; });
    return base(url as string, init);
  });
  view(<Admin />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select Sharp fade" }));
  fireEvent.click(screen.getByRole("button", { name: "Change categories" }));
  fireEvent.click(screen.getByLabelText("Design for selected photos"));
  fireEvent.click(screen.getByRole("button", { name: "Apply to 1 photo" }));
  await waitFor(() => expect(applied).toBe(true));
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
  release();
  await screen.findByText("Updated categories on 1 photo.");
  expect(calls("gallery-bulk-categories")).toHaveLength(1);
});

test("a draft keeps showing a selected category that left the gallery's list, so it can be deselected", async () => {
  let list = [photo];
  handler = url => url.endsWith("gallery.json") ? json({ version: 1, photos: list }) : undefined;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><TooltipProvider><MemoryRouter><Admin /></MemoryRouter></TooltipProvider></QueryClientProvider>);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" })] } });
  fireEvent.click(screen.getByLabelText("Kids for one.jpg"));
  // Renamed elsewhere: no photo uses "Kids" any more.
  list = [{ ...photo, categories: ["Fades", "Children"] }];
  await client.refetchQueries({ queryKey: galleryKey });
  await screen.findByLabelText("Children for one.jpg");
  const kids = screen.getByLabelText("Kids for one.jpg");
  expect(kids).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(kids);
  expect(screen.queryByLabelText("Kids for one.jpg")).not.toBeInTheDocument();
});

test("a bulk removal that fails partway still drops the photos it removed and keeps the rest selected", async () => {
  const many = Array.from({ length: 101 }, (_, i) => ({ ...photo, id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, file: `photos/${i}.jpg`, alt: `Photo ${i}` }));
  let list = many;
  handler = (url, init) => {
    if (url.endsWith("gallery.json")) return json({ version: 1, photos: list });
    if (url.endsWith("gallery-bulk-delete")) {
      const { ids } = JSON.parse(String(init?.body)) as { ids: string[] };
      if (ids.length === 100) { list = list.filter(p => !ids.includes(p.id)); return json({ ids, environment: "preview" }); }
      return json({ error: "The photo storage didn't respond. Please try again." }, 502);
    }
  };
  view(<Admin />);
  fireEvent.click(await screen.findByLabelText("Select all 101 shown photos"));
  fireEvent.click(screen.getByRole("button", { name: /^Remove 101/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove 101 photos" }));
  expect(await screen.findByText("Removed 100 photos; the others weren't removed.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Edit Photo 0")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Edit Photo 100")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Selected photos" })).toHaveTextContent("1 selected");
});

test("removing the last photo in a locally added category resets the filter so the rest stay visible", async () => {
  const mohawk = { ...photo, id: "44444444-4444-4444-8444-444444444444", file: "photos/m.jpg", alt: "Mohawk cut", categories: ["Mohawk"] };
  let list = [photo, mohawk];
  handler = url => {
    if (url.endsWith("gallery.json")) return json({ version: 1, photos: list });
    if (url.endsWith("gallery-delete")) { list = [photo]; return json({ id: mohawk.id, environment: "preview" }); }
  };
  view(<Admin />);
  await screen.findByLabelText("Edit Mohawk cut");
  // Adding it in a draft keeps "Mohawk" in this session's category list even after no photo uses it.
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" })] } });
  fireEvent.change(screen.getByLabelText("New category for one.jpg"), { target: { value: "Mohawk" } });
  fireEvent.click(screen.getByLabelText("Add category for one.jpg"));
  fireEvent.change(screen.getByLabelText("Filter published photos by category"), { target: { value: "Mohawk" } });
  expect(screen.queryByLabelText("Edit Sharp fade")).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Remove Mohawk cut"));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove it" }));
  await waitFor(() => expect(screen.getByLabelText("Filter published photos by category")).toHaveValue("All"));
  expect(await screen.findByLabelText("Edit Sharp fade")).toBeInTheDocument();
});

test("upload previews put transparent areas on white, like the published photo", async () => {
  for (const make of [makeThumbnail, prepareImage]) {
    const calls: string[] = [];
    const context = { fillStyle: "", fillRect: vi.fn(() => calls.push(`fill ${context.fillStyle}`)), drawImage: vi.fn(() => calls.push("draw")) };
    HTMLCanvasElement.prototype.getContext = vi.fn(() => context) as never;
    await make(new File(["a"], "logo.png", { type: "image/png" }));
    expect(calls).toEqual(["fill white", "draw"]);
  }
});

test("a storage error loading the list is not treated as an expired session", async () => {
  handler = url => url.endsWith("gallery.json") ? new Response("Forbidden", { status: 403 }) : undefined;
  view(<Admin />);
  expect(await screen.findByText("The gallery could not be loaded. Please try again.")).toBeInTheDocument();
  expect(screen.queryByText("Your administrator session has expired. Sign in again.")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Choose photos to upload")).toBeInTheDocument();
});

test('"All" can\'t be used as a category name', async () => {
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" })] } });
  fireEvent.change(screen.getByLabelText("New category for one.jpg"), { target: { value: "all" } });
  fireEvent.click(screen.getByLabelText("Add category for one.jpg"));
  expect(screen.getByText(/"All" is reserved/)).toBeInTheDocument();
});

test("a failed refresh after the import doesn't show built-in photos twice", async () => {
  const imported = { ...photo, id: "00000000-0000-4000-8000-000000000001", alt: "Precision skin fade", categories: ["Fades"] };
  let fail = false;
  handler = url => url.endsWith("gallery.json") ? (fail ? json({}, 500) : json({ version: 1, importedBuiltIns: true, photos: [imported] })) : undefined;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><PublicGallery /></MemoryRouter></QueryClientProvider>);
  await screen.findByLabelText("View Precision skin fade");
  fail = true;
  await client.refetchQueries();
  await waitFor(() => expect(client.getQueryState(["gallery-photos", "preview"])?.status).toBe("error"));
  expect(await screen.findAllByLabelText("View Precision skin fade")).toHaveLength(1);
  expect(screen.getByLabelText("View High taper fade")).toBeInTheDocument();
});

test("renaming can fix just the capitalization of a category", async () => {
  handler = (url, init) => url.endsWith("gallery-rename-category") ? json({ changed: 1, category: JSON.parse(String(init?.body)).to, environment: "preview" }) : undefined;
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Category to rename"), { target: { value: "Kids" } });
  fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "KIDS" } });
  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  expect(await screen.findByText("Renamed Kids to KIDS on 1 photos.")).toBeInTheDocument();
  expect(JSON.parse(String(calls("gallery-rename-category")[0][1]?.body))).toEqual({ from: "Kids", to: "KIDS" });
});

test("upload previews use a small thumbnail instead of the full original", async () => {
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" })] } });
  expect(screen.getByLabelText("Preparing preview of one.jpg")).toBeInTheDocument();
  expect(await screen.findByRole("img", { name: "one.jpg" })).toHaveAttribute("src", "blob:preview");
  expect(createImageBitmap).toHaveBeenCalledWith(expect.any(File), expect.objectContaining({ resizeWidth: 480 }));
  const previewSource = vi.mocked(URL.createObjectURL).mock.calls[0][0];
  expect(previewSource).not.toBeInstanceOf(File);
});

test("the edit sends the details it started from", async () => {
  handler = url => url.endsWith("gallery-edit") ? json({ photo: { ...photo, alt: "New fade" }, environment: "preview" }) : undefined;
  view(<Admin />);
  fireEvent.click(await screen.findByLabelText("Edit Sharp fade"));
  fireEvent.change(screen.getByLabelText("Description for Sharp fade"), { target: { value: "New fade" } });
  fireEvent.click(screen.getByLabelText("Save changes to Sharp fade"));
  await screen.findByText("Saved");
  expect(JSON.parse(String(calls("gallery-edit")[0][1]?.body)).previous).toEqual({ alt: "Sharp fade", categories: ["Fades", "Kids"] });
});

test("a renamed category keeps its filter under the new name", async () => {
  let list = [photo, second];
  handler = (url, init) => {
    if (url.endsWith("gallery.json")) return json({ version: 1, photos: list });
    if (url.endsWith("gallery-rename-category")) { list = list.map(p => ({ ...p, categories: p.categories.map(c => c === "Kids" ? "Children" : c) })); return json({ changed: 1, category: JSON.parse(String(init?.body)).to, environment: "preview" }); }
  };
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Filter published photos by category"), { target: { value: "Kids" } });
  expect(screen.queryByLabelText("Edit Beard trim")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Category to rename"), { target: { value: "Kids" } });
  fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Children" } });
  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  // The filter follows the category to its new name.
  await waitFor(() => expect(screen.getByLabelText("Filter published photos by category")).toHaveValue("Children"));
  expect(await screen.findByLabelText("Edit Sharp fade")).toBeInTheDocument();
  expect(screen.queryByLabelText("Edit Beard trim")).not.toBeInTheDocument();
});

test("thumbnails are made one at a time even when photos are added twice", async () => {
  let active = 0, peak = 0;
  vi.stubGlobal("createImageBitmap", vi.fn(async () => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, 20)); active--; return { width: 480, height: 360, close: vi.fn() }; }));
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  const input = screen.getByLabelText("Choose photos to upload");
  fireEvent.change(input, { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" }), new File(["b"], "two.jpg", { type: "image/jpeg" })] } });
  fireEvent.change(input, { target: { files: [new File(["c"], "three.jpg", { type: "image/jpeg" })] } });
  await screen.findByRole("img", { name: "three.jpg" });
  expect(peak).toBe(1);
});

test("the public filter follows a category's new capitalization", async () => {
  let list = [photo];
  handler = url => url.endsWith("gallery.json") ? json({ version: 1, photos: list }) : undefined;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><PublicGallery /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Kids" }));
  list = [{ ...photo, categories: ["Fades", "KIDS"] }];
  await client.refetchQueries();
  expect(await screen.findByRole("button", { name: "KIDS" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("View Sharp fade")).toBeInTheDocument();
});

test("a failed change still refreshes the list, in case it was saved", async () => {
  handler = url => url.endsWith("gallery-rotate") ? json({ error: "The photo storage didn't respond. Please try again." }, 502) : undefined;
  view(<Admin />);
  fireEvent.click(await screen.findByLabelText("Rotate Sharp fade left"));
  await screen.findByText("The photo storage didn't respond. Please try again.");
  await waitFor(() => expect(calls("gallery.json").length).toBeGreaterThan(1));
});

test("only the exact /admin path renders the admin page", async () => {
  // Case and percent-encoded variants would reach the page outside Azure's /admin route rule.
  for (const path of ["/ADMIN", "/%61dmin", "/adm%69n", "/admin%2F"]) {
    window.history.pushState({}, "", path);
    const { unmount } = render(<App />);
    expect(await screen.findByRole("heading", { name: "404" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Gallery Admin" })).not.toBeInTheDocument();
    unmount();
  }
  for (const path of ["/admin", "/admin/"]) {
    window.history.pushState({}, "", path);
    const { unmount } = render(<App />);
    expect(await screen.findByRole("heading", { name: "Gallery Admin" })).toBeInTheDocument();
    unmount();
  }
  window.history.pushState({}, "", "/");
});

test("an open photo closes if it's removed and shows updates while open", async () => {
  let list = [photo];
  handler = url => url.endsWith("gallery.json") ? json({ version: 1, photos: list }) : undefined;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><PublicGallery /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByLabelText("View Sharp fade"));
  expect(await screen.findByRole("dialog")).toHaveTextContent("Sharp fade");
  list = [{ ...photo, alt: "Sharp fade, updated" }];
  await client.refetchQueries();
  expect(await screen.findByRole("dialog")).toHaveTextContent("Sharp fade, updated");
  list = [];
  await client.refetchQueries();
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  // Its tile is gone too, so keyboard focus goes to the gallery rather than being lost.
  await waitFor(() => expect(screen.getByRole("group", { name: "Gallery photos" })).toHaveFocus());
});

test("keyboard focus follows the editor, comes back after a change, and lands on the list after a removal", async () => {
  handler = url => {
    if (url.endsWith("gallery-rotate")) return json({ photo: { ...photo, file: "photos/b.jpg" }, environment: "preview" });
    if (url.endsWith("gallery-delete")) return json({ id: photo.id, environment: "preview" });
  };
  view(<Admin />);
  const edit = await screen.findByLabelText("Edit Sharp fade");
  fireEvent.click(edit);
  expect(screen.getByLabelText("Description for Sharp fade")).toHaveFocus();
  fireEvent.click(screen.getByLabelText("Cancel changes to Sharp fade"));
  expect(screen.getByLabelText("Edit Sharp fade")).toHaveFocus();
  const rotate = screen.getByLabelText("Rotate Sharp fade right");
  rotate.focus();
  fireEvent.click(rotate);
  dropFocus();
  expect(await screen.findByText("Rotated")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText("Rotate Sharp fade right")).toHaveFocus());
  fireEvent.click(screen.getByLabelText("Remove Sharp fade"));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove it" }));
  await waitFor(() => expect(screen.getByRole("heading", { name: /Published photos/ })).toHaveFocus());
});

test("a photo being edited stays open when a refresh would filter it out", async () => {
  const other = { ...photo, id: "33333333-3333-4333-8333-333333333333", file: "photos/c.jpg", alt: "Kids cut", categories: ["Kids"] };
  let list = [photo, other];
  handler = url => url.endsWith("gallery.json") ? json({ version: 1, photos: list }) : undefined;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><TooltipProvider><MemoryRouter><Admin /></MemoryRouter></TooltipProvider></QueryClientProvider>);
  fireEvent.change(await screen.findByLabelText("Filter published photos by category"), { target: { value: "Kids" } });
  fireEvent.click(await screen.findByLabelText("Edit Sharp fade"));
  fireEvent.change(screen.getByLabelText("Description for Sharp fade"), { target: { value: "Unsaved text" } });
  // Changed elsewhere so it no longer matches the Kids filter.
  list = [{ ...photo, categories: ["Fades", "Beards"] }, other];
  await client.refetchQueries({ queryKey: galleryKey });
  await waitFor(() => expect(screen.getByLabelText("Filter published photos by category")).toHaveValue("Kids"));
  expect(screen.getByLabelText("Description for Sharp fade")).toHaveValue("Unsaved text");
  fireEvent.click(screen.getByLabelText("Cancel changes to Sharp fade"));
  await waitFor(() => expect(screen.queryByLabelText("Edit Sharp fade")).not.toBeInTheDocument());
});

test("a failed refresh keeps the list and any open editor, with the error above it", async () => {
  let failing = false;
  handler = url => url.endsWith("gallery.json") && failing ? json({ error: "The gallery could not be loaded." }, 500) : undefined;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><TooltipProvider><MemoryRouter><Admin /></MemoryRouter></TooltipProvider></QueryClientProvider>);
  fireEvent.click(await screen.findByLabelText("Edit Sharp fade"));
  fireEvent.change(screen.getByLabelText("Description for Sharp fade"), { target: { value: "Unsaved text" } });
  failing = true;
  await client.refetchQueries({ queryKey: galleryKey });
  expect(await screen.findByText("The gallery could not be loaded.")).toBeInTheDocument();
  expect(screen.getByLabelText("Description for Sharp fade")).toHaveValue("Unsaved text");
});

test("keyboard focus moves to the list when the selection bar closes", async () => {
  handler = url => url.endsWith("gallery-bulk-delete") ? json({ ids: [photo.id], environment: "preview" }) : undefined;
  view(<Admin />);
  fireEvent.click(await screen.findByLabelText("Select Sharp fade"));
  // Loading the page doesn't move focus; only closing a bar that was shown does.
  expect(screen.getByRole("heading", { name: /Published photos/ })).not.toHaveFocus();
  const clear = screen.getByRole("button", { name: "Clear selection" });
  clear.focus();
  fireEvent.click(clear);
  await waitFor(() => expect(screen.getByRole("heading", { name: /Published photos/ })).toHaveFocus());
  fireEvent.click(screen.getByLabelText("Select Sharp fade"));
  fireEvent.click(screen.getByRole("button", { name: /^Remove 1/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove 1 photo" }));
  await waitFor(() => expect(calls("gallery-bulk-delete")).toHaveLength(1));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Selected photos" })).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole("heading", { name: /Published photos/ })).toHaveFocus());
});

test("a photo removed while uploading can be published again with Retry", async () => {
  let attempts = 0;
  handler = (url, init) => {
    if (!url.endsWith("gallery-upload")) return undefined;
    if (++attempts === 1) return json({ error: "This photo was removed from the gallery while it was uploading. Add it again to republish it." }, 410);
    return json({ photo: { ...photo, id: (init?.headers as Record<string, string>)["x-gallery-upload-id"] }, environment: "preview" });
  };
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" })] } });
  fireEvent.change(screen.getByLabelText("Description for one.jpg"), { target: { value: "First" } });
  fireEvent.click(screen.getByLabelText("Fades for one.jpg"));
  fireEvent.click(screen.getByRole("button", { name: "Upload 1 photo" }));
  expect(await screen.findByText(/Retry to publish it again/)).toBeInTheDocument();
  const retry = await screen.findByRole("button", { name: "Retry failed uploads" });
  await waitFor(() => expect(retry).not.toBeDisabled());
  fireEvent.click(retry);
  expect(await screen.findByText("Uploaded 1 photo. It's now in Published photos below.")).toBeInTheDocument();
  const ids = calls("gallery-upload").map(([, init]) => (init?.headers as Record<string, string>)["x-gallery-upload-id"]);
  expect(ids).toHaveLength(2);
  expect(ids[1]).not.toBe(ids[0]);
});

test("keyboard focus comes back after uploads, renames and a failed bulk removal", async () => {
  handler = (url, init) => {
    if (url.endsWith("gallery-upload")) return json({ photo: { ...photo, id: (init?.headers as Record<string, string>)["x-gallery-upload-id"] }, environment: "preview" });
    if (url.endsWith("gallery-rename-category")) return json({ changed: 1, category: "Children", environment: "preview" });
    if (url.endsWith("gallery-bulk-delete")) return json({ error: "The photo storage didn't respond. Please try again." }, 502);
  };
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  expect(document.body).toHaveFocus(); // loading the page moves nothing
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" })] } });
  fireEvent.change(screen.getByLabelText("Description for one.jpg"), { target: { value: "First" } });
  fireEvent.click(screen.getByLabelText("Fades for one.jpg"));
  const upload = screen.getByRole("button", { name: "Upload 1 photo" });
  upload.focus(); fireEvent.click(upload); dropFocus();
  await screen.findByText("Uploaded 1 photo. It's now in Published photos below.");
  await waitFor(() => expect(screen.getByRole("button", { name: "Choose photos" })).toHaveFocus());

  fireEvent.change(screen.getByLabelText("Category to rename"), { target: { value: "Kids" } });
  fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Children" } });
  const rename = screen.getByRole("button", { name: "Rename" });
  rename.focus(); fireEvent.click(rename); dropFocus();
  await screen.findByText(/Renamed Kids to Children/);
  await waitFor(() => expect(screen.getByLabelText("Category to rename")).toHaveFocus());

  fireEvent.click(screen.getByLabelText("Select Sharp fade"));
  const remove = screen.getByRole("button", { name: /^Remove 1/ });
  remove.focus(); fireEvent.click(remove);
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove 1 photo" }));
  dropFocus();
  expect(await screen.findByText("The photo storage didn't respond. Please try again.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: /^Remove 1/ })).toHaveFocus());
});

test("closing or cancelling a dialog returns focus to the button that opened it, even if the click didn't focus it", async () => {
  // fireEvent.click doesn't focus the button, like a mouse click in Safari.
  const { unmount } = view(<PublicGallery />);
  fireEvent.click(await screen.findByLabelText("View Sharp fade"));
  await screen.findByRole("dialog");
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.getByLabelText("View Sharp fade")).toHaveFocus());
  unmount();

  view(<Admin />);
  fireEvent.click(await screen.findByLabelText("Remove Sharp fade"));
  fireEvent.click(await screen.findByRole("button", { name: "Keep it" }));
  await waitFor(() => expect(screen.getByLabelText("Remove Sharp fade")).toHaveFocus());
  fireEvent.click(screen.getByLabelText("Select Sharp fade"));
  fireEvent.click(screen.getByRole("button", { name: "Change categories" }));
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Change categories" })).toHaveFocus());
  fireEvent.click(screen.getByRole("button", { name: /^Remove 1/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Keep them" }));
  await waitFor(() => expect(screen.getByRole("button", { name: /^Remove 1/ })).toHaveFocus());
});

test("keyboard focus moves to the list when its card or the selection bar leaves the page", async () => {
  const other = { ...photo, id: "33333333-3333-4333-8333-333333333333", file: "photos/c.jpg", alt: "Kids cut", categories: ["Kids"] };
  let list = [photo, other];
  handler = (url, init) => {
    if (url.endsWith("gallery.json")) return json({ version: 1, photos: list });
    if (url.endsWith("gallery-edit")) {
      const body = JSON.parse(String(init?.body));
      list = list.map(p => p.id === body.id ? { ...p, alt: body.alt, categories: body.categories } : p);
      return json({ photo: list.find(p => p.id === body.id), environment: "preview" });
    }
    if (url.endsWith("gallery-bulk-delete")) { list = []; return json({ ids: [photo.id, other.id], environment: "preview" }); }
  };
  view(<Admin />);
  fireEvent.change(await screen.findByLabelText("Filter published photos by category"), { target: { value: "Kids" } });
  fireEvent.click(await screen.findByLabelText("Edit Sharp fade"));
  fireEvent.click(screen.getByLabelText("Kids for Sharp fade")); // no longer matches the Kids filter once saved
  const save = screen.getByLabelText("Save changes to Sharp fade");
  save.focus(); fireEvent.click(save);
  await waitFor(() => expect(screen.queryByLabelText("Edit Sharp fade")).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole("heading", { name: /Published photos/ })).toHaveFocus());

  fireEvent.change(screen.getByLabelText("Filter published photos by category"), { target: { value: "All" } });
  fireEvent.click(await screen.findByLabelText("Select all 2 shown photos"));
  fireEvent.click(screen.getByRole("button", { name: /^Remove 2/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, remove 2 photos" }));
  dropFocus();
  expect(await screen.findByText("No uploaded photos yet.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("heading", { name: /Published photos/ })).toHaveFocus());
});

test("an expired session shows a notice above the tools instead of discarding work in progress", async () => {
  let signedIn = true;
  handler = url => {
    if (url.endsWith("/.auth/me")) return json({ clientPrincipal: signedIn ? { userRoles: ["gallery_admin"] } : null });
    if (url.endsWith("gallery-rotate")) return json({}, 401);
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><TooltipProvider><MemoryRouter><Admin /></MemoryRouter></TooltipProvider></QueryClientProvider>);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["a"], "one.jpg", { type: "image/jpeg" })] } });
  fireEvent.change(screen.getByLabelText("Description for one.jpg"), { target: { value: "Typed before expiry" } });
  fireEvent.click(screen.getByLabelText("Rotate Sharp fade right"));
  expect(await screen.findByRole("link", { name: "Sign in (opens a new tab)" })).toHaveAttribute("target", "_blank");
  expect(screen.getByLabelText("Description for one.jpg")).toHaveValue("Typed before expiry");
  // Returning to the tab re-checks access; a lapsed session keeps the tools and the notice.
  signedIn = false;
  await client.refetchQueries({ queryKey: ["gallery-admin-access"] });
  expect(screen.getByLabelText("Description for one.jpg")).toHaveValue("Typed before expiry");
  expect(screen.getByRole("link", { name: "Sign in (opens a new tab)" })).toBeInTheDocument();
  // After signing in again from the new tab, the next check clears the notice.
  signedIn = true;
  await client.refetchQueries({ queryKey: ["gallery-admin-access"] });
  await waitFor(() => expect(screen.queryByRole("link", { name: "Sign in (opens a new tab)" })).not.toBeInTheDocument());
  expect(screen.getByLabelText("Description for one.jpg")).toHaveValue("Typed before expiry");
});

test("photos removed elsewhere leave the selection", async () => {
  let list = [photo, second];
  handler = url => url.endsWith("gallery.json") ? json({ version: 1, photos: list }) : undefined;
  view(<Admin />);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Select all 2 shown photos" }));
  expect(screen.getByText("2 selected")).toBeInTheDocument();
  list = [photo];
  fireEvent.click(screen.getByLabelText("Refresh published photos"));
  expect(await screen.findByText("1 selected")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Remove 1" })).toBeInTheDocument();
});

test("a filter whose category is no longer used falls back to All", async () => {
  let list = [photo, second];
  handler = url => url.endsWith("gallery.json") ? json({ version: 1, photos: list }) : undefined;
  view(<Admin />);
  await screen.findByLabelText("Edit Sharp fade");
  fireEvent.change(screen.getByLabelText("Filter published photos by category"), { target: { value: "Kids" } });
  list = [{ ...photo, categories: ["Fades"] }, second];
  fireEvent.click(screen.getByLabelText("Refresh published photos"));
  expect(await screen.findByLabelText("Edit Beard trim")).toBeInTheDocument();
  expect(screen.getByLabelText("Filter published photos by category")).toHaveValue("All");
});

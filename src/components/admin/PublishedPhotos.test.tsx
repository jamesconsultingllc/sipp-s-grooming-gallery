import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import PublishedPhotos, { type PhotoActions } from "./PublishedPhotos";
import { renderWithProviders } from "@/test/render";
import type { GalleryPhoto } from "@/lib/gallery-photos";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const photo = (id: string, alt: string, categories: string[]): GalleryPhoto =>
  ({ id, file: `photos/${id}.jpg`, src: `/${id}.jpg`, alt, categories, width: 1, height: 1, uploadedAt: "t" });
const photos = [photo("a", "Skin fade", ["Fades", "Kids Cuts"]), photo("b", "Beard trim", ["Beards"])];
const actions = (): PhotoActions => ({
  edit: vi.fn().mockResolvedValue(undefined),
  rotate: vi.fn().mockResolvedValue(undefined),
  remove: vi.fn().mockResolvedValue(undefined),
  renameCategory: vi.fn().mockResolvedValue({ changed: 1, category: "Kids" }),
});
const setup = (overrides: Partial<PhotoActions> = {}) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
  const all = { ...actions(), ...overrides };
  renderWithProviders(<PublishedPhotos photos={photos} actions={all} />);
  return all;
};

it("edits a photo's description and categories", async () => {
  const all = setup();
  fireEvent.click(screen.getByRole("button", { name: "Edit Skin fade" }));
  fireEvent.change(screen.getByLabelText("Description for Skin fade"), { target: { value: "Low taper" } });
  const picker = screen.getByRole("group", { name: "Categories for Skin fade" });
  fireEvent.click(within(picker).getByRole("button", { name: "Kids Cuts" }));
  fireEvent.click(within(picker).getByRole("button", { name: "Design" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes to Skin fade" }));
  expect(all.edit).toHaveBeenCalledWith("a", "Low taper", ["Fades", "Design"]);
  expect(await screen.findByText("Saved. The gallery shows the changes now.")).toBeInTheDocument();
});

it("keeps the editor open with the error when saving fails", async () => {
  setup({ edit: vi.fn().mockRejectedValue(new Error("The photo storage didn't respond. Please try again.")) });
  fireEvent.click(screen.getByRole("button", { name: "Edit Beard trim" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes to Beard trim" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("didn't respond");
  expect(screen.getByLabelText("Description for Beard trim")).toBeInTheDocument();
});

it("rotates and removes photos, asking before removing", async () => {
  const all = setup();
  fireEvent.click(screen.getByRole("button", { name: "Rotate Skin fade right" }));
  expect(all.rotate).toHaveBeenCalledWith("a", 90);
  expect(await screen.findByText("Rotated.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Rotate Beard trim left" }));
  expect(all.rotate).toHaveBeenCalledWith("b", -90);

  fireEvent.click(screen.getByRole("button", { name: "Remove Skin fade" }));
  expect(all.remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Yes, remove Skin fade" }));
  expect(all.remove).toHaveBeenCalledWith("a");
  expect(await screen.findByText("Removed from the gallery.")).toBeInTheDocument();
});

it("renames a category across photos", async () => {
  const all = setup();
  const from = screen.getByLabelText("Category to rename");
  expect(within(from).getAllByRole("option").map((option) => option.textContent)).toEqual(["Fades", "Beards", "Kids Cuts"]);
  fireEvent.change(from, { target: { value: "Kids Cuts" } });
  fireEvent.change(screen.getByLabelText("New name"), { target: { value: "Kids" } });
  fireEvent.click(screen.getByRole("button", { name: "Rename category" }));
  expect(all.renameCategory).toHaveBeenCalledWith("Kids Cuts", "Kids");
  expect(await screen.findByText('Renamed "Kids Cuts" to "Kids" on 1 photo.')).toBeInTheDocument();
});

it("explains when nothing has been uploaded", () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
  renderWithProviders(<PublishedPhotos photos={[]} actions={actions()} />);
  expect(screen.getByText("No uploaded photos yet.")).toBeInTheDocument();
});

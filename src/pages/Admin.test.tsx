import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Admin from "./Admin";
import { uploadGalleryBatch } from "@/lib/gallery-uploads";

vi.mock("@/lib/gallery-uploads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gallery-uploads")>()),
  uploadGalleryBatch: vi.fn(),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("does not expose upload controls to non-administrators", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ clientPrincipal: { userRoles: ["authenticated"] } })));
  render(<MemoryRouter><Admin /></MemoryRouter>);
  expect(await screen.findByText("Sign in")).toHaveAttribute("href", "/.auth/login/aad?post_login_redirect_uri=/admin");
  expect(screen.queryByLabelText("Photo")).not.toBeInTheDocument();
});

it("an administrator selects multiple photos and supplies their descriptions and categories", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ clientPrincipal: { userRoles: ["gallery_admin"] } })));
  vi.mocked(uploadGalleryBatch).mockImplementation(async (items, onUpdate) => {
    items.forEach((item) => onUpdate(item.id, "uploaded"));
  });
  render(<MemoryRouter><Admin /></MemoryRouter>);
  const input = await screen.findByLabelText("Photo");
  expect(input).toHaveAttribute("multiple");
  const file = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
  const second = new File(["second"], "fade.jpg", { type: "image/jpeg" });
  fireEvent.change(input, { target: { files: [file, second] } });
  fireEvent.change(screen.getByLabelText("Description for photo.jpg"), { target: { value: "Clean beard" } });
  fireEvent.change(screen.getByLabelText("Category for photo.jpg"), { target: { value: "Beards" } });
  fireEvent.change(screen.getByLabelText("Description for fade.jpg"), { target: { value: "Skin fade" } });
  fireEvent.click(screen.getByRole("button", { name: "Upload 2 photos" }));
  await waitFor(() => expect(uploadGalleryBatch).toHaveBeenCalledWith([
    expect.objectContaining({ file, alt: "Clean beard", category: "Beards" }),
    expect.objectContaining({ file: second, alt: "Skin fade", category: "Fades" }),
  ], expect.any(Function)));
  expect(await screen.findByRole("status")).toHaveTextContent("after processing and site deployment");
  expect(screen.getByRole("status")).toHaveTextContent("2 of 2 photos uploaded");
});

it("an administrator creates a new category and reuses it for other photos in the batch", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ clientPrincipal: { userRoles: ["gallery_admin"] } })));
  vi.mocked(uploadGalleryBatch).mockResolvedValue(undefined);
  render(<MemoryRouter><Admin /></MemoryRouter>);
  const first = new File(["a"], "kid.jpg", { type: "image/jpeg" });
  const second = new File(["b"], "kid2.jpg", { type: "image/jpeg" });
  fireEvent.change(await screen.findByLabelText("Photo"), { target: { files: [first, second] } });
  fireEvent.change(screen.getByLabelText("Description for kid.jpg"), { target: { value: "First cut" } });
  fireEvent.change(screen.getByLabelText("Description for kid2.jpg"), { target: { value: "Little fade" } });
  fireEvent.change(screen.getByLabelText("Category for kid.jpg"), { target: { value: "__new__" } });
  const upload = screen.getByRole("button", { name: "Upload 2 photos" });
  expect(upload).toBeDisabled();

  const name = screen.getByLabelText("New category name for kid.jpg");
  fireEvent.change(name, { target: { value: "../secret" } });
  expect(screen.getByRole("alert")).toHaveTextContent("letters, numbers");
  expect(upload).toBeDisabled();

  fireEvent.change(name, { target: { value: "  Kids   Cuts " } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  const otherCategory = screen.getByLabelText("Category for kid2.jpg");
  expect(within(otherCategory).getByRole("option", { name: "Kids Cuts" })).toBeInTheDocument();
  fireEvent.change(otherCategory, { target: { value: "Kids Cuts" } });
  fireEvent.click(upload);
  await waitFor(() => expect(uploadGalleryBatch).toHaveBeenCalledWith([
    expect.objectContaining({ file: first, category: "Kids Cuts" }),
    expect.objectContaining({ file: second, category: "Kids Cuts" }),
  ], expect.any(Function)));
});

it("a new category matching an existing one reuses the existing spelling", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ clientPrincipal: { userRoles: ["gallery_admin"] } })));
  vi.mocked(uploadGalleryBatch).mockResolvedValue(undefined);
  render(<MemoryRouter><Admin /></MemoryRouter>);
  const file = new File(["a"], "beard.jpg", { type: "image/jpeg" });
  fireEvent.change(await screen.findByLabelText("Photo"), { target: { files: [file] } });
  fireEvent.change(screen.getByLabelText("Description for beard.jpg"), { target: { value: "Lineup" } });
  fireEvent.change(screen.getByLabelText("Category for beard.jpg"), { target: { value: "__new__" } });
  fireEvent.change(screen.getByLabelText("New category name for beard.jpg"), { target: { value: "beards" } });
  fireEvent.click(screen.getByRole("button", { name: "Upload 1 photo" }));
  await waitFor(() => expect(uploadGalleryBatch).toHaveBeenCalledWith(
    [expect.objectContaining({ category: "Beards" })], expect.any(Function)));
});

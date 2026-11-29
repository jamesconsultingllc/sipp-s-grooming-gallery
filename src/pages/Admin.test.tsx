import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import Admin from "./Admin";
import { uploadGalleryBatch } from "@/lib/gallery-uploads";
import { renderWithProviders } from "@/test/render";

vi.mock("@/lib/gallery-uploads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gallery-uploads")>()),
  uploadGalleryBatch: vi.fn(),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

/** /.auth/me answers with the given roles; the gallery list has one photo using a custom category. */
function stubFetch(roles: string[]) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/.auth/me") return Response.json({ clientPrincipal: { userRoles: roles } });
    return Response.json({ version: 1, photos: [
      { id: "p1", file: "photos/p1.jpg", alt: "Kid's cut", categories: ["Kids Cuts"], width: 1, height: 1, uploadedAt: "t" },
    ] });
  }));
}

it("does not expose upload controls to non-administrators", async () => {
  stubFetch(["authenticated"]);
  renderWithProviders(<Admin />);
  expect(await screen.findByText("Sign in")).toHaveAttribute("href", "/.auth/login/aad?post_login_redirect_uri=/admin");
  expect(screen.queryByLabelText("Photo")).not.toBeInTheDocument();
});

it("an administrator uploads several photos, each with one or more categories", async () => {
  stubFetch(["gallery_admin"]);
  vi.mocked(uploadGalleryBatch).mockImplementation(async (items, onUpdate) => {
    items.forEach((item) => onUpdate(item.id, "uploaded"));
  });
  renderWithProviders(<Admin />);
  const input = await screen.findByLabelText("Photo");
  expect(input).toHaveAttribute("multiple");
  const first = new File(["a"], "photo.jpg", { type: "image/jpeg" });
  const second = new File(["b"], "fade.jpg", { type: "image/jpeg" });
  fireEvent.change(input, { target: { files: [first, second] } });
  expect(screen.getByRole("button", { name: "Upload 2 photos" })).toBeDisabled();

  fireEvent.change(screen.getByLabelText("Description for photo.jpg"), { target: { value: "Clean beard" } });
  const firstPicker = screen.getByRole("group", { name: "Categories for photo.jpg" });
  fireEvent.click(within(firstPicker).getByRole("button", { name: "Beards" }));
  // Categories already used in the gallery are offered.
  fireEvent.click(await within(firstPicker).findByRole("button", { name: "Kids Cuts" }));

  fireEvent.change(screen.getByLabelText("Description for fade.jpg"), { target: { value: "Skin fade" } });
  const secondPicker = screen.getByRole("group", { name: "Categories for fade.jpg" });
  fireEvent.change(within(secondPicker).getByPlaceholderText("New category"), { target: { value: "Color" } });
  fireEvent.click(within(secondPicker).getByRole("button", { name: "Add" }));
  // A category added to one photo is offered for the others in the batch.
  expect(within(firstPicker).getByRole("button", { name: "Color" })).toHaveAttribute("aria-pressed", "false");

  fireEvent.click(screen.getByRole("button", { name: "Upload 2 photos" }));
  await waitFor(() => expect(uploadGalleryBatch).toHaveBeenCalledWith([
    expect.objectContaining({ file: first, alt: "Clean beard", categories: ["Beards", "Kids Cuts"] }),
    expect.objectContaining({ file: second, alt: "Skin fade", categories: ["Color"] }),
  ], expect.any(Function)));
  expect(await screen.findByText("2 of 2 photos published.")).toBeInTheDocument();
});

it("shows the preview notice on non-production builds", async () => {
  stubFetch(["gallery_admin"]);
  renderWithProviders(<Admin />);
  expect(await screen.findByRole("note")).toHaveTextContent("only affect the preview gallery");
});

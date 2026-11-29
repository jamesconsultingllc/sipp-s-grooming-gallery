import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import Gallery from "./Gallery";
import { renderWithProviders } from "@/test/render";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows uploaded photos under each of their categories alongside the built-in photos", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ version: 1, photos: [
    { id: "p1", file: "photos/p1.jpg", alt: "Kids design cut", categories: ["Kids", "Design"], width: 1, height: 1, uploadedAt: "t" },
  ] })));
  renderWithProviders(<Gallery />);
  expect(await screen.findByAltText("Kids design cut")).toHaveAttribute("src", expect.stringMatching(/\/preview\/photos\/p1\.jpg$/));
  expect(screen.getByAltText("Precision skin fade")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Kids" }));
  expect(screen.getByAltText("Kids design cut")).toBeInTheDocument();
  // Filtered-out photos leave after their exit animation.
  await waitFor(() => expect(screen.queryByAltText("Precision skin fade")).not.toBeInTheDocument());

  fireEvent.click(screen.getByRole("button", { name: "Design" }));
  expect(screen.getByAltText("Kids design cut")).toBeInTheDocument();
  expect(screen.getByAltText("Custom hair design and part")).toBeInTheDocument();
});

it("still shows the built-in photos when the gallery list can't be loaded", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  renderWithProviders(<Gallery />);
  expect(await screen.findByAltText("Precision skin fade")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Fades" })).toBeInTheDocument();
});

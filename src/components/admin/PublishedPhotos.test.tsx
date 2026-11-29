import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PublishedPhotos from "./PublishedPhotos";

afterEach(cleanup);

const photos = [
  { id: "a.jpg", src: "/a.jpg", alt: "Skin fade", category: "Fades" },
  { id: "b.jpg", src: "/b.jpg", alt: "Beard trim", category: "Beards" },
];

it("asks for confirmation before removing a photo", async () => {
  const remove = vi.fn().mockResolvedValue(undefined);
  render(<PublishedPhotos photos={photos} remove={remove} />);
  fireEvent.click(screen.getByRole("button", { name: "Remove Skin fade" }));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
  expect(screen.getByRole("button", { name: "Remove Skin fade" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Remove Skin fade" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, remove Skin fade" }));
  expect(remove).toHaveBeenCalledWith("a.jpg");
  expect(await screen.findByRole("status")).toHaveTextContent("once the site redeploys");
  expect(screen.getByRole("button", { name: "Remove Beard trim" })).toBeEnabled();
});

it("shows the error and lets the admin try again when removal fails", async () => {
  const remove = vi.fn().mockRejectedValueOnce(new Error("Removing the photo failed. Please try again.")).mockResolvedValue(undefined);
  render(<PublishedPhotos photos={photos} remove={remove} />);
  fireEvent.click(screen.getByRole("button", { name: "Remove Beard trim" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, remove Beard trim" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Removing the photo failed");
  fireEvent.click(screen.getByRole("button", { name: "Remove Beard trim" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, remove Beard trim" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Removed");
  expect(remove).toHaveBeenCalledTimes(2);
});

it("explains when there are no uploaded photos", () => {
  render(<PublishedPhotos photos={[]} remove={vi.fn()} />);
  expect(screen.getByText(/No uploaded photos yet/)).toBeInTheDocument();
});

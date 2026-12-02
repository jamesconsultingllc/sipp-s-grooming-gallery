import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { vi, test, expect } from "vitest";
import Navbar from "@/components/Navbar";

const view = (me: () => Promise<Response>) => {
  vi.stubGlobal("fetch", vi.fn(me));
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Navbar /></MemoryRouter></QueryClientProvider>);
};
const principal = (roles: string[] | null) => async () => new Response(JSON.stringify({ clientPrincipal: roles && { userRoles: roles } }));

test("shows Admin and Sign out to signed-in gallery administrators", async () => {
  view(principal(["authenticated", "gallery_admin"]));
  const admin = await screen.findByRole("link", { name: "Admin" });
  expect(admin).toHaveAttribute("href", "/admin");
  expect(screen.getByRole("link", { name: "Sign out" })).toHaveAttribute("href", "/.auth/logout?post_logout_redirect_uri=/");
});

test.each([
  ["anonymous visitors", principal(null)],
  ["signed-in users without the role", principal(["authenticated"])],
  ["sites without sign-in (plain Vite)", async () => new Response("<!doctype html>", { status: 200 })],
  ["network failures", async () => { throw new TypeError("offline"); }],
])("hides admin links from %s", async (_, me) => {
  view(me);
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/.auth/me", expect.anything()));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Sign out" })).not.toBeInTheDocument();
});

import { useQuery } from "@tanstack/react-query";

export const logoutUrl = "/.auth/logout?post_logout_redirect_uri=/";

/** True for a signed-in gallery administrator; false for everyone else, or when sign-in isn't available (plain Vite). */
export async function readIsGalleryAdmin() {
  try {
    const response = await fetch("/.auth/me", { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) return false;
    const data = await response.json();
    const roles = data?.clientPrincipal?.userRoles;
    return Array.isArray(roles) && roles.includes("gallery_admin");
  } catch {
    return false;
  }
}

/** Checked once per visit so the navigation can offer Admin and Sign out links to administrators only. */
export function useIsGalleryAdmin() {
  return useQuery({ queryKey: ["nav-gallery-admin"], queryFn: readIsGalleryAdmin, retry: false, staleTime: Infinity }).data === true;
}

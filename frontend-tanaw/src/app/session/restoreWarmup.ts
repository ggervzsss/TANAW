import type { QueryClient } from "@tanstack/react-query";
import { prefetchPortalRouteData } from "@/app/routers/portalDataPrefetch";
import { getRoleDashboardPath } from "@/app/routers/roleRoutes";
import { preloadPortalRoute } from "@/app/routers/routeModules";
import { routes } from "@/app/routers/routes";
import type { UserRole } from "@/shared/types/role.types";

/**
 * The portal page a restored session opens at `pathname`: the address itself inside the role's
 * portal, the role's landing page from the sign-in page, `/` or the portal root, and none for an
 * address outside the role's portal (the guard sends it to sign-in) or for an enterprise account.
 */
export function restoredLandingPath(pathname: string, role: UserRole): string | null {
  if (role === "enterprise") return null;
  const root = routes[role].root;
  if (pathname === routes.home || pathname === routes.login || pathname === root) return getRoleDashboardPath(role);
  return pathname.startsWith(`${root}/`) ? pathname : null;
}

/**
 * The moment a session returns, the page it opens starts its code and data together, rather than
 * asking for its data only once the page has rendered.
 */
export function warmRestoredPage(queryClient: QueryClient, pathname: string, role: UserRole) {
  const path = restoredLandingPath(pathname, role);
  if (!path) return Promise.resolve();
  return Promise.allSettled([preloadPortalRoute(path), prefetchPortalRouteData(queryClient, path)]).then(() => undefined);
}

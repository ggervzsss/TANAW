import { useLocation } from "react-router-dom";
import { PortalRouteSkeleton } from "@/app/layouts/portal/PortalRouteSkeleton";
import { getPortalTopbarThemeClasses } from "@/app/layouts/portal/portalTopbarTheme";
import { routes } from "./routes";

const PORTAL_ROOTS = [routes.it.root, routes.admin.root, routes.staff.root];

/**
 * Before the session is known or a screen's code arrives: the router's Suspense fallback, and the
 * guard's screen while the session check runs. A portal address gets the portal's own frame (the
 * topbar band, then the page outline in AccountLayout's padding) in that page's shape, so the
 * check, the page's code and its skeleton read as one wait instead of three different screens.
 * Sign-in and account pages get their stage's plain background, which is how they open anyway
 * (their content fades in once the photo is ready), so no portal outline flashes before them.
 */
export function RouteLoadingFallback({ label = "Loading TANAW workspace…" }: { label?: string }) {
  const { pathname } = useLocation();
  const isPortal = PORTAL_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`));

  if (!isPortal) {
    return <div role="status" aria-label={label} aria-busy="true" className="min-h-svh bg-(--tanaw-bg)" />;
  }

  const resolvedTheme = document.documentElement.classList.contains("dark") ? "dark" : "light";
  const isSettings = pathname.split("/")[2] === "settings";
  return (
    <div className="flex min-h-svh flex-col bg-(--tanaw-page-bg)">
      <div aria-hidden="true" className={`h-(--tanaw-topbar-height) shrink-0 ${getPortalTopbarThemeClasses(resolvedTheme).frame}`} />
      {isSettings ? (
        <PortalRouteSkeleton pathname={pathname} label={label} className="flex-1" />
      ) : (
        <div className="tanaw-portal-content flex-1 px-[clamp(1.5rem,4vw,4.5rem)] pt-9 pb-14 max-sm:px-4 max-sm:pt-6 max-sm:pb-8">
          <PortalRouteSkeleton pathname={pathname} label={label} className="mx-auto max-w-(--tanaw-content-max)" />
        </div>
      )}
    </div>
  );
}

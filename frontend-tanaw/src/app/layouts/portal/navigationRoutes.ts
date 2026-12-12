import type { QueryClient } from "@tanstack/react-query";
import { matchPath } from "react-router-dom";
import { prefetchPortalRouteData } from "@/app/routers/portalDataPrefetch";
import { preloadPortalRoute } from "@/app/routers/routeModules";
import type { NavigationItem } from "./navigation";

function matchesRoute(path: string, pathname: string) {
  return !!matchPath({ path, end: false }, pathname);
}

/** Whether a page link stands for this address: its own page or a sub-page it owns, such as Requests under Dashboard. */
export function matchesItem(item: NavigationItem, pathname: string) {
  return [item.path, ...(item.alsoActiveOn ?? [])].some((path) => matchesRoute(path, pathname));
}

/** Loads a page's code and data as soon as a pointer, finger or focus shows the intent to open it. */
export function routeIntentHandlers(queryClient: QueryClient, path: string) {
  const preload = () => {
    void preloadPortalRoute(path);
    void prefetchPortalRouteData(queryClient, path);
  };
  return {
    onFocus: preload,
    onPointerEnter: preload,
    onTouchStart: preload,
  };
}

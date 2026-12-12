import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const preloadPortalRoute = vi.fn<(path: string) => Promise<void>>(() => Promise.resolve());
const prefetchPortalRouteData = vi.fn<(client: QueryClient, path: string) => Promise<unknown>>(() => Promise.resolve([]));
vi.mock("@/app/routers/routeModules", () => ({ preloadPortalRoute: (path: string) => preloadPortalRoute(path) }));
vi.mock("@/app/routers/portalDataPrefetch", () => ({ prefetchPortalRouteData: (client: QueryClient, path: string) => prefetchPortalRouteData(client, path) }));

const { restoredLandingPath, warmRestoredPage } = await import("@/app/session/restoreWarmup");

describe("the page a restored session opens", () => {
  it("is the address itself inside the role's portal", () => {
    expect(restoredLandingPath("/admin/reports", "admin")).toBe("/admin/reports");
    expect(restoredLandingPath("/it/enterprises/ENT-001", "it")).toBe("/it/enterprises/ENT-001");
  });

  it("is the role's landing page from sign-in, the site root or the portal root", () => {
    expect(restoredLandingPath("/login", "admin")).toBe("/admin/dashboard");
    expect(restoredLandingPath("/", "staff")).toBe("/staff/reports");
    expect(restoredLandingPath("/it", "it")).toBe("/it/requests");
  });

  it("is none for another role's portal, an account page or an enterprise account", () => {
    expect(restoredLandingPath("/it/requests", "admin")).toBeNull();
    expect(restoredLandingPath("/administrator", "admin")).toBeNull();
    expect(restoredLandingPath("/activate-account", "staff")).toBeNull();
    expect(restoredLandingPath("/login", "enterprise")).toBeNull();
  });
});

describe("warming the restored page", () => {
  afterEach(() => vi.clearAllMocks());

  it("starts the page's code and data together", async () => {
    const queryClient = new QueryClient();
    await warmRestoredPage(queryClient, "/login", "admin");

    expect(preloadPortalRoute).toHaveBeenCalledWith("/admin/dashboard");
    expect(prefetchPortalRouteData).toHaveBeenCalledWith(queryClient, "/admin/dashboard");
  });

  it("asks for nothing the signed-in role cannot open", async () => {
    await warmRestoredPage(new QueryClient(), "/it/system", "staff");

    expect(preloadPortalRoute).not.toHaveBeenCalled();
    expect(prefetchPortalRouteData).not.toHaveBeenCalled();
  });

  it("settles even when a prefetch fails", async () => {
    prefetchPortalRouteData.mockRejectedValueOnce(new Error("offline"));
    await expect(warmRestoredPage(new QueryClient(), "/staff/reports", "staff")).resolves.toBeUndefined();
  });
});

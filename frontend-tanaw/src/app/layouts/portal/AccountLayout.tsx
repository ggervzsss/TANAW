import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { routes } from "@/app/routers/routes";
import { isRoleSettingsPath } from "@/app/routers/roleRoutes";
import { useAuthStore } from "@/app/store/authStore";
import { PageHeaderProvider } from "@/shared/components/layout";
import { usePageEnter } from "@/shared/ui-kit/lib/page-enter";
import { SkeletonScreenReveal } from "@/shared/ui-kit/lib/skeleton";
import { currentUserQueryKey, getCurrentUser } from "@/shared/services/accountService";
import type { UserRole } from "@/shared/types/role.types";
import { createPageStateKey, readPageState, writePageState } from "@/shared/utils/pageState";
import { PortalRouteSkeleton } from "./PortalRouteSkeleton";
import { AssistantPanel } from "@/features/admin-assistant";
import { PortalMaintenanceBanner, PortalMaintenanceDialog } from "@/features/system-notice";
import { PortalTopbar } from "./PortalTopbar";
import { usePortalThemePreference } from "./hooks/usePortalThemePreference";

type AccountLayoutProps = {
  role: UserRole;
};

export function AccountLayout({ role }: AccountLayoutProps) {
  const theme = usePortalThemePreference();
  const mainRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const updateUser = useAuthStore((state) => state.updateUser);
  const [pageHeader, setPageHeader] = useState<{ pathname: string; title: string } | null>(null);
  const registerPageHeader = useCallback(
    (title: string) => {
      const header = { pathname, title };
      setPageHeader(header);
      return () => setPageHeader((current) => (current === header ? null : current));
    },
    [pathname],
  );
  const isSettings = isRoleSettingsPath(role, pathname);
  const title = pageHeader?.pathname === pathname ? pageHeader.title : undefined;
  const titleClassName = "tanaw-page-title tanaw-page-title--signed mb-7 shrink-0 max-sm:mb-5";
  const sectionClassName =
    "text-(--tanaw-text) flex h-dvh w-full overflow-hidden bg-(--tanaw-page-bg) transition-colors duration-200 dark:bg-(--tanaw-page-bg) dark:text-slate-100 max-[920px]:h-auto max-[920px]:min-h-dvh max-[920px]:flex-col max-[920px]:overflow-visible";
  // At 920px and below the document scrolls rather than <main>: main and its wrapper clip sideways
  // without becoming scroll containers, so the topbar and every page's sticky headings and bars
  // stick to the window. Phones: 16px gutters (wider where a notch or rounded corner needs it), a
  // shorter top, and room under the last section for the home indicator.
  const windowScrolls = "max-[920px]:overflow-x-clip max-[920px]:overflow-y-visible";
  const mainClassName =
    "it-portal-main tanaw-portal-content flex-1 overflow-y-auto max-[920px]:overflow-x-clip max-[920px]:overflow-y-visible px-[clamp(1.5rem,4vw,4.5rem)] pt-6 pb-8 text-(length:--tanaw-fs-body) transition-colors duration-200 max-sm:pt-5 max-sm:pr-[max(var(--tanaw-gutter),env(safe-area-inset-right))] max-sm:pb-[calc(2rem+max(var(--tanaw-tabbar-space),env(safe-area-inset-bottom)))] max-sm:pl-[max(var(--tanaw-gutter),env(safe-area-inset-left))]";
  // A page that marks an element data-fit-viewport fits under the topbar: main and the content
  // column become flex columns the page can fill, so the page scrolls its own panes instead
  // (IT Requests on wide windows). Every other page is unchanged.
  const fitViewport = "has-data-fit-viewport:flex has-data-fit-viewport:flex-col";
  const mainContentClassName = `mx-auto w-full max-w-(--tanaw-content-max) ${fitViewport} has-data-fit-viewport:min-h-0 has-data-fit-viewport:flex-1`;
  // A new page fades up into place; moving between settings sections is left to the settings page.
  // The content column moves, not <main>: main carries the green wash and the page colour, so moving
  // it would open a pale band under the topbar for the length of the entrance.
  const enterRef: RefObject<HTMLElement | null> = isSettings ? mainRef : contentRef;
  usePageEnter(enterRef, isSettings ? "settings" : pathname, { rise: isSettings ? 0 : 4 });
  const scrollStateKey = useMemo(() => createPageStateKey({ portal: "web", role: user?.role ?? role, userId: user?.id ?? "anonymous" }, pathname, "scroll"), [pathname, role, user?.id, user?.role]);

  const userReceivedAt = useAuthStore((state) => state.userReceivedAt);
  // Sign-in and session restore already return the user, so the profile read starts from that and
  // asks the server again only once it is older than the usual minute.
  const currentUserQuery = useQuery({
    queryKey: [...currentUserQueryKey, token],
    queryFn: getCurrentUser,
    enabled: Boolean(token),
    staleTime: 60_000,
    initialData: user ?? undefined,
    initialDataUpdatedAt: userReceivedAt ?? 0,
  });

  useEffect(() => {
    if (currentUserQuery.data) {
      updateUser(currentUserQuery.data);
    }
  }, [currentUserQuery.data, updateUser]);

  useEffect(() => {
    if (currentUserQuery.isError) {
      logout();
      navigate(routes.login, { replace: true });
    }
  }, [currentUserQuery.isError, logout, navigate]);

  useLayoutEffect(() => {
    const main = mainRef.current;
    const restored = readPageState(scrollStateKey, 1, isScrollPosition) ?? { mainTop: 0, windowTop: 0 };
    const restore = () => {
      main?.scrollTo({ top: restored.mainTop, left: 0 });
      window.scrollTo({ top: restored.windowTop, left: 0 });
    };
    const frame = window.requestAnimationFrame(restore);
    const settledRestore = window.setTimeout(restore, 250);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settledRestore);
      writePageState(scrollStateKey, 1, {
        mainTop: main?.scrollTop ?? 0,
        windowTop: window.scrollY,
      });
    };
  }, [scrollStateKey]);

  const outlet = (
    <Suspense fallback={<PortalRouteSkeleton pathname={pathname} label="Preparing workspace..." />}>
      {/* A page that replaces a skeleton the person saw fades up into place; a fast load shows at once. */}
      <SkeletonScreenReveal target={enterRef} rise={isSettings ? 0 : 4} />
      <Outlet context={theme} />
    </Suspense>
  );

  return (
    <section className={sectionClassName}>
      <div className={`relative flex min-w-0 flex-1 flex-col overflow-hidden ${windowScrolls}`}>
        <PortalTopbar role={role} resolvedTheme={theme.resolvedTheme} theme={theme.theme} onThemeChange={theme.selectTheme} />
        <PortalMaintenanceBanner />
        {/* Once after each sign-in while a notice is on; closing it leaves the banner above. */}
        <PortalMaintenanceDialog />

        <main ref={mainRef} data-page-scroller className={isSettings ? `tanaw-settings-page overflow-auto ${windowScrolls}` : `${mainClassName} ${fitViewport} has-data-fit-viewport:pb-6`}>
          {isSettings ? (
            outlet
          ) : (
            <div ref={contentRef} className={mainContentClassName}>
              {title && <h1 className={titleClassName}>{title}</h1>}
              <PageHeaderProvider setHeader={registerPageHeader}>{outlet}</PageHeaderProvider>
            </div>
          )}
        </main>
      </div>
      {/* TANAW Insights docks over the page from here, so it stays open from page to page. */}
      {role === "admin" && <AssistantPanel />}
    </section>
  );
}

function isScrollPosition(value: unknown): value is { mainTop: number; windowTop: number } {
  return Boolean(
    value &&
    typeof value === "object" &&
    "mainTop" in value &&
    "windowTop" in value &&
    typeof value.mainTop === "number" &&
    typeof value.windowTop === "number" &&
    Number.isFinite(value.mainTop) &&
    Number.isFinite(value.windowTop),
  );
}

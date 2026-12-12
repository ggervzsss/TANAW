import { useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast/headless";
import { routes } from "@/app/routers/routes";
import { useAuthStore } from "@/app/store/authStore";
import { queryClient } from "@/shared/lib/queryClient";
import { sessionEndedMessage } from "@/shared/utils/apiErrors";
import { subscribeToSessionEvents } from "@/shared/utils/sessionSync";
import { preloadPortalRoute } from "@/app/routers/routeModules";
import { warmRestoredPage } from "./restoreWarmup";
import { startSessionRestore, supersedeSessionRestore } from "./sessionRestore";

export function AuthSessionManager() {
  const navigate = useNavigate();
  const setSession = useAuthStore((state) => state.setSession);
  const markAnonymous = useAuthStore((state) => state.markAnonymous);
  const logout = useAuthStore((state) => state.logout);

  const applyRemoteLogout = useCallback(() => {
    void supersedeSessionRestore();
    logout();
    queryClient.clear();
    navigate(routes.login, { replace: true });
  }, [logout, navigate]);

  // The sign-in page does not wait for this: it shows at once and redirects if a session returns.
  useEffect(() => {
    const { pathname } = window.location;
    // A portal page opened in a new tab downloads its code during the check, not after it.
    void preloadPortalRoute(pathname);
    return startSessionRestore({
      onSession: (session) => {
        setSession(session);
        void warmRestoredPage(queryClient, pathname, session.user.role);
      },
      onAnonymous: (error) => {
        if (useAuthStore.getState().status !== "checking") return;
        markAnonymous();
        // This browser was signed out from another device while it was closed.
        const message = sessionEndedMessage(error);
        if (message) toast.error(message, { id: "session-ended" });
      },
    });
  }, [markAnonymous, setSession]);

  useEffect(() => subscribeToSessionEvents(applyRemoteLogout), [applyRemoteLogout]);

  return null;
}

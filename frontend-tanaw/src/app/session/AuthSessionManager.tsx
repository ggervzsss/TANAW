import { useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast/headless";
import { routes } from "@/app/routers/routes";
import { useAuthStore } from "@/app/store/authStore";
import { queryClient } from "@/shared/lib/queryClient";
import { sessionEndedMessage } from "@/shared/utils/apiErrors";
import { subscribeToSessionEvents } from "@/shared/utils/sessionSync";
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
  useEffect(
    () =>
      startSessionRestore({
        onSession: (session) => setSession(session),
        onAnonymous: (error) => {
          if (useAuthStore.getState().status !== "checking") return;
          markAnonymous();
          // This browser was signed out from another device while it was closed.
          const message = sessionEndedMessage(error);
          if (message) toast.error(message, { id: "session-ended" });
        },
      }),
    [markAnonymous, setSession],
  );

  useEffect(() => subscribeToSessionEvents(applyRemoteLogout), [applyRemoteLogout]);

  return null;
}

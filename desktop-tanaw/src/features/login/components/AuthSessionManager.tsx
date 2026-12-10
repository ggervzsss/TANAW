import { useEffect } from "react";
import { isAxiosError } from "axios";
import { restoreSession } from "../api/login";
import type { LoginResponse } from "../types";
import { isRememberEnabled, useAuthStore } from "../stores/auth-store";
import { requestMaintenanceDialogOnLaunch } from "../../system-notice/model/maintenance-dialog-request";
import { notifyWarning } from "../../toasts/services/toast-service";
import { sessionEndedMessage } from "../../../utils/session-ended";

export function AuthSessionManager() {
  const setSession = useAuthStore((state) => state.setSession);
  const markAnonymous = useAuthStore((state) => state.markAnonymous);

  useEffect(() => {
    let disposed = false;
    // Opening the app with a saved session counts as a launch: the shell then shows the maintenance
    // notice as a dialog, if one is on, once per launch (a window reload is not a new launch).
    const openRestoredSession = (session: LoginResponse) => {
      setSession(session);
      requestMaintenanceDialogOnLaunch();
    };
    void (async () => {
      let savedSession: LoginResponse | null = null;
      try {
        const stored = await window.tanawAuthSession?.load();
        savedSession = readStoredSession(stored);
        if (!savedSession || !isRememberEnabled()) {
          void window.tanawAuthSession?.clear();
          if (!disposed) markAnonymous();
          return;
        }

        const session = await restoreSession(savedSession.token);
        if (!disposed) openRestoredSession(session);
      } catch (error) {
        if (savedSession && isRememberEnabled() && isBackendUnavailable(error)) {
          if (!disposed) openRestoredSession(savedSession);
          return;
        }
        void window.tanawAuthSession?.clear();
        if (!disposed) markAnonymous();
        // This computer was signed out from another device while TANAW was closed.
        const message = sessionEndedMessage(error);
        if (!disposed && message) notifyWarning(message, "session-ended");
      }
    })();
    return () => {
      disposed = true;
    };
  }, [markAnonymous, setSession]);

  return null;
}

function readStoredSession(value: unknown): LoginResponse | null {
  if (!value || typeof value !== "object" || !("token" in value) || !("user" in value)) return null;
  const session = value as { token?: unknown; user?: unknown };
  if (typeof session.token !== "string" || !session.token || !session.user || typeof session.user !== "object") return null;
  return session as LoginResponse;
}

function isBackendUnavailable(error: unknown) {
  return isAxiosError(error) && (!error.response || error.response.status >= 500);
}

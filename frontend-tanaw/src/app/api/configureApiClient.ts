import toast from "react-hot-toast/headless";
import { useAuthStore } from "@/app/store/authStore";
import { configureApiClientAuthentication } from "@/shared/lib/apiClient";
import { sessionEndedMessage } from "@/shared/utils/apiErrors";
import { publishSessionEvent } from "@/shared/utils/sessionSync";

export function configureWebApiClientAuthentication() {
  return configureApiClientAuthentication({
    getAccountId: () => useAuthStore.getState().user?.id,
    getAccessToken: () => useAuthStore.getState().token,
    onAuthenticationFailure: (error) => {
      const authState = useAuthStore.getState();
      const wasAuthenticated = authState.status === "authenticated";
      authState.logout();
      if (wasAuthenticated) {
        publishSessionEvent({ type: "logout", occurredAt: Date.now() });
        // Signed out from another device, or the session ran out: say so on the way to sign-in.
        const message = sessionEndedMessage(error);
        if (message) toast.error(message, { id: "session-ended" });
      }
    },
  });
}

import { apiClient } from "@/shared/lib/apiClient";
import { apiPaths, type ApiLoginResponse } from "@/contracts/api";
import type { AuthUser } from "@/shared/types/role.types";

export type SessionResponse = Omit<ApiLoginResponse, "user"> & {
  user: AuthUser;
};

export async function logoutSession(): Promise<void> {
  await apiClient.post(apiPaths.authLogout);
}

/**
 * Restores the remembered session. Its 401 means "no session" and is the caller's to handle: it
 * skips the client's sign-out-on-401 so a late answer can never sign out a newer session.
 */
export async function restoreSession(options: { signal?: AbortSignal } = {}): Promise<SessionResponse> {
  const response = await apiClient.post<SessionResponse>(apiPaths.authSession, undefined, { signal: options.signal, skipAuthFailureHandler: true });
  return response.data;
}

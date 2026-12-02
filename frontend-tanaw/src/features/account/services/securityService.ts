import type { ApiSchemas } from "@/contracts/api";
import { apiClient } from "@/shared/lib/apiClient";
import type { AuthUser } from "@/shared/types/role.types";

export type ActiveSessions = ApiSchemas["ActiveSessionsResponse"];
export type SessionsSignedOut = ApiSchemas["SessionsSignedOutResponse"];
export type TwoFactorSetup = ApiSchemas["TwoFactorSetupResponse"];
export type TwoFactorConfirmation = Omit<ApiSchemas["TwoFactorConfirmResponse"], "user"> & { user: AuthUser };

export const activeSessionsQueryKey = ["account-security", "active-sessions"] as const;

/** Every device signed in to this account, this one first. */
export async function listActiveSessions(): Promise<ActiveSessions> {
  const response = await apiClient.get<ActiveSessions>("/auth/sessions");
  return response.data;
}

/** Signs one other device out; its next request is refused. */
export async function signOutSession(sessionId: string): Promise<SessionsSignedOut> {
  const response = await apiClient.delete<SessionsSignedOut>(`/auth/sessions/${encodeURIComponent(sessionId)}`);
  return response.data;
}

/** Signs every other device out; this device stays signed in with its session. */
export async function signOutOtherSessions(): Promise<SessionsSignedOut> {
  const response = await apiClient.post<SessionsSignedOut>("/auth/sessions/revoke-others");
  return response.data;
}

export async function startTwoFactorSetup(): Promise<TwoFactorSetup> {
  const response = await apiClient.post<TwoFactorSetup>("/auth/two-factor/setup");
  return response.data;
}

export async function confirmTwoFactorSetup(code: string): Promise<TwoFactorConfirmation> {
  const response = await apiClient.post<TwoFactorConfirmation>("/auth/two-factor/confirm", { code });
  return response.data;
}

export async function disableTwoFactor(currentPassword: string): Promise<AuthUser> {
  const response = await apiClient.post<AuthUser>("/auth/two-factor/disable", { currentPassword });
  return response.data;
}

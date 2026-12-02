import { staffApi } from "../../../lib/axios";
import type { ApiSchemas } from "../../../contracts/api";

export type ActiveSession = ApiSchemas["ActiveSession"];
type ActiveSessions = ApiSchemas["ActiveSessionsResponse"];
type SessionsSignedOut = ApiSchemas["SessionsSignedOutResponse"];

export const activeSessionsQueryKey = ["enterprise-active-sessions"] as const;

/** Every computer and browser signed in to this enterprise account, this one first. */
export async function listActiveSessions() {
  const response = await staffApi.get<ActiveSessions>("/auth/sessions");
  return response.data;
}

/** Signs one other device out. Camera monitoring on this computer is not affected. */
export async function signOutSession(sessionId: string) {
  const response = await staffApi.delete<SessionsSignedOut>(`/auth/sessions/${encodeURIComponent(sessionId)}`);
  return response.data;
}

/** Signs every other device out; this computer stays signed in with its session. */
export async function signOutOtherSessions() {
  const response = await staffApi.post<SessionsSignedOut>("/auth/sessions/revoke-others");
  return response.data;
}

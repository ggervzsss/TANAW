import { isAxiosError } from "axios";

const SESSION_ENDED_CODES = new Set(["session_signed_out", "session_expired"]);

/** Why the server ended this computer's session (signed out from another device, or expired), for
 * the notice shown on the way back to sign-in; null for any other failure. */
export function sessionEndedMessage(error: unknown): string | null {
  if (!isAxiosError<{ detail?: unknown }>(error) || error.response?.status !== 401) return null;
  const detail = error.response.data?.detail;
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return null;
  const { code, message } = detail as { code?: unknown; message?: unknown };
  return typeof code === "string" && SESSION_ENDED_CODES.has(code) && typeof message === "string" ? message : null;
}

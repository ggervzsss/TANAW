import { isAxiosError } from "axios";

type ValidationErrorDetail = { msg?: string };
type DomainErrorDetail = { code?: string; message?: string };
type ApiErrorPayload = { detail?: string | ValidationErrorDetail[] | DomainErrorDetail };

export function getApiErrorMessage(error: unknown, fallback: string) {
  if (!isAxiosError<ApiErrorPayload>(error)) return fallback;

  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.find((item) => item.msg)?.msg ?? fallback;
  }
  if (detail && typeof detail.message === "string") return detail.message;

  return fallback;
}

const SESSION_ENDED_CODES = new Set(["session_signed_out", "session_expired"]);

/** Why the server ended this device's session (signed out from another device, or expired), for
 * the notice shown on the way back to sign-in; null for any other failure. */
export function sessionEndedMessage(error: unknown): string | null {
  if (!isAxiosError<ApiErrorPayload>(error) || error.response?.status !== 401) return null;
  const detail = error.response.data?.detail;
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return null;
  return detail.code && SESSION_ENDED_CODES.has(detail.code) && typeof detail.message === "string" ? detail.message : null;
}

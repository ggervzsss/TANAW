import axios from "axios";
import { API_BASE_URL } from "@/shared/config/api.config";

declare module "axios" {
  interface AxiosRequestConfig {
    /** A 401 on this request is handled by its caller instead of signing the account out. */
    skipAuthFailureHandler?: boolean;
  }
}

type ApiClientAuthentication = {
  getAccountId: () => string | undefined;
  getAccessToken: () => string | null;
  /** Called with the failed request when the server answers 401. */
  onAuthenticationFailure: (error: unknown) => void;
};

const anonymousAuthentication: ApiClientAuthentication = {
  getAccountId: () => undefined,
  getAccessToken: () => null,
  onAuthenticationFailure: () => undefined,
};
let authentication = anonymousAuthentication;

export function getApiAccountId() {
  return authentication.getAccountId();
}

export function configureApiClientAuthentication(next: ApiClientAuthentication) {
  authentication = next;
  return () => {
    if (authentication === next) authentication = anonymousAuthentication;
  };
}

/**
 * A read that has had no answer for this long is abandoned, so a stalled connection (a dropped
 * mobile link, a captive portal) fails and is retried instead of leaving a page loading forever.
 * Writes have no limit: a write that timed out here may still have been saved by the server.
 */
export const READ_REQUEST_TIMEOUT_MS = 45_000;

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = authentication.getAccessToken();

  if (config.method === "get" && !config.timeout) {
    config.timeout = READ_REQUEST_TIMEOUT_MS;
  }

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.skipAuthFailureHandler) {
      authentication.onAuthenticationFailure(error);
    }

    return Promise.reject(error);
  },
);

import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import { READ_REQUEST_TIMEOUT_MS, apiClient } from "@/shared/lib/apiClient";
import { shouldRetryQuery } from "@/shared/lib/queryClient";

function sentConfig(request: (adapter: (config: InternalAxiosRequestConfig) => Promise<never>) => Promise<unknown>) {
  return new Promise<InternalAxiosRequestConfig>((resolve) => {
    void request((config) => {
      resolve(config);
      return Promise.reject(new Error("not sent"));
    }).catch(() => undefined);
  });
}

describe("API requests on an unreliable connection", () => {
  it("gives up on a read that has no answer, so it can be tried again", async () => {
    const read = await sentConfig((adapter) => apiClient.get("/reports", { adapter }));
    expect(read.timeout).toBe(READ_REQUEST_TIMEOUT_MS);

    const ownLimit = await sentConfig((adapter) => apiClient.get("/reports", { adapter, timeout: 5_000 }));
    expect(ownLimit.timeout).toBe(5_000);
  });

  it("never times out a write, which the server may already have saved", async () => {
    const write = await sentConfig((adapter) => apiClient.post("/reports", { month: "2026-11" }, { adapter }));
    expect(write.timeout ?? 0).toBe(0);
  });

  it("retries a read with no answer three times, and any other failure once", () => {
    const noAnswer = new AxiosError("timeout of 45000ms exceeded", AxiosError.ECONNABORTED);
    const serverError = new AxiosError("Request failed", AxiosError.ERR_BAD_RESPONSE, undefined, undefined, {
      status: 503,
      statusText: "Service Unavailable",
      data: null,
      headers: {},
      config: { headers: {} } as InternalAxiosRequestConfig,
    });

    expect([0, 1, 2, 3].map((failures) => shouldRetryQuery(failures, noAnswer))).toEqual([true, true, true, false]);
    expect([0, 1].map((failures) => shouldRetryQuery(failures, serverError))).toEqual([true, false]);
    expect([0, 1].map((failures) => shouldRetryQuery(failures, new Error("Invalid response")))).toEqual([true, false]);
  });
});

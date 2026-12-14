import { describe, expect, it } from "vitest";
import { validateMlServiceRequest } from "../../../electron/ml-service-request-policy";

const origin = "http://127.0.0.1:8765";

describe("ML service request policy", () => {
  it("accepts bounded local API requests", () => {
    const request = validateMlServiceRequest({ method: "post", timeoutMs: 90_000, url: `${origin}/reports/local-submit` }, origin);

    expect(request.method).toBe("POST");
    expect(request.timeoutMs).toBe(30_000);
  });

  it("accepts the local backup export and restore", () => {
    expect(validateMlServiceRequest({ url: `${origin}/backup/local` }, origin).method).toBe("GET");
    expect(validateMlServiceRequest({ method: "POST", url: `${origin}/backup/local/ledger/restore` }, origin).method).toBe("POST");
  });

  it("rejects arbitrary origins and non-runtime paths", () => {
    expect(() => validateMlServiceRequest({ url: "https://example.com/health" }, origin)).toThrow(/not allowed/i);
    expect(() => validateMlServiceRequest({ url: `${origin}/docs` }, origin)).toThrow(/not allowed/i);
  });

  it("sends a request for an earlier local service address to the current one", () => {
    const current = "http://127.0.0.1:50123";
    const request = validateMlServiceRequest({ url: `${origin}/camera/1/stop?force=1` }, current);

    expect(request.url.href).toBe(`${current}/camera/1/stop?force=1`);
  });

  it("does not rebase other hosts, schemes or credentials onto the service", () => {
    const current = "http://127.0.0.1:50123";
    expect(() => validateMlServiceRequest({ url: "http://localhost:8765/health" }, current)).toThrow(/not allowed/i);
    expect(() => validateMlServiceRequest({ url: "https://127.0.0.1:8765/health" }, current)).toThrow(/not allowed/i);
    expect(() => validateMlServiceRequest({ url: "http://user:pass@127.0.0.1:8765/health" }, current)).toThrow(/not allowed/i);
    expect(() => validateMlServiceRequest({ url: "http://127.0.0.1:8765/docs" }, current)).toThrow(/not allowed/i);
  });

  it("rejects unsupported methods and oversized payloads", () => {
    expect(() => validateMlServiceRequest({ method: "TRACE", url: `${origin}/health` }, origin)).toThrow(/method/i);
    expect(() => validateMlServiceRequest({ body: "x".repeat(2_000_001), method: "POST", url: `${origin}/camera/start` }, origin)).toThrow(/too large/i);
  });
});

import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";
import { sessionEndedMessage } from "../../../../src/utils/session-ended";

function apiError(status: number, detail: unknown) {
  const config = { headers: new AxiosHeaders() };
  const response = { status, statusText: "", headers: {}, config, data: { detail } } as AxiosResponse;
  return new AxiosError("Request failed", String(status), config, null, response);
}

describe("session ended notice", () => {
  it("explains a computer signed out from another device or a session that ran out", () => {
    expect(sessionEndedMessage(apiError(401, { code: "session_signed_out", message: "Signed out elsewhere." }))).toBe("Signed out elsewhere.");
    expect(sessionEndedMessage(apiError(401, { code: "session_expired", message: "Expired." }))).toBe("Expired.");
  });

  it("stays quiet for every other failure", () => {
    expect(sessionEndedMessage(apiError(401, "Invalid or expired token."))).toBeNull();
    expect(sessionEndedMessage(apiError(401, { code: "other", message: "x" }))).toBeNull();
    expect(sessionEndedMessage(apiError(500, { code: "session_signed_out", message: "x" }))).toBeNull();
    expect(sessionEndedMessage(new Error("offline"))).toBeNull();
  });
});

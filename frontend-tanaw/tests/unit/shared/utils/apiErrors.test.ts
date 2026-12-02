import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";
import { getApiErrorMessage, sessionEndedMessage } from "@/shared/utils/apiErrors";

function apiError(status: number, detail: unknown) {
  const config = { headers: new AxiosHeaders() };
  const response = { status, statusText: "", headers: {}, config, data: { detail } } as AxiosResponse;
  return new AxiosError("Request failed", String(status), config, null, response);
}

describe("session ended notice", () => {
  it("explains a device signed out from another device or a session that ran out", () => {
    const signedOut = apiError(401, { code: "session_signed_out", message: "This device was signed out of your TANAW account from another device. Sign in again." });
    expect(sessionEndedMessage(signedOut)).toBe("This device was signed out of your TANAW account from another device. Sign in again.");
    expect(sessionEndedMessage(apiError(401, { code: "session_expired", message: "Your session has expired. Sign in again." }))).toBe("Your session has expired. Sign in again.");
  });

  it("stays quiet for every other failure", () => {
    expect(sessionEndedMessage(apiError(401, "Invalid or expired token."))).toBeNull();
    expect(sessionEndedMessage(apiError(401, { code: "two_factor_code_invalid", message: "That code did not work." }))).toBeNull();
    expect(sessionEndedMessage(apiError(403, { code: "session_signed_out", message: "x" }))).toBeNull();
    expect(sessionEndedMessage(apiError(401, [{ msg: "field required" }]))).toBeNull();
    expect(sessionEndedMessage(new Error("network"))).toBeNull();
  });

  it("still reads the message of a coded error", () => {
    expect(getApiErrorMessage(apiError(404, "That device is already signed out."), "fallback")).toBe("That device is already signed out.");
  });
});

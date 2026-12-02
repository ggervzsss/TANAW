import { beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseAccountsQueryKey, enterpriseDisplayImageQueryKey, fetchEnterpriseDisplayImage } from "@/features/enterprise-accounts/services";
import { apiClient } from "@/shared/lib/apiClient";

vi.mock("@/shared/lib/apiClient", () => ({
  apiClient: { get: vi.fn() },
}));

describe("enterprise logo", () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset();
  });

  it("loads the logo through the authenticated client, at an address naming the upload's version", async () => {
    const blob = new Blob(["logo"], { type: "image/png" });
    vi.mocked(apiClient.get).mockResolvedValue({ data: blob, headers: { "content-type": "image/png" } });

    await expect(fetchEnterpriseDisplayImage("account/1", "0123456789abcdef")).resolves.toBe(blob);
    expect(apiClient.get).toHaveBeenCalledWith("/accounts/enterprises/account%2F1/display-image", { params: { v: "0123456789abcdef" }, responseType: "blob" });
  });

  it("refuses a response that is not a supported image", async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: new Blob(["<svg/>"], { type: "image/svg+xml" }), headers: { "content-type": "image/svg+xml" } });

    await expect(fetchEnterpriseDisplayImage("account-1", "0123456789abcdef")).rejects.toThrow("not a supported image");
  });

  it("keys the logo by its upload's version, under the enterprise accounts", () => {
    expect(enterpriseDisplayImageQueryKey("account-1", "0123456789abcdef")).toEqual([...enterpriseAccountsQueryKey, "account-1", "display-image", "0123456789abcdef"]);
  });
});

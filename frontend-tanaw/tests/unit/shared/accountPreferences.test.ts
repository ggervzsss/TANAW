import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, configureApiClientAuthentication } from "@/shared/lib/apiClient";
import { queryClient } from "@/shared/lib/queryClient";
import { accountPreferencesKey, loadAccountPreferences, updateAccountPreferences } from "@/shared/services/accountService";

const saved = { theme: "dark", textSize: "large" };

describe("account preferences", () => {
  let release: () => void = () => undefined;

  beforeEach(() => {
    release = configureApiClientAuthentication({ getAccountId: () => "admin-1", getAccessToken: () => "token", onAuthenticationFailure: () => undefined });
  });

  afterEach(() => {
    release();
    queryClient.clear();
    vi.restoreAllMocks();
  });

  it("shares one request between the theme and the display settings", async () => {
    const get = vi.spyOn(apiClient, "get").mockResolvedValue({ data: saved });
    const [theme, display] = await Promise.all([loadAccountPreferences(), loadAccountPreferences()]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(theme).toEqual(display);
    expect(theme.theme).toBe("dark");
    // Read again while fresh, the answer comes from the cache.
    await loadAccountPreferences();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("keeps each account's preferences apart", () => {
    expect(accountPreferencesKey("admin-1")).not.toEqual(accountPreferencesKey("staff-1"));
    expect(accountPreferencesKey(undefined)).toEqual(["account-preferences", "anonymous"]);
  });

  it("puts what the server saved in the cache, so the next reader does not see the old theme", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue({ data: saved });
    vi.spyOn(apiClient, "patch").mockResolvedValue({ data: { theme: "light", textSize: "large" } });
    await loadAccountPreferences();
    await updateAccountPreferences({ theme: "light" });
    expect(queryClient.getQueryData(accountPreferencesKey("admin-1"))).toMatchObject({ theme: "light" });
    expect((await loadAccountPreferences()).theme).toBe("light");
  });
});

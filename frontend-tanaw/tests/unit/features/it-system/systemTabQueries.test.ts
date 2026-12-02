import { describe, expect, it } from "vitest";
import { SYSTEM_TABS, systemTabQueries } from "../../../../src/features/it-system/model";

describe("System page loading by tab", () => {
  it("loads Activity only on its own tab", () => {
    expect(systemTabQueries("activity").activity).toBe(true);
    expect(systemTabQueries("email").activity).toBe(false);
    expect(systemTabQueries("settings").activity).toBe(false);
  });

  it("loads the last cleanup line only on Settings", () => {
    expect(systemTabQueries("settings").cleanup).toBe(true);
    expect(systemTabQueries("activity").cleanup).toBe(false);
    expect(systemTabQueries("email").cleanup).toBe(false);
  });

  it("keeps the Email log on every tab, for the tab bar's count of emails not delivered", () => {
    for (const tab of SYSTEM_TABS) expect(systemTabQueries(tab.value).emailLog).toBe(true);
  });
});

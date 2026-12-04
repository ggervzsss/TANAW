import { describe, expect, it } from "vitest";
import { portalPageShape } from "@/app/layouts/portal/portalPageShape";

describe("portal page skeleton shapes", () => {
  it("sketches each page in its own layout", () => {
    expect(portalPageShape("/admin/dashboard").variant).toBe("dashboard");
    expect(portalPageShape("/admin/requests").variant).toBe("split");
    expect(portalPageShape("/it/requests")).toMatchObject({ variant: "page", filters: 3, filterWidths: "compact", statusLine: false });
    expect(portalPageShape("/it/notifications").variant).toBe("list");
    expect(portalPageShape("/staff/notifications").variant).toBe("list");
  });

  it("keeps a table page's figures, filters and five-row page with its page controls", () => {
    expect(portalPageShape("/admin/enterprises")).toMatchObject({ variant: "page", figures: 3, filters: 5, rows: 5, pager: true });
    expect(portalPageShape("/staff/consolidated-reports")).toMatchObject({ variant: "page", tabs: 2, rows: 5, pager: true });
    expect(portalPageShape("/it/enterprises/ENT-001")).not.toHaveProperty("pager");
  });

  it("tells a record page from its list", () => {
    expect(portalPageShape("/admin/enterprises/ENT-001")).toMatchObject({ variant: "detail", back: true });
    expect(portalPageShape("/it/enterprises/ENT-001")).toMatchObject({ variant: "page", back: true, tabs: 3 });
  });

  it("uses the settings frame and the Help Center for every role and section", () => {
    expect(portalPageShape("/admin/settings").variant).toBe("settings");
    expect(portalPageShape("/staff/settings/appearance").variant).toBe("settings");
    expect(portalPageShape("/it/help").variant).toBe("help");
    expect(portalPageShape("/admin/help/admin-operations-center").variant).toBe("help");
  });

  it("falls back to a plain table page for an unknown address", () => {
    expect(portalPageShape("/admin/somewhere-new")).toEqual({ variant: "page" });
  });
});

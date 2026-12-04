import { describe, expect, it } from "vitest";
import { reportSubmitter, reportSubmitterAccountEmail, sentFromAccountLine, submitterSortName, SUBMITTER_NOT_RECORDED } from "@/features/reports/model/reportSubmitter";
import type { FinalReportSource } from "@/shared/types";

describe("report submitter", () => {
  it("reads the named person and the account the report came from, trimmed", () => {
    const report = { submittedBy: { name: "  Maria Santos ", position: " Front desk officer " }, submittedByAccount: { accountId: "account-plaza", email: " plaza@example.test " } };
    expect(reportSubmitter(report)).toEqual({ name: "Maria Santos", position: "Front desk officer" });
    expect(reportSubmitterAccountEmail(report)).toBe("plaza@example.test");
    expect(submitterSortName(report)).toBe("Maria Santos");
    expect(sentFromAccountLine("plaza@example.test")).toBe("Sent from the plaza@example.test account");
  });

  it("leaves the position out when none was given", () => {
    expect(reportSubmitter({ submittedBy: { name: "Ana Cruz" } })).toEqual({ name: "Ana Cruz", position: null });
    expect(reportSubmitter({ submittedBy: { name: "Ana Cruz", position: "   " } })).toEqual({ name: "Ana Cruz", position: null });
  });

  it("records nothing for a report sent before submitters were recorded, and never borrows a name", () => {
    for (const legacy of [{}, { submittedBy: null, submittedByAccount: null }, { submittedBy: { name: "  " } }, undefined, null]) {
      expect(reportSubmitter(legacy)).toBeNull();
      expect(reportSubmitterAccountEmail(legacy)).toBeNull();
      expect(submitterSortName(legacy)).toBeNull();
    }
    // The account alone does not name the person responsible.
    expect(reportSubmitter({ submittedBy: null, submittedByAccount: { accountId: "a", email: "plaza@example.test" } })).toBeNull();
    expect(SUBMITTER_NOT_RECORDED).toBe("Not recorded");
  });

  it("reads a consolidated report's source the same way", () => {
    const source = { id: "plaza-oct", submittedBy: { name: "Maria Santos", position: "Manager" }, submittedByAccount: null } as Partial<FinalReportSource>;
    expect(reportSubmitter(source)).toEqual({ name: "Maria Santos", position: "Manager" });
    expect(reportSubmitterAccountEmail(source)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  normalizeSubmitterText,
  rememberSubmitter,
  rememberedSubmitter,
  reportSubmitterFrom,
  reportSubmitterFromInput,
  submitterNameIssue,
  submitterPositionIssue,
} from "../../../../../../src/features/reports/model/report-submitter";

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}

describe("report submitter", () => {
  it("needs a name of at least two non-space characters", () => {
    for (const name of ["", "   ", "A", " B ", "\t"]) expect(submitterNameIssue(name)).toBe("Enter the full name of the person responsible for this report.");
    expect(submitterNameIssue("Al")).toBeNull();
    expect(submitterNameIssue("  Ana   Reyes ")).toBeNull();
  });

  it("caps the name at 120 characters and the position at 80", () => {
    expect(submitterNameIssue("N".repeat(120))).toBeNull();
    expect(submitterNameIssue("N".repeat(121))).toBe("Keep the name to 120 characters or fewer.");
    expect(submitterPositionIssue("")).toBeNull();
    expect(submitterPositionIssue("P".repeat(80))).toBeNull();
    expect(submitterPositionIssue("P".repeat(81))).toBe("Keep the position to 80 characters or fewer.");
  });

  it("trims what is typed and leaves out a blank position", () => {
    expect(normalizeSubmitterText("  Ana \t Liza  Reyes ")).toBe("Ana Liza Reyes");
    expect(reportSubmitterFromInput(" Ana  Reyes ", "  ")).toEqual({ name: "Ana Reyes", position: null });
    expect(reportSubmitterFromInput("Ana Reyes", " Front desk officer ")).toEqual({ name: "Ana Reyes", position: "Front desk officer" });
  });

  it("reads a recorded submitter and never makes one up", () => {
    expect(reportSubmitterFrom("Ana Reyes", null)).toEqual({ name: "Ana Reyes", position: null });
    expect(reportSubmitterFrom(null, "Front desk officer")).toBeNull();
    expect(reportSubmitterFrom("   ", null)).toBeNull();
    expect(reportSubmitterFrom(undefined, undefined)).toBeNull();
  });

  it("remembers the last name sent on this computer", () => {
    const storage = memoryStorage();
    expect(rememberedSubmitter(storage)).toBeNull();
    rememberSubmitter({ name: "Ana Reyes", position: "Front desk officer" }, storage);
    expect(rememberedSubmitter(storage)).toEqual({ name: "Ana Reyes", position: "Front desk officer" });
    storage.setItem("tanaw-report-last-submitter", "not json");
    expect(rememberedSubmitter(storage)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  normalizeSubmitterText,
  rememberSubmitter,
  rememberedSubmitter,
  reportSubmitterFrom,
  reportSubmitterFromInput,
  submitterFullName,
  submitterNameIssue,
  submitterPositionIssue,
} from "../../../../../../src/features/reports/model/report-submitter";

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}

describe("report submitter", () => {
  it("needs both the last name and the first name, and says which is missing", () => {
    for (const blank of ["", "   ", "\t"]) {
      expect(submitterNameIssue(blank, blank)).toBe("Enter the last name and first name of the person responsible for this report.");
      expect(submitterNameIssue(blank, "Ana")).toBe("Enter the last name of the person responsible for this report.");
      expect(submitterNameIssue("Reyes", blank)).toBe("Enter the first name of the person responsible for this report.");
    }
    expect(submitterNameIssue("Reyes", "Ana")).toBeNull();
    // A one-letter part is a real name part (an initial-only surname exists); it is accepted.
    expect(submitterNameIssue("O", "Li")).toBeNull();
  });

  it("caps each part of the name at 59 characters and the position at 80", () => {
    expect(submitterNameIssue("L".repeat(59), "F".repeat(59))).toBeNull();
    expect(submitterNameIssue("L".repeat(60), "Ana")).toBe("Keep the last name to 59 characters or fewer.");
    expect(submitterNameIssue("Reyes", "F".repeat(60))).toBe("Keep the first name to 59 characters or fewer.");
    expect(submitterPositionIssue("")).toBeNull();
    expect(submitterPositionIssue("P".repeat(80))).toBeNull();
    expect(submitterPositionIssue("P".repeat(81))).toBe("Keep the position to 80 characters or fewer.");
  });

  it("writes the full name first name first, trims what is typed and leaves out a blank position", () => {
    expect(normalizeSubmitterText("  Ana \t Liza  Reyes ")).toBe("Ana Liza Reyes");
    expect(submitterFullName(" Ana  Liza ", " Dela   Cruz")).toBe("Ana Liza Dela Cruz");
    expect(reportSubmitterFromInput(" Dela  Cruz ", " Ana  Liza ", "  ")).toEqual({ name: "Ana Liza Dela Cruz", firstName: "Ana Liza", lastName: "Dela Cruz", position: null });
    expect(reportSubmitterFromInput("Reyes", "Ana", " Front desk officer ")).toEqual({ name: "Ana Reyes", firstName: "Ana", lastName: "Reyes", position: "Front desk officer" });
  });

  it("reads a recorded submitter and never makes one up or splits a full name", () => {
    expect(reportSubmitterFrom("Ana Reyes", null)).toEqual({ name: "Ana Reyes", position: null });
    expect(reportSubmitterFrom("Ana Liza Dela Cruz", null, "Ana Liza", "Dela Cruz")).toEqual({ name: "Ana Liza Dela Cruz", firstName: "Ana Liza", lastName: "Dela Cruz", position: null });
    // The recorded full name is what shows, even if the parts read differently.
    expect(reportSubmitterFrom("Ana Reyes", null, "Ana", null)).toEqual({ name: "Ana Reyes", position: null });
    expect(reportSubmitterFrom(null, "Front desk officer", "Ana", "Reyes")).toBeNull();
    expect(reportSubmitterFrom("   ", null)).toBeNull();
    expect(reportSubmitterFrom(undefined, undefined)).toBeNull();
  });

  it("remembers the last name sent on this computer, with both parts", () => {
    const storage = memoryStorage();
    expect(rememberedSubmitter(storage)).toBeNull();
    rememberSubmitter({ name: "Ana Reyes", firstName: "Ana", lastName: "Reyes", position: "Front desk officer" }, storage);
    expect(rememberedSubmitter(storage)).toEqual({ name: "Ana Reyes", firstName: "Ana", lastName: "Reyes", position: "Front desk officer" });
    // A name remembered before the parts were asked for comes back as a full name alone.
    storage.setItem("tanaw-report-last-submitter", JSON.stringify({ name: "Neth", position: null }));
    expect(rememberedSubmitter(storage)).toEqual({ name: "Neth", position: null });
    storage.setItem("tanaw-report-last-submitter", "not json");
    expect(rememberedSubmitter(storage)).toBeNull();
  });
});

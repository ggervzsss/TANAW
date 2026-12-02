import { describe, expect, it } from "vitest";
import { isFloating, savedJustNow, unsavedChangesLine, unsavedChangesStatus } from "../../../../src/ui-kit/lib/unsavedChanges";

const messages = { message: "Unsaved changes in Security", savingMessage: "Saving settings...", savedMessage: "Settings saved." };

describe("unsaved changes bar", () => {
  it("reads the form's status from its edits and a save under way", () => {
    expect(unsavedChangesStatus({ dirty: false, busy: false })).toBe("saved");
    expect(unsavedChangesStatus({ dirty: true, busy: false })).toBe("dirty");
    expect(unsavedChangesStatus({ dirty: true, busy: true })).toBe("saving");
    expect(unsavedChangesStatus({ dirty: false, busy: true })).toBe("saving");
  });

  it("marks a save as just done only when saving ends with nothing left to save", () => {
    expect(savedJustNow("saving", "saved")).toBe(true);
    // A failed save goes back to the unsaved changes and is not marked.
    expect(savedJustNow("saving", "dirty")).toBe(false);
    // A discard empties the bar without a check.
    expect(savedJustNow("dirty", "saved")).toBe(false);
  });

  it("says what changed, then that it is saving, then that it is saved", () => {
    expect(unsavedChangesLine({ status: "dirty", justSaved: false, ...messages })).toEqual({ state: "dirty", line: "Unsaved changes in Security" });
    expect(unsavedChangesLine({ status: "saving", justSaved: false, ...messages })).toEqual({ state: "saving", line: "Saving settings..." });
    expect(unsavedChangesLine({ status: "saved", justSaved: true, ...messages })).toEqual({ state: "done", line: "Settings saved." });
  });

  it("has nothing to show once the saved check has gone, or when the page gives no saved message", () => {
    expect(unsavedChangesLine({ status: "saved", justSaved: false, ...messages })).toEqual({ state: "saved", line: "" });
    expect(unsavedChangesLine({ status: "saved", justSaved: true, message: "Unsaved changes", savingMessage: "Saving changes..." })).toEqual({ state: "saved", line: "" });
  });

  it("floats only once its holder has left its resting place", () => {
    expect(isFloating(120, 120)).toBe(false);
    expect(isFloating(120, 120.4)).toBe(false);
    expect(isFloating(-300, 14)).toBe(true);
  });
});

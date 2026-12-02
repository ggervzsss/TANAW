import { describe, expect, it } from "vitest";
import { isUndoShortcut } from "../../../../../../src/features/camera/utils/editor-shortcuts";

/** A stand-in element: `closest` matches when the element is a text field. */
const element = (textField: boolean) => ({ closest: () => (textField ? {} : null) }) as unknown as EventTarget;

const press = (key: string, modifiers: Partial<Record<"ctrlKey" | "metaKey" | "shiftKey" | "altKey", boolean>> = {}, target: EventTarget | null = element(false)) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
  target,
});

describe("counting area editor shortcuts", () => {
  it("treats Ctrl+Z and Cmd+Z as undo", () => {
    expect(isUndoShortcut(press("z", { ctrlKey: true }))).toBe(true);
    expect(isUndoShortcut(press("Z", { ctrlKey: true }))).toBe(true);
    expect(isUndoShortcut(press("z", { metaKey: true }))).toBe(true);
  });

  it("ignores plain Z, redo and other modifier combinations", () => {
    expect(isUndoShortcut(press("z"))).toBe(false);
    expect(isUndoShortcut(press("z", { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isUndoShortcut(press("z", { ctrlKey: true, altKey: true }))).toBe(false);
    expect(isUndoShortcut(press("y", { ctrlKey: true }))).toBe(false);
  });

  it("leaves undo inside text fields to the field", () => {
    expect(isUndoShortcut(press("z", { ctrlKey: true }, element(true)))).toBe(false);
    expect(isUndoShortcut(press("z", { ctrlKey: true }, null))).toBe(true);
  });
});

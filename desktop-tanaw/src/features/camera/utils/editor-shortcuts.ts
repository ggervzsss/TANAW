type ShortcutEvent = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"> & { target: EventTarget | null };

/** True when the key press is a text field's own, so typing keeps the field's undo. */
function isTextEntry(target: EventTarget | null) {
  if (!target || typeof (target as Element).closest !== "function") return false;
  return Boolean((target as Element).closest('input, textarea, select, [contenteditable="true"]'));
}

/** Ctrl+Z (Cmd+Z on macOS) in the counting area editor, outside text fields. */
export function isUndoShortcut(event: ShortcutEvent) {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z" && !isTextEntry(event.target);
}

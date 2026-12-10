import { useCallback, useEffect, useRef, useState } from "react";

/** How long a button keeps its check after the action went through. */
export const SUCCESS_FLASH_MS = 1600;

/**
 * The state behind Button's `succeeded`: call `flash()` once the action is confirmed (the server
 * answered, the clipboard took the text) and `succeeded` holds true for a moment, then clears.
 * Pressing again restarts it. Nothing is shown ahead of the confirmation.
 */
export function useSuccessFlash(ms = SUCCESS_FLASH_MS) {
  const [succeeded, setSucceeded] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const flash = useCallback(() => {
    window.clearTimeout(timer.current);
    setSucceeded(true);
    timer.current = window.setTimeout(() => setSucceeded(false), ms);
  }, [ms]);
  return [succeeded, flash] as const;
}

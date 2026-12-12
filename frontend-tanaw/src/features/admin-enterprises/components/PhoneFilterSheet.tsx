import { SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, ModalPortal, cn, useDialogFocus } from "@/shared/ui-kit";
import { GlassMorph } from "@/shared/ui-kit/components/GlassMorph";
import { useAnchoredPosition } from "@/shared/ui-kit/lib/anchoredPosition";
import { useIsPhone } from "@/shared/ui-kit/lib/media";
import { PHONE_MEDIA_QUERY } from "../hooks/useMediaQuery";
import "./phoneFilterSheet.css";

type PhoneFilterSheetProps = {
  /** How many filters differ from their defaults, shown on the Filters button. */
  activeCount: number;
  /** The filter controls. From 48rem up they sit inline in the parent's grid, exactly as before. */
  children: ReactNode;
  /** Resets every filter; offered in the sheet while any is active. */
  onClear?: () => void;
  /** What the filters narrow, for the sheet's caption ("enterprises", "requests"). */
  noun: string;
  /** The live result count line, repeated at the foot of the sheet so the effect of a choice shows. */
  resultLabel?: string;
  className?: string;
};

/**
 * On phones the filters fold behind a "Filters" button next to the search and open in a panel
 * anchored to it (lib/anchoredPosition.ts, as every popover is): it grows out of the button, below it
 * or above it as the room allows, its right edge on the button's, and never past the screen's edges. From 48rem up the same
 * controls stay inline (their wrapper is `display: contents`), so desktop and tablet layouts are
 * unchanged. While the panel is open its controls render in a portal above the page and topbar, and
 * nowhere else, so no control or text is ever on the page twice. The panel keeps focus inside, closes
 * on Escape, a tap outside it, the close button or Done, and returns focus to the button. On phones
 * it is a pane of the shared glass that grows out of the button and goes back into it (GlassMorph);
 * the controls return inline only once it has gone, so they are never on the page twice.
 *
 * Kit candidate: a shared phone filter panel. It lives here until the UI kit offers one.
 */
export function PhoneFilterSheet({ activeCount, children, onClear, noun, resultLabel, className }: PhoneFilterSheetProps) {
  const [open, setOpen] = useState(false);
  // Whether the panel is on screen, its close included: the inline controls wait until it has gone.
  const [shown, setShown] = useState(false);
  const isPhone = useIsPhone();
  const panelRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  const close = useCallback(() => setOpen(false), []);
  useDialogFocus(panelRef, close, open);
  useAnchoredPosition(open, toggleRef, panelRef, "right");

  // Leaving phone width (a rotated tablet, a resized window) puts the controls back inline.
  useEffect(() => {
    if (!open || typeof window.matchMedia !== "function") return undefined;
    const query = window.matchMedia(PHONE_MEDIA_QUERY);
    const onChange = () => {
      if (!query.matches) setOpen(false);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [open]);

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        className={cn("tanaw-phone-filters__toggle", className)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setShown(true);
          setOpen(true);
        }}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        <span className="tanaw-phone-filters__label">Filters</span>
        {activeCount > 0 && (
          <span className="tanaw-phone-filters__count">
            <span className="sr-only">, </span>
            {activeCount}
            <span className="sr-only"> on</span>
          </span>
        )}
      </button>
      <AnimatePresence onExitComplete={() => setShown(false)}>
        {open && (
          <GlassMorph key="filters" panelRef={panelRef} origin={() => toggleRef.current} radius={28} enabled={isPhone}>
            {(glass, host, present) => (
              <ModalPortal lockScroll>
                {present && <div aria-hidden="true" className="tanaw-phone-filters__scrim" onClick={close} />}
                <div ref={panelRef} id={panelId} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={cn("tanaw-phone-filters__sheet", host)}>
                  {glass}
                  <div className="tanaw-phone-filters__head">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 id={titleId} className="m-0 text-(length:--tanaw-fs-heading,1.25rem) font-[650] text-(--tanaw-text)">
                          Filters
                        </h2>
                        <p className="mt-0.5 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">Choose which {noun} to show.</p>
                      </div>
                      <button type="button" aria-label="Close filters" onClick={close} className="tanaw-phone-filters__close">
                        <X size={18} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="tanaw-phone-filters__body">{children}</div>
                  <div className="tanaw-phone-filters__foot">
                    {resultLabel && <p className="min-w-0 flex-1 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text) tabular-nums">{resultLabel}</p>}
                    {onClear && activeCount > 0 && (
                      <Button variant="ghost" onClick={onClear} className="min-h-11">
                        Clear
                      </Button>
                    )}
                    <Button onClick={close} className="min-h-11">
                      Done
                    </Button>
                  </div>
                </div>
              </ModalPortal>
            )}
          </GlassMorph>
        )}
      </AnimatePresence>
      {!open && !shown && <div className="tanaw-phone-filters__inline">{children}</div>}
    </>
  );
}

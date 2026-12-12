import { Check, LoaderCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../components/Button";
import { LiquidGlassFilter } from "../components/LiquidGlass";
import { cn } from "../lib/cn";
import { useGlassMirror, useLiquidGlass } from "../lib/liquidGlassMap";
import { easeOut } from "../lib/motion";
import { isFloating, SAVED_NOTICE_MS, savedJustNow, unsavedChangesLine, type UnsavedChangesStatus } from "../lib/unsavedChanges";
import "./UnsavedChangesBar.css";

export type UnsavedChangesBarProps = {
  /** Where the form stands (unsavedChangesStatus): the bar shows its buttons while dirty or saving. */
  status: UnsavedChangesStatus;
  /** The status line while there are unsaved changes, such as "Unsaved changes in Security". */
  message: string;
  /**
   * What a phone shows in place of `message`, so the bar keeps to one row ("Unsaved changes" by
   * default); screen readers still hear `message`, and the page marks where the changes are.
   */
  shortMessage?: string;
  /** The status line while saving, such as "Saving settings...". */
  savingMessage: string;
  /** The status line shown with a green check for a moment after a save goes through; none when left out. */
  savedMessage?: string;
  /** The save button's label. */
  saveLabel: ReactNode;
  /**
   * What the narrowest phones (under 360px) show on the save button: by default the first word of a
   * text `saveLabel` ("Save settings" shows "Save"). Its accessible name stays `saveLabel`, so keep it
   * a word the label begins with.
   */
  shortSaveLabel?: string;
  /** The form the save button submits, by id. Without it the button calls `onSave`. */
  formId?: string;
  onSave?: () => void;
  saveDisabled?: boolean;
  onDiscard: () => void;
  /** Whether Discard shows beside the save button (it is disabled while saving). */
  showDiscard?: boolean;
  discardLabel?: string;
  /**
   * The id of the content the bar floats over. Firefox, which cannot bend a backdrop, shows a bent
   * live copy of it instead; without it Firefox shows the clear glass that Safari shows.
   */
  mirrorSourceId?: string;
  /**
   * Where keyboard focus goes when the buttons leave (after a save or a discard) while focus was in
   * the bar, so keyboard users stay in the form. Left out, focus is not moved.
   */
  returnFocusTo?: () => HTMLElement | null | undefined;
  /** Sets where the bar rests and floats (the --unsaved-bar-* custom properties, UnsavedChangesBar.css). */
  className?: string;
};

/**
 * The floating unsaved-changes bar: a compact pill of liquid glass with a status dot and what
 * changed, Discard, and the save action. It shows only while something is unsaved (or saving), and
 * after a save a green check says so for a moment, then that fades too. The status line stays
 * mounted as a live region, so screen readers hear each change.
 *
 * Render it where it should rest, as a child of the element it floats over (in the page's flow,
 * where it takes no room). It is one sticky element, never moved or copied: it rests in its place
 * with no surface of its own, and as the page scrolls it stays just under the topbar (or the top of
 * its scrolling panel), where its glass fades in while it floats over the content. Its position and
 * padding never change between the two, so nothing jumps; only the glass comes and goes. While it
 * floats, the page's scroll padding keeps a focused field from landing under it.
 *
 * A page shows one bar at a time: the glass filter has one fixed id (lib/liquidGlassMap.ts).
 */
export function UnsavedChangesBar({
  status,
  message,
  shortMessage = "Unsaved changes",
  savingMessage,
  savedMessage,
  saveLabel,
  shortSaveLabel,
  formId,
  onSave,
  saveDisabled = false,
  onDiscard,
  showDiscard = true,
  discardLabel = "Discard",
  mirrorSourceId,
  returnFocusTo,
  className,
}: UnsavedChangesBarProps) {
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  const [holder, setHolder] = useState<HTMLDivElement | null>(null);
  const [pane, setPane] = useState<HTMLDivElement | null>(null);
  const floating = useFloating(anchor, holder);
  // The glass bends what is behind it (lib/liquidGlassMap.ts): through its backdrop in Chromium-based
  // browsers, through a live mirror of the content in Firefox.
  const glass = useLiquidGlass(pane, { mirror: Boolean(mirrorSourceId) });
  const mirror = useRef<HTMLSpanElement>(null);
  useGlassMirror(mirror, glass?.mode === "mirror" && floating, mirrorSourceId);

  const justSaved = useJustSaved(status);
  const { state, line } = unsavedChangesLine({ status, justSaved, message, savingMessage, savedMessage });
  const saving = status === "saving";
  const showButtons = status !== "saved";
  const shortSave = shortSaveLabel ?? (typeof saveLabel === "string" ? saveLabel.split(" ")[0] : undefined);
  const save =
    shortSave && shortSave !== saveLabel ? (
      <>
        <span className="tanaw-unsaved-bar__save">{saveLabel}</span>
        <span aria-hidden="true" className="tanaw-unsaved-bar__save-short">
          {shortSave}
        </span>
      </>
    ) : (
      saveLabel
    );

  // When the buttons leave after a save or a discard, keep keyboard users in the form rather than
  // dropping focus to the page.
  const hadFocus = useRef(false);
  useEffect(() => {
    if (showButtons || !hadFocus.current) return;
    hadFocus.current = false;
    if (!returnFocusTo) return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected && !pane?.contains(active)) return;
    returnFocusTo()?.focus();
  }, [showButtons, returnFocusTo, pane]);

  return (
    <>
      <span ref={setAnchor} aria-hidden="true" className="tanaw-unsaved-bar-anchor" />
      <div ref={setHolder} className={cn("tanaw-unsaved-bar", className)} data-floating={floating || undefined}>
        {glass?.mode === "mirror" && mirrorSourceId && (
          <span
            ref={mirror}
            aria-hidden="true"
            className="tanaw-unsaved-bar__mirror"
            style={{ width: glass.width, height: glass.height, backgroundImage: `-moz-element(#${mirrorSourceId})` }}
          />
        )}
        <div
          ref={setPane}
          className="tanaw-unsaved-bar__pane"
          data-refraction={glass?.mode}
          onFocus={() => {
            hadFocus.current = true;
          }}
          onBlur={(event) => {
            const next = event.relatedTarget;
            if (next instanceof Node && !event.currentTarget.contains(next)) hadFocus.current = false;
          }}
        >
          <div className="tanaw-unsaved-bar__actions" data-status={state}>
            <p role="status" className="tanaw-unsaved-bar__status">
              <AnimatePresence initial={false} mode="popLayout">
                {line && (
                  <motion.span
                    key={state}
                    className="tanaw-unsaved-bar__line"
                    title={line}
                    initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.2, ease: easeOut }, transitionEnd: { filter: "none" } }}
                    exit={{ opacity: 0, y: -4, filter: "blur(2px)", transition: { duration: 0.14, ease: easeOut } }}
                  >
                    <span className="tanaw-unsaved-bar__mark" aria-hidden="true">
                      {state === "saving" ? (
                        <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" />
                      ) : state === "done" ? (
                        <Check size={14} strokeWidth={2.75} />
                      ) : (
                        <span className="tanaw-unsaved-bar__dot" />
                      )}
                    </span>
                    <span className="tanaw-unsaved-bar__text" data-has-short={(state === "dirty" && shortMessage !== line) || undefined}>
                      {line}
                    </span>
                    {state === "dirty" && shortMessage !== line && (
                      <span aria-hidden="true" className="tanaw-unsaved-bar__short">
                        {shortMessage}
                      </span>
                    )}
                  </motion.span>
                )}
              </AnimatePresence>
            </p>
            <AnimatePresence initial={false}>
              {showButtons && (
                <motion.div
                  key="buttons"
                  className="tanaw-unsaved-bar__buttons"
                  initial={{ opacity: 0, x: 8, scale: 0.97 }}
                  animate={{ opacity: 1, x: 0, scale: 1, transition: { duration: 0.22, ease: easeOut } }}
                  exit={{ opacity: 0, x: 8, scale: 0.97, transition: { duration: 0.16, ease: easeOut } }}
                >
                  {showDiscard && (
                    <Button type="button" variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
                      {discardLabel}
                    </Button>
                  )}
                  {formId ? (
                    <Button type="submit" form={formId} size="sm" loading={saving} disabled={saveDisabled}>
                      {save}
                    </Button>
                  ) : (
                    <Button type="button" size="sm" loading={saving} disabled={saveDisabled} onClick={onSave}>
                      {save}
                    </Button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
        {glass && <LiquidGlassFilter glass={glass} />}
      </div>
    </>
  );
}

/**
 * True for a moment after a save goes through (saving, then nothing left to save), so the bar can
 * mark the finish with a green check before it empties. A failed save goes back to unsaved changes
 * and shows nothing.
 */
function useJustSaved(status: UnsavedChangesStatus) {
  const [previous, setPrevious] = useState(status);
  const [justSaved, setJustSaved] = useState(false);
  if (previous !== status) {
    setPrevious(status);
    setJustSaved(savedJustNow(previous, status));
  }
  useEffect(() => {
    if (!justSaved) return undefined;
    const timer = window.setTimeout(() => setJustSaved(false), SAVED_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [justSaved]);
  return justSaved;
}

/**
 * True while the sticky holder has left its resting place to stay in view (it sits lower than the
 * anchor just before it), whichever element scrolls: the window, the page area or a panel.
 */
function useFloating(anchor: HTMLElement | null, holder: HTMLElement | null) {
  const [floating, setFloating] = useState(false);
  useEffect(() => {
    if (!anchor || !holder) return undefined;
    let frame = 0;
    const measure = () => {
      frame = 0;
      setFloating(isFloating(anchor.getBoundingClientRect().top, holder.getBoundingClientRect().top));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    };
  }, [anchor, holder]);
  return floating;
}

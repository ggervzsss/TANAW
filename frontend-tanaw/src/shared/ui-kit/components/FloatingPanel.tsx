import { motion, useIsPresent, useTransform } from "motion/react";
import { useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";
import { useOriginMorph } from "../lib/originMorph";
import { GlassSurface } from "./GlassSurface";

/** The panel's corners (GlassSurface.css .tanaw-floating-panel). */
const PANEL_RADIUS_REM = 1.25;

const rootFontSize = () => (typeof document === "undefined" ? 16 : Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);

type FloatingPanelProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  /** The control it grows out of and goes back into, such as the topbar icon that opened it. */
  origin: () => Element | null | undefined;
  /** A press on the dim around it: close it. */
  onDismiss: () => void;
  children: ReactNode;
  /** The panel's own element, for a focus trap. */
  panelRef?: RefObject<HTMLDivElement | null>;
  /**
   * Render it where it stands rather than at the end of the page: for a panel that is not a dialog
   * (no focus trap), so Tab still moves from its control into it.
   */
  inline?: boolean;
};

/**
 * A phone panel that floats 8px under the topbar, a gutter in from either side: alerts and
 * notifications. It is a pane of the shared glass (GlassSurface) that grows out of the topbar icon
 * that opened it and, closed, goes back into it (lib/originMorph.ts), over a light dim that deepens
 * and lifts with it. Use it as (or inside) the direct child of an AnimatePresence, so it can play
 * its close out before it goes.
 */
export function FloatingPanel({ origin, onDismiss, children, panelRef, inline = false, className, ...rest }: FloatingPanelProps) {
  const ownRef = useRef<HTMLDivElement>(null);
  const shellRef = panelRef ?? ownRef;
  const contentRef = useRef<HTMLDivElement>(null);
  const [radius] = useState(() => PANEL_RADIUS_REM * rootFontSize());
  const morph = useOriginMorph({ panelRef: shellRef, contentRef, origin, radius, enabled: true });
  const dim = useTransform(morph.progress, [0, 1], [0, 1], { clamp: true });
  // Closing, the dim lifts and stops taking presses at once, so the page is usable while the glass goes.
  const present = useIsPresent();
  const panel = (
    <>
      <motion.div aria-hidden="true" data-floating-panel-scrim="" className="tanaw-floating-scrim" style={{ opacity: dim, pointerEvents: present ? undefined : "none" }} onPointerDown={onDismiss} />
      <div ref={shellRef} data-floating-panel="" data-glass-panel="" className={cn("tanaw-floating-panel", className)} {...rest}>
        <GlassSurface radius={radius} frame={morph.frame} />
        <div ref={contentRef} className="tanaw-floating-panel__content">
          {children}
        </div>
      </div>
    </>
  );
  return inline ? panel : createPortal(panel, document.body);
}

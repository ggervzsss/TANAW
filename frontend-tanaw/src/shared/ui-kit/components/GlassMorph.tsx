import { useIsPresent } from "motion/react";
import type { ReactNode, RefObject } from "react";
import { useOriginMorph } from "../lib/originMorph";
import { GlassSurface } from "./GlassSurface";

type GlassMorphProps = {
  /** The popover, at its open size and place. */
  panelRef: RefObject<HTMLElement | null>;
  /** The control it opens from: it grows out of it and goes back into it. */
  origin: () => Element | null | undefined;
  /** The popover's corner radius when open, in px. */
  radius: number;
  /** Phones: on. Elsewhere the popover is drawn and moves exactly as before. */
  enabled: boolean;
  /**
   * The popover itself, given the pane of glass to put first inside it (null when not enabled), the
   * class that clears its own surface for the glass, and whether it is still open (false while it
   * goes back into its control: a layer catching taps outside it should step aside by then).
   */
  children: (glass: ReactNode, host: string | undefined, present: boolean) => ReactNode;
};

/**
 * A popover on phones (a picker, a select's list, the filters, a place search) in the shared glass,
 * growing out of the control that opened it and going back into it on close (lib/originMorph.ts):
 * its own surface steps aside for a pane of glass (GlassSurface) that follows the growth, and its
 * content fades in over it, clipped to it. Its markup stays as it is. Render it as the direct child of
 * an AnimatePresence so the close plays out.
 */
export function GlassMorph({ panelRef, origin, radius, enabled, children }: GlassMorphProps) {
  const morph = useOriginMorph({ panelRef, origin, radius, enabled, clipChildren: true, followMoves: true });
  const present = useIsPresent();
  return <>{children(enabled ? <GlassSurface radius={radius} frame={morph.frame} fixed /> : null, enabled ? "tanaw-glass-host" : undefined, present)}</>;
}

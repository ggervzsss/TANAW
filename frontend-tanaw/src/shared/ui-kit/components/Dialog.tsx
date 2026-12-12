import { X } from "lucide-react";
import { motion, useDragControls, useIsPresent, useTransform } from "motion/react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { useDialogFocus } from "../lib/focus-trap";
import { isFling } from "../lib/gesture";
import { useIsPhone } from "../lib/media";
import { dialogIn, easeOut, prefersReducedMotion, sheetIn, sheetSpring } from "../lib/motion";
import { useOriginMorph } from "../lib/originMorph";
import { recentPress, recentPressControl, transformOriginFor } from "../lib/press-origin";
import { useLiquidGlass, usePlainGlass } from "../lib/liquidGlassMap";
import { MorphShape } from "./GlassSurface";
import { LiquidGlassFilter } from "./LiquidGlass";
import { ModalPortal } from "./ModalPortal";

export type DialogSize = "sm" | "md" | "lg" | "xl" | "2xl" | "full";

export type DialogProps = {
  title: ReactNode;
  /** Used as the accessible name when the title is not plain text. */
  ariaLabel?: string;
  /** A small label above the title, such as a record number. */
  eyebrow?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Actions, right-aligned: secondary before primary. */
  footer?: ReactNode;
  onClose: () => void;
  /** sm 28rem, md 36rem (default), lg 48rem, xl 64rem, 2xl 75rem, full 90rem. */
  size?: DialogSize;
  /** Accessible name of the close button. */
  closeLabel?: string;
  /** Whether a click on the backdrop closes it (on by default). */
  closeOnBackdrop?: boolean;
  /**
   * "thread" signs the title with the short civic line (green, Seal Gold, green) over a faint green
   * wash; "danger" fades a thin red edge across the top over a faint red wash, for destructive
   * confirmations.
   */
  accent?: "none" | "thread" | "danger";
  /** A tinted round badge above the title, such as the warning on a confirmation; its tint follows the accent. */
  icon?: ReactNode;
  /** Extra classes for the panel. Set the width with size: a max width here would clash with it. */
  className?: string;
  /** Classes for the scrolling body. */
  bodyClassName?: string;
  /** A selector for the element to focus when it opens, such as the first input; the panel otherwise. */
  initialFocus?: string;
  /**
   * On phones, whether the sheet can be pulled down by its header (or flicked) to close, like a tap
   * on the scrim. On by default where the scrim closes it and the dialog is not a danger confirmation.
   */
  dragToDismiss?: boolean;
  /**
   * On phones, whether the actions float over the foot of the sheet in a capsule of glass (on by
   * default). Off, they sit in a bar along the foot, stacked full width: for a full-screen document
   * whose own styles lay out its several actions.
   */
  floatingActions?: boolean;
};

const sizes: Record<DialogSize, string> = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
  "2xl": "max-w-300",
  full: "max-w-360",
};

type ScrollEdges = { top: boolean; bottom: boolean };

/** A phone sheet's corners: 24px along the top (rounded-t-3xl), square on the foot of the screen. */
const SHEET_RADIUS_REM = 1.5;

const backdropFade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.24, ease: easeOut } } as const;

/**
 * Tracks whether the body is scrolled away from its top and whether more content waits below, so the
 * header and footer draw their hairline only when content actually passes under them.
 */
/**
 * The floating action capsule's height, kept on the sheet as --dialog-actions-height, so the body
 * leaves that much room below its last field, and a field scrolled into view (focus, validation)
 * stops clear of the capsule rather than under it.
 */
function useFloatingActions(panel: { readonly current: HTMLElement | null }, actions: HTMLElement | null) {
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node || !actions || typeof ResizeObserver === "undefined") return undefined;
    const update = () => node.style.setProperty("--dialog-actions-height", `${actions.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(actions);
    return () => {
      observer.disconnect();
      node.style.removeProperty("--dialog-actions-height");
    };
  }, [panel, actions]);
}

function useScrollEdges(body: { readonly current: HTMLElement | null }): ScrollEdges {
  const [edges, setEdges] = useState<ScrollEdges>({ top: false, bottom: false });
  useEffect(() => {
    const node = body.current;
    if (!node) return undefined;
    const update = () => {
      const top = node.scrollTop > 2;
      const bottom = node.scrollTop + node.clientHeight < node.scrollHeight - 2;
      setEdges((current) => (current.top === top && current.bottom === bottom ? current : { top, bottom }));
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resize?.observe(node);
    for (const child of Array.from(node.children)) resize?.observe(child);
    const mutations = typeof MutationObserver === "undefined" ? null : new MutationObserver(update);
    mutations?.observe(node, { childList: true, subtree: true });
    return () => {
      node.removeEventListener("scroll", update);
      resize?.disconnect();
      mutations?.disconnect();
    };
  }, [body]);
  return edges;
}

/**
 * A modal dialog: a raised panel with 24px corners floating over a softly blurred, green-tinted scrim.
 * The title is set in the display font; the body scrolls between a header and a footer whose hairlines
 * appear only when content passes under them. It rises into place with a soft spring and leaves faster.
 * Focus stays inside while it is open; Escape and the close button close it.
 *
 * On phones (under 640px) it becomes a bottom sheet: full width with 24px top corners, as tall as
 * its content up to the screen below the status bar, rising from the bottom edge. Its actions float
 * over the foot of the sheet in a capsule of glass (useFloatingActions), 12px in from its edges and
 * clear of the home indicator: the secondary action first, the primary taking the larger share. The
 * body keeps room below its last field for the capsule, and scrolls a focused field clear of it.
 *
 * A sheet opened by a press grows out of the control that was pressed (a button, a row, a field) and
 * goes back into it on close (lib/originMorph.ts): its shape (MorphShape) springs from the control's
 * box to the sheet's, corners and all, while the sheet's content fades in over it, clipped to it, and
 * the dim deepens with it. Opened any other way (a timer, the page), or with reduced motion, it rises
 * from the foot of the screen as before.
 */
export function Dialog({
  title,
  ariaLabel,
  eyebrow,
  description,
  children,
  footer,
  onClose,
  size = "md",
  closeLabel = "Close dialog",
  closeOnBackdrop = true,
  accent = "none",
  icon,
  className,
  bodyClassName,
  initialFocus,
  dragToDismiss,
  floatingActions = true,
}: DialogProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  useDialogFocus(panelRef, onClose, true, initialFocus);
  const edges = useScrollEdges(bodyRef);
  const asSheet = useIsPhone();
  const dragControls = useDragControls();
  const draggable = asSheet && (dragToDismiss ?? (closeOnBackdrop && accent !== "danger"));
  // On phones the actions float in glass that bends what scrolls beneath it where the browser can.
  const floating = asSheet && floatingActions && Boolean(footer);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  useFloatingActions(panelRef, floating ? actions : null);
  const plainGlass = usePlainGlass();
  const glass = useLiquidGlass(floating ? actions : null, { mirror: false, enabled: floating && !plainGlass });
  const glassId = `tanaw-dialog-glass-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // The control that opened it, read once: a phone sheet grows out of it and goes back into it.
  const [origin] = useState(() => (asSheet && !prefersReducedMotion() ? recentPressControl() : null));
  const morphing = asSheet && origin !== null;
  const [sheetRadius] = useState(() => SHEET_RADIUS_REM * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
  const morph = useOriginMorph({ panelRef, contentRef: panelRef, origin: () => origin, radius: { top: sheetRadius, bottom: 0 }, enabled: morphing });
  const scrim = useTransform(morph.progress, [0, 1], [0, 1], { clamp: true });
  const present = useIsPresent();

  // Origin awareness: the panel grows out of the spot that opened it (a row, a button), not the
  // middle of the screen. Measured before the first frame, so the entrance starts from there.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || asSheet) return;
    // The panel keeps that origin for its exit, so it also settles back toward where it came from.
    panel.style.transformOrigin = transformOriginFor(panel.getBoundingClientRect(), recentPress());
  }, [asSheet]);

  return (
    <ModalPortal lockScroll>
      <motion.div
        className={cn(
          "tanaw-dialog-backdrop fixed inset-0 z-1300 flex min-h-dvh items-center justify-center overflow-y-auto overscroll-contain p-4 max-sm:items-end max-sm:px-0 max-sm:pt-[max(0.75rem,env(safe-area-inset-top))] max-sm:pb-(--tanaw-keyboard-inset) sm:p-6",
          morphing && "tanaw-dialog-backdrop--morph",
          // Going back into its control, the page under it can be used at once.
          morphing && !present && "pointer-events-none",
        )}
        // Growing out of a control, the dim follows the sheet's growth instead (the scrim below);
        // fading this whole layer would fade the sheet with it.
        {...(morphing ? {} : backdropFade)}
        onPointerDown={(event) => {
          if (closeOnBackdrop && event.target === event.currentTarget) onClose();
        }}
      >
        {morphing && <motion.div aria-hidden="true" data-dialog-scrim className="tanaw-dialog-scrim" style={{ opacity: scrim }} />}
        {morphing && <MorphShape frame={morph.frame} />}
        <motion.section
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabel ? undefined : titleId}
          aria-label={ariaLabel}
          aria-describedby={description ? descriptionId : undefined}
          tabIndex={-1}
          {...(asSheet ? (morphing ? {} : sheetIn) : dialogIn)}
          // A sheet follows a finger pulling its header down and stretches a little if pulled up; let
          // go, a flick or a pull past a third of its height closes it (lib/gesture.ts), anything less
          // springs back. Closing carries on from where it was let go.
          drag={draggable ? "y" : false}
          dragListener={false}
          dragControls={dragControls}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.06, bottom: 0.9 }}
          dragSnapToOrigin
          dragTransition={{ bounceStiffness: sheetSpring.stiffness, bounceDamping: sheetSpring.damping }}
          onDragEnd={(_event, info) => {
            const height = panelRef.current?.offsetHeight ?? 0;
            if (isFling({ offset: info.offset.y, velocity: info.velocity.y, distance: height / 3 })) onClose();
          }}
          data-dialog
          data-sheet={asSheet || undefined}
          className={cn(
            "tanaw-dialog relative my-auto flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-tanaw-2xl border border-(--tanaw-border-soft) bg-(--tanaw-surface-raised) shadow-tanaw-dialog outline-none sm:max-h-[calc(100dvh-3rem)]",
            sizes[size],
            "max-sm:mt-auto max-sm:mb-0 max-sm:max-h-[calc(var(--tanaw-visual-height,100dvh)-max(0.75rem,env(safe-area-inset-top)))] max-sm:max-w-none max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0",
            className,
          )}
        >
          {accent === "danger" && (
            <div aria-hidden="true" data-dialog-accent="danger" className="h-0.75 shrink-0 bg-[linear-gradient(90deg,transparent,var(--tanaw-danger)_22%,var(--tanaw-danger)_78%,transparent)]" />
          )}
          {accent !== "none" && (
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-x-0 top-0 h-36",
                accent === "danger" ? "bg-[linear-gradient(180deg,var(--tanaw-tonal-danger),transparent)]" : "bg-[linear-gradient(180deg,var(--tanaw-selected-bg),transparent)]",
              )}
            />
          )}
          {draggable && <span aria-hidden="true" data-sheet-grip className="tanaw-sheet-grip" />}
          <header
            data-scrolled={edges.top || undefined}
            data-drag-handle={draggable || undefined}
            onPointerDown={(event) => {
              if (!draggable || (event.target as Element).closest("button, a, input, select, textarea")) return;
              dragControls.start(event);
            }}
            className="relative flex shrink-0 items-start justify-between gap-5 border-b border-transparent px-7 pt-6 pb-5 transition-colors duration-200 ease-tanaw-out data-scrolled:border-(--tanaw-border-soft) data-drag-handle:touch-none max-sm:gap-3 max-sm:px-5 max-sm:pt-4 max-sm:pb-3"
          >
            <div className="min-w-0">
              {icon && (
                <span
                  aria-hidden="true"
                  data-dialog-icon={accent === "danger" ? "danger" : "accent"}
                  className={cn(
                    "tanaw-dialog-icon mb-4 flex size-12 items-center justify-center rounded-full ring-8 [&_svg]:size-5.5",
                    accent === "danger"
                      ? "bg-(--tanaw-tonal-danger-hover) text-(--tanaw-danger) ring-(--tanaw-tonal-danger)"
                      : "bg-(--tanaw-selected-bg) text-(--tanaw-accent-ink) ring-[color-mix(in_srgb,var(--tanaw-selected-bg)_55%,transparent)]",
                  )}
                >
                  {icon}
                </span>
              )}
              {eyebrow && <p className="mb-1.5 text-(length:--tanaw-fs-meta) font-semibold text-(--tanaw-gold-ink) tabular-nums">{eyebrow}</p>}
              <h2 id={titleId} className="font-display text-(length:--tanaw-fs-heading-lg) leading-tight font-bold tracking-[-0.015em] wrap-break-word text-(--tanaw-text) max-sm:text-(length:--tanaw-fs-heading)">
                {title}
              </h2>
              {accent === "thread" && <span aria-hidden="true" data-dialog-accent="thread" className="tanaw-civic-line tanaw-civic-line--short mt-3" />}
              {description && (
                <p id={descriptionId} className="mt-2.5 max-w-[62ch] text-(length:--tanaw-fs-body) leading-relaxed text-(--tanaw-text-muted) max-sm:mt-2 max-sm:text-(length:--tanaw-fs-sub) max-sm:leading-normal">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label={closeLabel}
              onClick={onClose}
              className="tanaw-dialog-close -mt-0.5 -mr-2 flex size-10 shrink-0 pointer-coarse:-mt-1.5 pointer-coarse:size-11 items-center justify-center rounded-full text-(--tanaw-text-muted) max-sm:bg-(--tanaw-control-bg) transition-[background-color,color,rotate,scale] duration-200 ease-tanaw-out hover:rotate-90 hover:bg-(--tanaw-control-bg-hover) hover:text-(--tanaw-text) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-90 motion-reduce:transition-none motion-reduce:hover:rotate-0"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          {/* The scrolling body: form validation scrolls the first invalid field into view inside it. */}
          <div
            ref={bodyRef}
            data-dialog-body
            data-modal-scroll-container
            data-floating-actions={floating || undefined}
            className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-7 pt-1 pb-7 max-sm:px-5 max-sm:pb-5", !footer && "max-sm:pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))]", bodyClassName)}
          >
            {children}
          </div>
          {footer && !floating && (
            <footer
              data-overflow={edges.bottom || undefined}
              className="tanaw-dialog-footer flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-(--tanaw-border-soft) px-7 py-5 transition-[border-color,background-color] duration-200 ease-tanaw-out max-sm:flex-col-reverse max-sm:flex-nowrap max-sm:items-stretch max-sm:gap-2 max-sm:px-5 max-sm:pt-4 max-sm:pb-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))] max-sm:*:w-full"
            >
              {footer}
            </footer>
          )}
          {floating && (
            <footer
              ref={setActions}
              data-dialog-actions
              data-refraction={glass?.mode}
              style={glass?.mode === "backdrop" ? ({ "--dialog-glass": `url(#${glassId})` } as CSSProperties) : undefined}
              className="tanaw-dialog-actions"
            >
              {footer}
            </footer>
          )}
          {floating && glass && <LiquidGlassFilter glass={glass} id={glassId} />}
        </motion.section>
      </motion.div>
    </ModalPortal>
  );
}

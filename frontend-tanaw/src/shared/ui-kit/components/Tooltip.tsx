import { type CSSProperties, type FocusEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";

export type TooltipProps = {
  /** Which edge of the trigger the bubble lines up with. */
  align?: "left" | "right";
  ariaLabel?: string;
  children: ReactNode;
  className?: string;
  /** The tooltip text. Keep it to a sentence or two. */
  content: string;
  /** Wraps the trigger in a button so keyboard users can reach it; turn off when children are already focusable. */
  focusable?: boolean;
};

const HOVER_DELAY_MS = 500;
const FOCUS_DELAY_MS = 450;
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/*
 * Once a tooltip has been read, the next one opens at once and without its entrance, for a short
 * while after the last one closes: moving along a row of icons is not slowed by a delay and a fade
 * on each.
 */
const SKIP_DELAY_MS = 400;
let openTooltips = 0;
let lastClosedAt = Number.NEGATIVE_INFINITY;
const skipsDelay = () => openTooltips > 0 || Date.now() - lastClosedAt < SKIP_DELAY_MS;

type TooltipPosition = {
  left: number;
  placement: "bottom" | "top";
  top: number;
  width: number;
};

/** A short explanation shown on hover (after 500ms), focus or click, positioned to stay on screen. */
export function Tooltip({ align = "right", ariaLabel = "More information", children, className = "", content, focusable = true }: TooltipProps) {
  const tooltipId = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const openTimerRef = useRef<number | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [isPositioned, setIsPositioned] = useState(false);
  const [position, setPosition] = useState<TooltipPosition>({ left: 0, placement: "top", top: 0, width: 224 });

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return;

    const viewportPadding = 10;
    const gap = 8;
    const maxWidth = Math.min(240, window.innerWidth - viewportPadding * 2);
    const triggerRect = trigger.getBoundingClientRect();
    const tooltipHeight = tooltipRef.current?.offsetHeight ?? 56;
    const preferredLeft = align === "left" ? triggerRect.left : triggerRect.right - maxWidth;
    const left = Math.min(Math.max(viewportPadding, preferredLeft), window.innerWidth - maxWidth - viewportPadding);
    let placement: TooltipPosition["placement"] = "top";
    let top = triggerRect.top - tooltipHeight - gap;

    if (top < viewportPadding) {
      placement = "bottom";
      top = Math.min(triggerRect.bottom + gap, window.innerHeight - tooltipHeight - viewportPadding);
    }

    setPosition({
      left,
      placement,
      top: Math.max(viewportPadding, top),
      width: maxWidth,
    });
    setIsPositioned(true);
  }, [align]);

  const clearOpenTimer = useCallback(() => {
    if (openTimerRef.current === null || typeof window === "undefined") return;
    window.clearTimeout(openTimerRef.current);
    openTimerRef.current = null;
  }, []);

  const scheduleOpen = useCallback(
    (delayMs: number) => {
      if (typeof window === "undefined") return;
      clearOpenTimer();
      if (skipsDelay()) {
        setInstant(true);
        setIsOpen(true);
        return;
      }
      setInstant(false);
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        setIsOpen(true);
      }, delayMs);
    },
    [clearOpenTimer],
  );

  const closeTooltip = useCallback(() => {
    clearOpenTimer();
    setIsOpen(false);
    setIsPositioned(false);
  }, [clearOpenTimer]);

  useIsomorphicLayoutEffect(() => {
    if (!isOpen) return undefined;

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => clearOpenTimer, [clearOpenTimer]);

  useEffect(() => {
    if (!isOpen) return undefined;
    openTooltips += 1;
    return () => {
      openTooltips -= 1;
      lastClosedAt = Date.now();
    };
  }, [isOpen]);

  const tooltipStyle = {
    "--tooltip-enter-y": position.placement === "top" ? "4px" : "-4px",
    left: position.left,
    top: position.top,
    transformOrigin: position.placement === "top" ? "bottom center" : "top center",
    visibility: isPositioned ? "visible" : "hidden",
    width: position.width,
  } as CSSProperties;

  const tooltip =
    isOpen && typeof document !== "undefined"
      ? createPortal(
          <span
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            data-instant={instant || undefined}
            style={tooltipStyle}
            className="tanaw-info-tooltip pointer-events-none fixed z-1300 rounded-tanaw-md border border-(--tanaw-border-soft) bg-(--tanaw-surface-raised) px-3.5 py-2.5 text-left text-(length:--tanaw-fs-meta) leading-relaxed font-medium text-(--tanaw-text-secondary) shadow-tanaw-raised"
          >
            {content}
          </span>,
          document.body,
        )
      : null;

  // A tap on a touch screen toggles the bubble (the click below) and a tap anywhere else closes
  // it; only a mouse opens it by resting on the trigger, so lifting a finger does not close it.
  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnOutsideTap = (event: PointerEvent) => {
      if (event.pointerType === "mouse") return;
      if (!triggerRef.current?.contains(event.target as Node)) closeTooltip();
    };
    document.addEventListener("pointerdown", closeOnOutsideTap);
    return () => document.removeEventListener("pointerdown", closeOnOutsideTap);
  }, [closeTooltip, isOpen]);

  const sharedHandlers = {
    onBlur: handleBlur,
    onFocus: () => scheduleOpen(FOCUS_DELAY_MS),
    onPointerEnter: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse") scheduleOpen(HOVER_DELAY_MS);
    },
    onPointerLeave: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse") closeTooltip();
    },
  };

  if (focusable) {
    return (
      <button
        ref={(node) => {
          triggerRef.current = node;
        }}
        type="button"
        className={cn("group inline-flex border-0 bg-transparent p-0 text-inherit", className)}
        aria-label={ariaLabel}
        aria-describedby={isOpen ? tooltipId : undefined}
        aria-expanded={isOpen}
        onClick={() => {
          clearOpenTimer();
          setInstant(skipsDelay());
          setIsOpen((current) => !current);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") closeTooltip();
        }}
        {...sharedHandlers}
      >
        {children}
        {tooltip}
      </button>
    );
  }

  return (
    <div
      ref={(node) => {
        triggerRef.current = node;
      }}
      className={cn("group", className)}
      {...sharedHandlers}
    >
      {children}
      {tooltip}
    </div>
  );

  function handleBlur(event: FocusEvent<HTMLElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    closeTooltip();
  }
}

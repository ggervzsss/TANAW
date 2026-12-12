import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { cn } from "../lib/cn";
import { visiblePages } from "../lib/pagination";

export type PaginationProps = {
  /** 1-based current page. */
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  /** The left-hand summary with the record total, such as "Showing 6–10 of 42 enterprises" (see `pageSummary`). */
  summary?: string;
  ariaLabel?: string;
  className?: string;
};

/* Quiet controls: no outline, a soft tint on hover, and the current page in the green tint. */
const buttonClass =
  "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-tanaw-md px-3.5 text-[0.9375rem] font-semibold text-(--tanaw-text-secondary) transition-[background-color,color,scale] duration-200 ease-tanaw-out hover:bg-(--tanaw-control-bg) hover:text-(--tanaw-text) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent disabled:active:scale-100 motion-reduce:transition-none";

/* On phones Previous and Next are tinted pills of one width either side of the page, so neither the
   page nor the other arrow moves when one turns off at an end (it only fades). Under 360px they keep
   to their arrows, 44px square. */
const phoneArrowClass =
  "max-sm:rounded-full max-sm:bg-(--tanaw-control-bg) max-sm:text-(--tanaw-text) max-sm:w-29 max-sm:px-3 max-[22.5rem]:w-11 max-[22.5rem]:px-0";

/**
 * The foot of a record table: the summary with the record total on the left; "Page 2 of 5", Previous,
 * the numbered pages and Next on the right. On phones it turns compact: the summary centred on its own
 * line, then Previous at the left edge, "Page 2 of 5" in the middle and Next at the right edge.
 */
export function Pagination({ page, pageCount, onChange, summary, ariaLabel = "Pagination", className }: PaginationProps) {
  const lastPage = Math.max(1, pageCount);
  const current = Math.min(Math.max(1, page), lastPage);
  const navRef = useRef<HTMLElement>(null);
  // Previous on the first page and Next on the last are disabled, and a disabled button drops keyboard
  // focus to the page. When an arrow turns to the end, focus moves to the current page's number (on
  // phones, where numbers are hidden, to the other arrow), so the next Tab carries on from the controls.
  const turn = (next: number, arrow?: "previous" | "next") => {
    const pressed = document.activeElement;
    onChange(next);
    const reachesEnd = (arrow === "previous" && next <= 1) || (arrow === "next" && next >= lastPage);
    if (!reachesEnd) return;
    window.requestAnimationFrame(() => {
      const nav = navRef.current;
      if (!nav || (pressed && !nav.contains(pressed))) return;
      const number = nav.querySelector<HTMLElement>('[aria-current="page"]');
      const other = nav.querySelector<HTMLElement>(arrow === "next" ? "[data-page-previous]" : "[data-page-next]");
      (number && number.offsetParent !== null ? number : other)?.focus();
    });
  };
  return (
    <nav ref={navRef} aria-label={ariaLabel} className={cn("mt-4 flex flex-wrap items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2", className)}>
      <p className="text-(length:--tanaw-fs-meta) text-(--tanaw-text-muted) tabular-nums max-sm:text-center" role="status">
        {summary}
      </p>
      <div className="flex flex-wrap items-center gap-1 max-sm:grid max-sm:grid-cols-[1fr_auto_1fr] max-sm:gap-2">
        <span className="text-(length:--tanaw-fs-meta) font-semibold whitespace-nowrap text-(--tanaw-text-secondary) tabular-nums max-sm:order-2 max-sm:text-center max-sm:text-[0.9375rem] sm:mr-2">
          Page {current} of {lastPage}
        </span>
        <button type="button" className={cn(buttonClass, phoneArrowClass, "max-sm:order-1 max-sm:justify-self-start")} data-page-previous="" disabled={current <= 1} onClick={() => turn(current - 1, "previous")}>
          <ChevronLeft size={17} aria-hidden="true" /> <span className="max-[22.5rem]:sr-only">Previous</span>
        </button>
        {visiblePages(current, lastPage).map((value, index) =>
          value === "gap" ? (
            <span key={`gap-${index}`} className="px-1 text-(--tanaw-text-muted) max-sm:hidden" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={value}
              type="button"
              aria-current={value === current ? "page" : undefined}
              aria-label={`Page ${value}`}
              onClick={() => turn(value)}
              className={cn(buttonClass, "tabular-nums max-sm:hidden", value === current && "bg-(--tanaw-selected-bg) text-(--tanaw-accent-ink) hover:bg-(--tanaw-selected-bg) hover:text-(--tanaw-accent-ink)")}
            >
              {value}
            </button>
          ),
        )}
        <button type="button" className={cn(buttonClass, phoneArrowClass, "max-sm:order-3 max-sm:justify-self-end")} data-page-next="" disabled={current >= lastPage} onClick={() => turn(current + 1, "next")}>
          <span className="max-[22.5rem]:sr-only">Next</span> <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

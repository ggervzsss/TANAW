import { LayoutGroup, motion, useReducedMotion, type Transition } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/shared/ui-kit";
import type { SystemTimeFormat } from "@/shared/utils/dateTime";
import type { Request } from "@/shared/services/requests";
import { formatRequestTime, progressTextClass, requestCategory, requestMarker, requestPlace, requestProgressState, type RequestDayGroup } from "../model";
import "../requests.css";

/** The chosen-row highlight's glide: the app's 150–260ms ease-out. */
const GLIDE: Transition = { type: "tween", duration: 0.24, ease: [0.2, 0.8, 0.2, 1] };

type RequestListProps = {
  groups: RequestDayGroup[];
  selectedId: string | null;
  timeFormat: SystemTimeFormat;
  onSelect: (request: Request) => void;
  /** Shown instead of the groups when nothing is listed. */
  empty?: ReactNode;
};

/**
 * The left pane: requests grouped by day under sticky day headings. On wide screens it sticks at the
 * top of the page scroller (below the topbar, inside the scroller's 2.25rem top padding) and scrolls
 * on its own: its last request can be reached wherever the details are scrolled to, and the details
 * scroll with the page without moving it. Its height leaves room for that top padding and the bottom
 * padding (the page's and the scroller's, 3.5rem each), so it stays whole even at the foot of the page.
 */
export function RequestList({ groups, selectedId, timeFormat, onSelect, empty }: RequestListProps) {
  const reduceMotion = useReducedMotion();
  return (
    <nav
      aria-label="Requests"
      className="tanaw-requests-list sticky top-0 max-h-[max(20rem,calc(100dvh-var(--tanaw-topbar-height,4.25rem)-9.25rem))] overflow-y-auto overscroll-contain border-r border-(--tanaw-border-soft) pr-3 scrollbar-gutter-stable max-[980px]:static max-[980px]:max-h-none max-[980px]:border-r-0 max-[980px]:pr-0"
    >
      {groups.length === 0 ? (
        empty
      ) : (
        <LayoutGroup id="admin-requests-list">
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`requests-day-${group.key}`}>
              <h2
                id={`requests-day-${group.key}`}
                className="sticky top-0 z-2 m-0 border-b border-(--tanaw-border-soft) bg-(--tanaw-page) px-4 pt-3 pb-2 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text-secondary)"
              >
                {group.label}
              </h2>
              <ul className="m-0 list-none p-0">
                {group.requests.map((request) => (
                  <RequestListItem
                    key={request.id}
                    request={request}
                    selected={request.id === selectedId}
                    marker={requestMarker(request)}
                    timeFormat={timeFormat}
                    onSelect={onSelect}
                    glide={reduceMotion ? { duration: 0 } : GLIDE}
                  />
                ))}
              </ul>
            </section>
          ))}
        </LayoutGroup>
      )}
    </nav>
  );
}

function RequestListItem({
  request,
  selected,
  marker,
  timeFormat,
  onSelect,
  glide,
}: {
  request: Request;
  selected: boolean;
  marker: "New" | "Updated" | null;
  timeFormat: SystemTimeFormat;
  onSelect: (request: Request) => void;
  glide: Transition;
}) {
  const time = formatRequestTime(request.createdAt, timeFormat);
  const progress = requestProgressState(request);
  return (
    <li className="tanaw-requests-item">
      {selected && <motion.span layoutId="admin-request-selection" aria-hidden="true" className="tanaw-requests-selection" transition={glide} />}
      <button type="button" data-request-id={request.id} aria-current={selected ? "true" : undefined} onClick={() => onSelect(request)} className="tanaw-requests-row">
        <span className="flex justify-between gap-3 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {requestCategory(request)}
            {marker && <span className="font-semibold text-(--tanaw-accent-ink)">{marker}</span>}
          </span>
          {time && (
            <time dateTime={request.createdAt} className="shrink-0 tabular-nums">
              {time}
            </time>
          )}
        </span>
        <span className={cn("mt-1 block text-(length:--tanaw-fs-body,1rem) leading-snug", marker ? "font-bold" : "font-semibold", selected && "text-(--tanaw-accent-ink)")}>{request.title}</span>
        <span className="mt-0.5 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{requestPlace(request)}</span>
        <span className={cn("mt-2 block text-(length:--tanaw-fs-meta,0.875rem) font-semibold", progressTextClass[progress])}>{progress}</span>
      </button>
    </li>
  );
}

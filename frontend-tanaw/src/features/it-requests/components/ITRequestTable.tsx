import type { ReactNode } from "react";
import { requestPlace } from "@/features/alerts-monitor/model";
import type { Request } from "@/shared/services/requests";
import { Button, SortButton, ariaSortFor, cn, openRowFromClick, type TableSort } from "@/shared/ui-kit";
import { requestProgress, requestSortColumns, stateDotClass, stateTextClass, type RequestSortKey } from "../model";
import "../itRequests.css";

type ITRequestTableProps = {
  /** The page of requests to show, already sorted. */
  requests: readonly Request[];
  /** The column the whole list is sorted by, or null while it keeps its own order (open first, then newest). */
  sort: TableSort<RequestSortKey> | null;
  /** A click on a column name: sort by it, or turn it round. */
  onSort: (key: RequestSortKey) => void;
  selectedId: string | null;
  /**
   * The table shares the width with an open request: Place, Received and Reference step out of
   * the way, and the request's type and time read under its title.
   */
  compact: boolean;
  /** "3:15 PM" today, "Yesterday, 3:15 PM", then the date and time. */
  formatReceived: (value: string) => string;
  onSelect: (request: Request) => void;
  onStart: (request: Request) => void;
  /** The request a Start on it is on its way for. */
  startingId: string | null;
  /** Shown instead of the rows when nothing is listed. */
  empty?: ReactNode;
};

/** Each sortable column's header class. */
const columnClass: Record<RequestSortKey, string> = {
  title: "it-requests-table__request",
  place: "it-requests-table__place",
  received: "it-requests-table__received",
  status: "it-requests-table__status",
  code: "it-requests-table__code",
};

/**
 * Requests waiting for IT, as a table: the request and its type, the place, when it arrived, its
 * progress, the reference number, and Start on it for one nobody has picked up. A
 * row opens as a whole (its title is the button); the open request's row keeps the green tint.
 * Each column name but Action sorts the whole list. On phones each row stacks into a short record.
 */
export function ITRequestTable({ requests, sort, onSort, selectedId, compact, formatReceived, onSelect, onStart, startingId, empty }: ITRequestTableProps) {
  if (requests.length === 0) return <div className="border-t border-(--tanaw-border-soft)">{empty}</div>;
  return (
    <table className="it-requests-table" data-compact={compact || undefined} aria-label="Requests">
      <thead>
        <tr>
          {requestSortColumns.map(([key, name]) => (
            <th key={key} scope="col" className={columnClass[key]} aria-sort={ariaSortFor(sort, key)}>
              <SortButton sortKey={key} sort={sort} onSort={onSort}>
                {name}
              </SortButton>
            </th>
          ))}
          <th scope="col" className="it-requests-table__action">
            <span className="sr-only">Action</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {requests.map((request) => (
          <RequestRow
            key={request.id}
            request={request}
            selected={request.id === selectedId}
            received={formatReceived(request.createdAt)}
            onSelect={onSelect}
            onStart={onStart}
            startingId={startingId}
          />
        ))}
      </tbody>
    </table>
  );
}

function RequestRow({
  request,
  selected,
  received,
  onSelect,
  onStart,
  startingId,
}: {
  request: Request;
  selected: boolean;
  received: string;
  onSelect: (request: Request) => void;
  onStart: (request: Request) => void;
  startingId: string | null;
}) {
  const progress = requestProgress(request);
  const waiting = progress.state === "not-picked-up";
  return (
    <tr data-request-row={request.id} data-selected={selected || undefined} onClick={openRowFromClick} className="tanaw-row-link">
      <th scope="row" className="it-requests-table__request">
        <span className="it-requests-table__cell">
          <button
            type="button"
            data-row-primary
            aria-current={selected ? "true" : undefined}
            onClick={() => onSelect(request)}
            className={cn("it-requests-table__title", waiting ? "font-bold" : "font-semibold")}
          >
            {request.title}
          </button>
          {/* Type always; the time, reference number, place and status join it when their own columns step out. */}
          <span className="it-requests-table__meta-line">
            <span className="it-requests-table__meta">
              <span>{request.group}</span>
              <span className="it-requests-table__meta-when">
                <span aria-hidden="true">·</span>
                <time dateTime={request.createdAt}>{received}</time>
              </span>
              <span className="it-requests-table__meta-code">
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{request.code}</span>
              </span>
            </span>
          </span>
          <span className="it-requests-table__meta-place">{requestPlace(request)}</span>
          <span className="it-requests-table__meta-status">
            <Progress progress={progress} />
          </span>
        </span>
      </th>
      <td className="it-requests-table__place">{requestPlace(request)}</td>
      <td className="it-requests-table__received">
        <time dateTime={request.createdAt}>{received}</time>
      </td>
      <td className="it-requests-table__status">
        <Progress progress={progress} />
      </td>
      <td className="it-requests-table__code">{request.code}</td>
      <td className="it-requests-table__action">
        {waiting && (
          <Button size="md" className="whitespace-nowrap" onClick={() => onStart(request)} loading={startingId === request.id} disabled={startingId !== null}>
            Start on it<span className="sr-only"> ({request.code})</span>
          </Button>
        )}
      </td>
    </tr>
  );
}

/** The request's progress: a dot and its state, on one line. Who has it is in the request's details. */
function Progress({ progress }: { progress: ReturnType<typeof requestProgress> }) {
  return (
    <span className="it-requests-table__state">
      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", stateDotClass[progress.state])} />
      <span className={stateTextClass[progress.state]}>{progress.label}</span>
    </span>
  );
}

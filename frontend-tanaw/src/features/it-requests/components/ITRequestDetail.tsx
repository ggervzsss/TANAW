import { ArrowRight, Check, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { requestPlace } from "@/features/alerts-monitor/model";
import { RequestPhotos } from "@/features/alerts-monitor/components";
import type { Request, RequestDetail } from "@/shared/services/requests";
import { Button, Skeleton, cn } from "@/shared/ui-kit";
import { useEnterpriseAppHealth, useRequestActions, type RequestAction } from "../hooks";
import {
  appToneClass,
  approveBlockedReason,
  areaAndCamera,
  buildTimeline,
  desktopAppStatus,
  handledByLabel,
  itEnterpriseLink,
  moveOptions,
  requestActions,
  requestState,
  stateDotClass,
  stateLabels,
  stateTextClass,
  statusNote,
  type TimelineKind,
  type Viewer,
} from "../model";
import { MoveRequestMenu } from "./MoveRequestMenu";
import { ReplyComposer } from "./ReplyComposer";

type ITRequestDetailProps = {
  request: Request;
  detail: RequestDetail | null;
  detailLoading: boolean;
  viewer: Viewer;
  now: Date;
  /** Formats a timestamp: "3:15 PM" today, the date and time on other days. */
  formatWhen: (value: string) => string;
  /** Called after an action succeeds, so the page can keep this request selected. */
  onActed?: (request: Request) => void;
  /** Closes the request beside the table (wide screens). Without it, no close button shows. */
  onClose?: () => void;
};

const dotBorder: Record<TimelineKind, string> = {
  sent: "border-(--tanaw-action)",
  message: "border-(--tanaw-action)",
  progress: "border-(--tanaw-accent-ink)",
  approved: "border-(--tanaw-accent-ink)",
  resolved: "border-(--tanaw-text-secondary)",
  reopened: "border-(--tanaw-warn-ink)",
  note: "border-(--tanaw-warn-ink)",
  reply: "border-(--tanaw-focus-ring)",
};

const dotFill: Record<TimelineKind, string> = {
  sent: "bg-(--tanaw-action)",
  message: "bg-(--tanaw-action)",
  progress: "bg-(--tanaw-accent-ink)",
  approved: "bg-(--tanaw-accent-ink)",
  resolved: "bg-(--tanaw-text-secondary)",
  reopened: "bg-(--tanaw-warn-ink)",
  note: "bg-(--tanaw-warn-ink)",
  reply: "bg-(--tanaw-focus-ring)",
};

/**
 * The right pane: status, IT's actions, what happened, the change asked for, the details, the
 * conversation and the reply box. Mount it with `key={request.id}` so another request starts
 * with an empty reply.
 */
export function ITRequestDetail({ request, detail, detailLoading, viewer, now, formatWhen, onActed, onClose }: ITRequestDetailProps) {
  const [draft, setDraft] = useState("");
  const reasonId = useId();
  const afterAction = (action: RequestAction) => {
    onActed?.(request);
    if (action.kind === "reply" || action.kind === "decline") setDraft("");
  };
  const { run, pending } = useRequestActions(request, { onDone: afterAction });
  const health = useEnterpriseAppHealth(request.enterpriseId);
  const state = requestState(request);
  const actions = requestActions(request);
  const blocked = actions.canDecide ? approveBlockedReason(request.accountChange) : null;
  const timeline = buildTimeline(request, detail);
  const change = request.accountChange;
  const busy = pending !== null;
  // "Nora Dizon (nora@…)" on one line; phones put the address on a line of its own under the name,
  // where it wraps whole rather than breaking mid-word beside it.
  const sentBy = request.requesterEmail ? (
    <>
      {request.requesterName}
      <span className="max-sm:hidden"> (</span>
      <span className="max-sm:block max-sm:font-normal max-sm:text-(length:--tanaw-fs-sub) max-sm:text-(--tanaw-text-secondary)">{request.requesterEmail}</span>
      <span className="max-sm:hidden">)</span>
    </>
  ) : (
    request.requesterName
  );
  const hasActions = actions.canStart || actions.canDecide || actions.canResolve || actions.canReopen || actions.canMove;

  return (
    <article aria-labelledby="it-request-title" className="it-requests__detail min-w-0 py-1.5 text-(length:--tanaw-fs-body,1rem)">
      <p className="flex items-center gap-2.5 text-(length:--tanaw-fs-meta,0.875rem) font-semibold">
        <span className={stateTextClass[state]}>{stateLabels[state]}</span>
        <span className="font-semibold text-(--tanaw-text-muted) tabular-nums">{request.code}</span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close request details"
            title="Close (Esc)"
            className="rounded-tanaw-md ease-tanaw-out -my-2.5 ml-auto inline-flex size-10 shrink-0 cursor-pointer items-center justify-center text-(--tanaw-text-secondary) transition-[background-color,color,scale] duration-150 hover:bg-(--tanaw-control-bg) hover:text-(--tanaw-text) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-95 motion-reduce:transition-none"
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </p>
      <h2
        id="it-request-title"
        className="mt-2 text-(length:--tanaw-fs-heading-lg,1.5rem) leading-tight font-[650] tracking-[-0.015em] text-balance text-(--tanaw-text) max-sm:text-(length:--tanaw-fs-heading,1.25rem)"
      >
        {request.title}
      </h2>
      <p role="status" className="mt-2.5 flex items-start gap-2 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
        {/* The dot sits on the first line when the note wraps. */}
        <span aria-hidden="true" className={cn("mt-[calc(0.75em-4px)] size-2 shrink-0 rounded-full", stateDotClass[state])} />
        {statusNote(request, viewer, formatWhen)}
      </p>

      {hasActions && (
        // On phones the actions share the width at their own sizes: as many to a row as fit whole and
        // the rest wrapping under, so no action's name is ever cut short.
        <div role="group" aria-label={`Actions for ${request.code}`} className="mt-4.5 flex flex-wrap items-center gap-2.5 max-sm:gap-2 max-sm:*:flex-auto">
          {actions.canStart && (
            <Button size="lg" className="h-11" loading={pending === "start"} disabled={busy && pending !== "start"} onClick={() => run({ kind: "start" })}>
              Start on it
            </Button>
          )}
          {actions.canDecide && (
            <>
              <Button
                size="lg"
                className="h-11"
                leadingIcon={<Check size={16} aria-hidden="true" />}
                disabled={Boolean(blocked) || (busy && pending !== "approve")}
                loading={pending === "approve"}
                aria-describedby={blocked ? reasonId : undefined}
                onClick={() => run({ kind: "approve" })}
              >
                Approve change
              </Button>
              <Button
                variant="danger"
                size="lg"
                className="h-11"
                loading={pending === "decline"}
                disabled={busy && pending !== "decline"}
                onClick={() => run({ kind: "decline", reason: draft.trim() })}
              >
                Decline
              </Button>
            </>
          )}
          {actions.canResolve && (
            <Button
              size="lg"
              variant={actions.canStart ? "secondary" : "primary"}
              className="h-11"
              leadingIcon={<Check size={16} aria-hidden="true" />}
              loading={pending === "resolve"}
              disabled={busy && pending !== "resolve"}
              onClick={() => run({ kind: "resolve" })}
            >
              Mark resolved
            </Button>
          )}
          {actions.canReopen && (
            <Button variant="secondary" size="lg" className="h-11" loading={pending === "reopen"} disabled={busy && pending !== "reopen"} onClick={() => run({ kind: "reopen" })}>
              Reopen
            </Button>
          )}
          {actions.canMove && <MoveRequestMenu options={moveOptions(request)} loading={pending === "move"} disabled={busy && pending !== "move"} onMove={(group) => run({ kind: "move", group })} />}
        </div>
      )}
      {blocked && (
        <p id={reasonId} className="mt-2 max-w-[68ch] text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-warn-ink)">
          {blocked}
        </p>
      )}

      <h3 className="mt-7 text-(length:--tanaw-fs-lead,1.0625rem) font-[650]">What happened</h3>
      <p className="mt-1.5 max-w-[68ch] leading-relaxed whitespace-pre-line text-(--tanaw-text-secondary)">{request.description}</p>

      {change && (
        <div className="mt-5 max-w-184">
          <p className="mb-1 text-(length:--tanaw-fs-meta,0.875rem) font-medium text-(--tanaw-text-secondary)">{change.label}</p>
          {/* Open, not boxed: the current and the asked-for value read across one ruled line. Phones stack
              them, each on the full width, so a long email address wraps whole instead of mid-word. */}
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-5 gap-y-3 border-y border-(--tanaw-border-soft) py-3.5 max-sm:grid-cols-1 max-sm:gap-y-2.5 max-sm:py-3">
            <div className="min-w-0">
              <span className="block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">Now</span>
              <span className="mt-0.5 block font-semibold wrap-anywhere">{change.currentValue || "Not set"}</span>
            </div>
            <ArrowRight size={18} aria-hidden="true" className="text-(--tanaw-text-muted) max-sm:hidden" />
            <span className="sr-only">changes to</span>
            <div className="min-w-0">
              <span className="block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">Asked for</span>
              <span className="mt-0.5 block font-semibold wrap-anywhere text-(--tanaw-accent-ink)">{change.requestedValue}</span>
            </div>
          </div>
        </div>
      )}

      <h3 className="mt-6 text-(length:--tanaw-fs-lead,1.0625rem) font-[650]">Details</h3>
      <dl className="mt-2 grid grid-cols-2 border-t border-(--tanaw-border-soft) max-sm:grid-cols-1">
        <DetailItem label="Place">
          {request.enterpriseId ? (
            <Link
              to={itEnterpriseLink(request.enterpriseId)}
              className="relative rounded-sm text-(--tanaw-accent-ink) no-underline hover:underline focus-visible:outline-2 max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:-inset-y-3 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring)"
            >
              {request.enterpriseName ?? requestPlace(request)}
            </Link>
          ) : (
            <span className="font-semibold text-(--tanaw-text-secondary)">Not linked to an enterprise</span>
          )}
        </DetailItem>
        <DetailItem label="Type">{request.group}</DetailItem>
        <DetailItem label="Sent by">{sentBy}</DetailItem>
        <DetailItem label="Handled by">{handledByLabel(request, viewer)}</DetailItem>
        <DetailItem label="Desktop app">
          <AppStatus enterpriseId={request.enterpriseId ?? null} query={health} now={now} formatWhen={formatWhen} />
        </DetailItem>
        <DetailItem label="Area and camera">{areaAndCamera(request)}</DetailItem>
      </dl>

      <RequestPhotos attachments={request.attachments ?? []} />

      <h3 className="mt-6 text-(length:--tanaw-fs-lead,1.0625rem) font-[650]">Conversation and updates</h3>
      <ol aria-busy={detailLoading || undefined} className="mt-2.5 list-none pl-2">
        {timeline.map((entry, index) => (
          <li key={entry.id} className="relative border-l-2 border-(--tanaw-border-soft) pb-3.5 pl-5.5 last:border-transparent last:pb-1">
            <span aria-hidden="true" className={cn("absolute top-0.5 -left-1.75 size-3 rounded-full border-2", dotBorder[entry.kind], index === 0 ? dotFill[entry.kind] : "bg-(--tanaw-page)")} />
            <div className={cn(entry.kind === "note" && "rounded-tanaw-md bg-(--tanaw-warning-surface) px-3 py-2")}>
              <p className="font-semibold text-(--tanaw-text)">
                {entry.title} {entry.at && <span className="text-(length:--tanaw-fs-meta,0.875rem) font-medium text-(--tanaw-text-muted)">{formatWhen(entry.at)}</span>}
              </p>
              <p className="mt-0.75 text-(length:--tanaw-fs-body,1rem) wrap-break-word whitespace-pre-line text-(--tanaw-text-secondary)">{entry.detail}</p>
            </div>
          </li>
        ))}
      </ol>
      {detailLoading && (
        <div role="status" aria-label="Loading the conversation." className="mt-1 pb-1 pl-7.5">
          <span className="flex h-6 items-center">
            <Skeleton className="h-4 w-48" />
          </span>
          <span className="mt-0.75 flex h-5 items-center">
            <Skeleton className="h-3 w-3/4 max-w-120" />
          </span>
        </div>
      )}

      <ReplyComposer request={request} draft={draft} onDraftChange={setDraft} pending={pending} onSend={(resolve) => run({ kind: "reply", message: draft.trim(), resolve })} />
    </article>
  );
}

function AppStatus({ enterpriseId, query, now, formatWhen }: { enterpriseId: string | null; query: ReturnType<typeof useEnterpriseAppHealth>; now: Date; formatWhen: (value: string) => string }) {
  if (!enterpriseId) return <span className="font-semibold text-(--tanaw-text-secondary)">No place linked</span>;
  if (query.isLoading) return <span className="font-semibold text-(--tanaw-text-muted)">Checking</span>;
  if (!query.data) return <span className="font-semibold text-(--tanaw-text-secondary)">Could not be checked</span>;
  const status = desktopAppStatus(query.data, now, formatWhen);
  return <span className={appToneClass[status.tone]}>{status.label}</span>;
}

function DetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    // Phones: the label and its value share one row, like a settings list, so the six details take
    // about half the height.
    <div className="border-b border-(--tanaw-border-soft) py-3 pr-4 even:pr-0 max-sm:grid max-sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)] max-sm:gap-x-3 max-sm:py-2.5 max-sm:pr-0">
      <dt className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted) max-sm:leading-6">{label}</dt>
      <dd className="mt-0.75 font-semibold wrap-break-word text-(--tanaw-text) max-sm:mt-0 max-sm:leading-6">{children}</dd>
    </div>
  );
}

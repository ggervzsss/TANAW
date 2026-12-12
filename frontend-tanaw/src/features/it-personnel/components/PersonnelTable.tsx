import { ChevronRight, MailWarning } from "lucide-react";
import { Button, DEFAULT_PAGE_SIZE, Skeleton, SortButton, ariaSortFor, cn, openRowFromClick, type TableSort } from "@/shared/ui-kit";
import type { AccessSummary, PersonnelAccess, PersonnelAccount, PersonnelActions, PersonnelSortKey, PersonnelTag } from "../model";
import "../itPersonnel.css";

export type PersonnelRow = {
  account: PersonnelAccount;
  role: string;
  tag: PersonnelTag | null;
  access: AccessSummary;
  lastSignIn: string;
  actions: PersonnelActions;
  /** Whether a sign-in email change for this person waits in Approvals. */
  emailChangePending: boolean;
};

export type PersonnelRowHandlers = {
  onEdit: (account: PersonnelAccount) => void;
  /** Opens Approvals on this person's sign-in email change. */
  onReviewEmailChange: (account: PersonnelAccount) => void;
  onResend: (account: PersonnelAccount) => void;
  onDeactivate: (account: PersonnelAccount) => void;
  onActivate: (account: PersonnelAccount) => void;
  /** The account with a resend or status change on its way. */
  pendingAccountId: string | null;
};

type Props = PersonnelRowHandlers & {
  /** The page of people shown, already sorted. */
  rows: PersonnelRow[];
  isLoading: boolean;
  emptyText: string;
  sort: TableSort<PersonnelSortKey> | null;
  onSort: (key: PersonnelSortKey) => void;
};

const accessTone: Record<PersonnelAccess, string> = {
  active: "text-(--tanaw-accent-ink)",
  invited: "text-(--tanaw-warn-ink)",
  deactivated: "text-(--tanaw-text-muted)",
};

const accessDot: Record<PersonnelAccess, string> = {
  active: "bg-(--tanaw-accent-ink)",
  invited: "bg-(--tanaw-warn-ink)",
  deactivated: "bg-(--tanaw-text-muted)",
};

const headClass = "px-4 py-3 text-(length:--tanaw-fs-caption,0.8125rem) leading-5 font-semibold tracking-label text-(--tanaw-label) uppercase";
const termClass = "text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)";

/** The personnel list: a table on wide screens, stacked records on phones. Both show the same page. */
export function PersonnelTable({ rows, isLoading, emptyText, sort, onSort, ...handlers }: Props) {
  if (isLoading) return <PersonnelSkeleton />;
  if (!rows.length) {
    return <p className="mt-4 border-t border-(--tanaw-border-soft) px-5 py-10 text-center text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">{emptyText}</p>;
  }
  const sortable = (key: PersonnelSortKey, label: string, className: string) => (
    <th scope="col" aria-sort={ariaSortFor(sort, key)} className={cn(headClass, className)}>
      <SortButton sortKey={key} sort={sort} onSort={onSort}>
        {label}
      </SortButton>
    </th>
  );
  return (
    <div className="it-personnel__list">
      <div className="mt-4 hidden lg:block">
        <table className="it-personnel__table w-full border-separate border-spacing-0 text-left text-(length:--tanaw-fs-body,1rem)">
          <thead>
            <tr>
              {sortable("person", "Person", "w-[30%] pl-3")}
              {sortable("role", "Role", "w-[10%]")}
              {sortable("access", "Access", "w-[22%]")}
              {sortable("lastSignIn", "Last signed in", "w-[16%]")}
              <th scope="col" className={cn(headClass, "pr-3 text-right")}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.account.id}
                data-access={row.access.access}
                onClick={row.actions.canEdit ? openRowFromClick : undefined}
                className={cn("align-top", row.actions.canEdit && "tanaw-row-link", row.access.access === "deactivated" && "opacity-70")}
              >
                <th scope="row" className="py-2.5 pr-4 pl-3 font-normal">
                  <PersonCell row={row} onEdit={handlers.onEdit} onReviewEmailChange={handlers.onReviewEmailChange} />
                </th>
                <td className="px-4 py-2.5 font-medium text-(--tanaw-text)">{row.role}</td>
                <td className="px-4 py-2.5">
                  <AccessCell access={row.access} />
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-(--tanaw-text-secondary) tabular-nums">{row.lastSignIn}</td>
                <td className="py-2.5 pr-3 pl-4 text-right">
                  <RowActions row={row} {...handlers} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-4 border-t border-(--tanaw-border-soft) lg:hidden" aria-label="LGU personnel">
        {rows.map((row) => (
          <li
            key={row.account.id}
            data-access={row.access.access}
            onClick={row.actions.canEdit ? openRowFromClick : undefined}
            className={cn("it-personnel__row py-4 max-sm:py-3", row.actions.canEdit && "tanaw-row-link", row.access.access === "deactivated" && "opacity-70")}
          >
            <PersonCell row={row} onEdit={handlers.onEdit} onReviewEmailChange={handlers.onReviewEmailChange} />
            {row.actions.canEdit && <ChevronRight size={16} aria-hidden="true" className="tanaw-row-chevron it-personnel__row-chevron" />}
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-(length:--tanaw-fs-body,1rem) max-sm:mt-2 max-sm:gap-y-1 max-sm:text-(length:--tanaw-fs-sub)">
              <dt className={termClass}>Role</dt>
              <dd className="font-medium">{row.role}</dd>
              <dt className={termClass}>Access</dt>
              <dd>
                <AccessCell access={row.access} />
              </dd>
              <dt className={termClass}>Last signed in</dt>
              <dd className="text-(--tanaw-text-secondary)">{row.lastSignIn}</dd>
            </dl>
            <div className="mt-3 max-sm:mt-2.5">
              <RowActions row={row} {...handlers} align="start" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The list's shape while the accounts load: on wide screens the column band and table rows, on
 * phones the stacked records with their Role, Access and Last signed in lines and an action. Each
 * bar sits in its text line's own height so the rows keep their height when the accounts arrive.
 */
function PersonnelSkeleton() {
  return (
    <div className="mt-4" role="status" aria-busy="true" aria-label="Loading LGU personnel">
      <Skeleton className="h-11 w-full rounded-[10px] max-lg:hidden" />
      <div className="border-t border-(--tanaw-border-soft) lg:border-t-0">
        {Array.from({ length: DEFAULT_PAGE_SIZE }, (_, index) => (
          <div key={index} className="grid grid-cols-[30%_10%_22%_16%_minmax(0,1fr)] items-start gap-0 border-b border-(--tanaw-border-soft) py-2.5 max-lg:grid-cols-1">
            <div className="pl-3 max-lg:pl-0">
              <span className="flex h-6 items-center">
                <Skeleton className="h-4 w-40" />
              </span>
              <span className="mt-0.5 flex h-5.25 items-center">
                <Skeleton className="h-3 w-52 max-w-full" />
              </span>
            </div>
            <span className="flex h-6 items-center pl-4 max-lg:hidden">
              <Skeleton className="h-3.5 w-12" />
            </span>
            <div className="pl-4 max-lg:hidden">
              <span className="flex h-6 items-center">
                <Skeleton className="h-3.5 w-24" />
              </span>
              <span className="mt-0.5 flex h-5.25 items-center">
                <Skeleton className="h-3 w-32" />
              </span>
            </div>
            <span className="flex h-6 items-center pl-4 max-lg:hidden">
              <Skeleton className="h-3.5 w-24" />
            </span>
            <Skeleton className="rounded-tanaw-md ml-auto h-10.5 w-28 max-lg:hidden" />
            <span aria-hidden="true" className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 lg:hidden">
              {[16, 28, 24].map((width) => (
                <span key={width} className="contents">
                  <span className="flex h-6 items-center">
                    <Skeleton className="h-3 w-20" />
                  </span>
                  <span className="flex h-6 items-center">
                    <Skeleton className="h-3.5" style={{ width: `${width * 4}px` }} />
                  </span>
                </span>
              ))}
            </span>
            <Skeleton className="rounded-tanaw-md mt-3 h-10.5 w-28 lg:hidden" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The person's name and email. When the account can be edited, the name is the button that opens it. */
function PersonCell({ row, onEdit, onReviewEmailChange }: { row: PersonnelRow } & Pick<PersonnelRowHandlers, "onEdit" | "onReviewEmailChange">) {
  const name = row.account.displayName;
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        {row.actions.canEdit ? (
          <button
            type="button"
            data-row-primary
            aria-label={`Edit ${name}`}
            onClick={() => onEdit(row.account)}
            className="relative text-left text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text) max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:-inset-y-3"
          >
            {name}
          </button>
        ) : (
          <span className="text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text)">{name}</span>
        )}
        {row.tag && (
          <span className="rounded-tanaw-sm inline-flex min-h-6 items-center bg-(--tanaw-surface-inset) px-2 text-(length:--tanaw-fs-caption,0.8125rem) font-semibold text-(--tanaw-text-secondary)">
            {row.tag}
          </span>
        )}
        {row.emailChangePending && (
          <button
            type="button"
            data-exclusive-popup-trigger=""
            aria-haspopup="dialog"
            aria-label={`Email change pending for ${name}. Review it in Approvals`}
            onClick={() => onReviewEmailChange(row.account)}
            className="it-personnel__email-mark"
          >
            <MailWarning size={13} aria-hidden="true" className="shrink-0" />
            Email change pending
          </button>
        )}
      </span>
      <span className="mt-0.5 block text-(length:--tanaw-fs-meta,0.875rem) wrap-anywhere text-(--tanaw-text-secondary)">{row.account.email}</span>
    </>
  );
}

function AccessCell({ access }: { access: AccessSummary }) {
  return (
    <>
      <span className={cn("inline-flex items-center gap-1.5 font-semibold", accessTone[access.access])}>
        <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", accessDot[access.access])} />
        {access.label}
      </span>
      <span className="mt-0.5 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">{access.detail}</span>
    </>
  );
}

/** A row action at a full thumb's height on touch screens. */
const touchClass = "pointer-coarse:min-h-11";

/** The actions besides opening the account, which the whole row does. */
function RowActions({ row, onResend, onDeactivate, onActivate, pendingAccountId, align = "end" }: PersonnelRowHandlers & { row: PersonnelRow; align?: "start" | "end" }) {
  const { account, actions } = row;
  const busy = pendingAccountId === account.id;
  return (
    <div className={cn("inline-flex flex-wrap items-center gap-2", align === "end" ? "justify-end" : "justify-start")}>
      {actions.resendLabel && (
        <Button variant="secondary" className={touchClass} onClick={() => onResend(account)} loading={busy} aria-label={`${actions.resendLabel} to ${account.displayName}`}>
          {actions.resendLabel}
        </Button>
      )}
      {actions.canDeactivate && (
        <Button variant="danger" className={touchClass} onClick={() => onDeactivate(account)} disabled={busy} aria-label={`Deactivate ${account.displayName}`}>
          Deactivate
        </Button>
      )}
      {actions.canActivate && (
        <Button variant="secondary" className={touchClass} onClick={() => onActivate(account)} loading={busy} aria-label={`Activate ${account.displayName}`}>
          Activate
        </Button>
      )}
      {actions.lockNote && <span className="inline-flex min-h-10.5 items-center text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">{actions.lockNote}</span>}
      {actions.canEdit && align === "end" && <ChevronRight size={16} aria-hidden="true" className="tanaw-row-chevron" />}
    </div>
  );
}

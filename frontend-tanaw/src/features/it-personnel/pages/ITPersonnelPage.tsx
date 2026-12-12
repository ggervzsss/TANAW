import { Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useMemo, useRef } from "react";
import { PageMotion } from "@/shared/components/ui";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { Alert, Button, Pagination, PortalPageHeader, SearchField, Select, TableSortControl, pageSummary } from "@/shared/ui-kit";
import { DeactivateDialog } from "../components/DeactivateDialog";
import { EmailChangeApprovals } from "../components/EmailChangeApprovals";
import { PersonnelDialog } from "../components/PersonnelDialog";
import { PersonnelTable, type PersonnelRow } from "../components/PersonnelTable";
import { usePersonnelPage } from "../hooks/usePersonnelPage";
import {
  PERSONNEL_DEFAULT_ORDER_LABEL,
  PERSONNEL_ROLE_FILTERS,
  PERSONNEL_SORT_COLUMNS,
  PERSONNEL_SORT_FIRST,
  describeAccess,
  describeLastSignIn,
  lockedRoleReason,
  parsePersonnelRoleFilter,
  personnelActions,
  personnelTag,
  roleLabelOf,
} from "../model";

const filterLabel = "mb-2 block text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text-secondary)";

export function ITPersonnelPage() {
  const page = usePersonnelPage();
  const { dateFormat, timeFormat } = useSystemDisplayPreferences();
  const formats = useMemo(() => ({ dateFormat, timeFormat }), [dateFormat, timeFormat]);
  const registerRef = useRef<HTMLButtonElement | null>(null);

  // Only the page shown is described; the order and the page come from usePersonnelPage.
  const pageAccounts = page.current.rows;
  const callouts = page.callouts;
  const rows = useMemo<PersonnelRow[]>(
    () =>
      pageAccounts.map((account) => ({
        account,
        role: roleLabelOf(account.role),
        tag: personnelTag(account, page.viewerId),
        access: describeAccess(account, formats),
        lastSignIn: describeLastSignIn(account, formats),
        actions: personnelActions(account, page.accounts, page.viewerId),
        emailChangePending: callouts.some((callout) => callout.accountId === account.id),
      })),
    [pageAccounts, page.accounts, page.viewerId, formats, callouts],
  );

  // Each Role option shows how many people it holds once the list has loaded.
  const roleOptions = useMemo(
    () => PERSONNEL_ROLE_FILTERS.map((filter) => ({ value: filter.value, label: filter.label, meta: page.isLoading ? undefined : page.counts[filter.value].toLocaleString("en-US") })),
    [page.counts, page.isLoading],
  );

  const filtered = page.query.trim() !== "" || page.role !== "all";
  const emptyText = filtered
    ? "No one matches this search and role."
    : page.showDeactivated
      ? "There are no LGU accounts yet."
      : "There are no active LGU accounts. Show deactivated accounts to see the rest.";

  return (
    <PageMotion>
      <PortalPageHeader
        title="LGU Personnel"
        description="The Admin, Staff and IT accounts of the LGU. Register people, change their role, and turn access off when they leave."
        actions={
          <>
            {/* Sign-in email changes waiting on IT sit here rather than in a banner over the list. */}
            <EmailChangeApprovals
              callouts={page.callouts}
              open={page.approvalsOpen}
              focusAccountId={page.approvalsFocusId}
              resolvingAccountId={page.resolvingAccountId}
              formats={formats}
              onOpen={() => page.openApprovals()}
              onClose={page.closeApprovals}
              onResolve={page.resolveEmailChange}
              fallbackFocus={registerRef}
            />
            <Button ref={registerRef} size="lg" leadingIcon={<Plus size={16} aria-hidden="true" />} onClick={page.openInvite}>
              Register personnel
            </Button>
          </>
        }
      />

      {/*
       * Search, Role and the deactivated checkbox share one row; tablets wrap it, phones stack it full width.
       * Below 1024px the records stack without column headers, so Sort by joins the row there.
       */}
      <div className="mt-6 flex flex-wrap items-end gap-x-4 gap-y-4">
        <div className="min-w-0 flex-[1_1_20rem] max-sm:basis-full sm:max-w-96">
          <label htmlFor="personnel-search" className={`${filterLabel} max-sm:sr-only`}>
            Search
          </label>
          <SearchField id="personnel-search" value={page.query} onChange={page.setQuery} placeholder="Name or email" label="Search" />
        </div>
        <div className="w-56 min-w-0 max-sm:w-full">
          <span aria-hidden="true" className={`${filterLabel} max-sm:hidden`}>
            Role
          </span>
          <Select ariaLabel="Role" phonePrefix="Role" value={page.role} onChange={(value) => page.setRole(parsePersonnelRoleFilter(value))} options={roleOptions} />
        </div>
        <label className="rounded-tanaw-md ease-tanaw-out -mx-2.5 inline-flex min-h-11 cursor-pointer items-center gap-2.5 px-2.5 text-(length:--tanaw-fs-body,1rem) font-medium text-(--tanaw-text) transition-colors duration-200 hover:bg-(--tanaw-control-hover)">
          <input type="checkbox" checked={page.showDeactivated} onChange={(event) => page.setShowDeactivated(event.target.checked)} className="it-personnel__check" />
          Show deactivated accounts
        </label>
        <TableSortControl
          columns={PERSONNEL_SORT_COLUMNS}
          sort={page.sort}
          onChange={page.setSort}
          firstDirections={PERSONNEL_SORT_FIRST}
          defaultLabel={PERSONNEL_DEFAULT_ORDER_LABEL}
          onReset={() => page.setSort(null)}
          className="w-64 min-w-0 max-sm:w-full lg:hidden"
        />
      </div>

      {page.isError ? (
        <Alert
          tone="danger"
          title="The personnel list did not load"
          className="mt-4"
          action={
            <Button variant="secondary" onClick={page.retry}>
              Try again
            </Button>
          }
        >
          Check the connection, then try again.
        </Alert>
      ) : (
        <>
          <PersonnelTable
            rows={rows}
            isLoading={page.isLoading}
            emptyText={emptyText}
            sort={page.sort}
            onSort={page.sortBy}
            onEdit={page.openEdit}
            onReviewEmailChange={(account) => page.openApprovals(account.id)}
            onResend={page.resend}
            onDeactivate={page.askDeactivate}
            onActivate={page.activate}
            pendingAccountId={page.pendingAccountId}
          />
          {!page.isLoading && page.current.total > 0 && (
            <Pagination
              page={page.current.page}
              pageCount={page.current.pageCount}
              onChange={page.setPage}
              summary={pageSummary(page.current, ["person", "people"])}
              ariaLabel="Personnel pages"
            />
          )}
        </>
      )}
      <p className="mt-3 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">
        TANAW always keeps at least one active IT account, and nobody can change the first IT account’s role or turn it off.
      </p>

      <AnimatePresence>
        {page.dialog && (page.dialog.mode === "invite" || page.dialogAccount) && (
          <PersonnelDialog
            key={page.dialog.mode === "edit" ? page.dialog.accountId : "invite"}
            account={page.dialogAccount}
            lockedRoleReason={page.dialogAccount ? lockedRoleReason(page.dialogAccount, page.accounts, page.viewerId) : null}
            onClose={page.closeDialog}
            onInvited={page.onInvited}
          />
        )}
        {page.confirmDeactivate && (
          <DeactivateDialog key="deactivate" name={page.confirmDeactivate.displayName} busy={page.isDeactivating} onCancel={page.cancelDeactivate} onConfirm={page.deactivate} />
        )}
      </AnimatePresence>
    </PageMotion>
  );
}

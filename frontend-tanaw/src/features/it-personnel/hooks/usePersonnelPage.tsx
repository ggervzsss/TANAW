import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactElement } from "react";
import toast from "react-hot-toast/headless";
import { useAuthStore } from "@/app/store/authStore";
import { emailDeliveriesQueryKey } from "@/features/email-deliveries";
import { lguAccountsQueryKey, listLguAccounts } from "@/features/lgu-accounts/services";
import { resendAccountActivation, resolveAccountEmailChangeRequest, updateAccountStatus } from "@/shared/services/accountService";
import { DEFAULT_PAGE_SIZE, useTableView } from "@/shared/ui-kit";
import { getApiErrorMessage } from "@/shared/utils/apiErrors";
import {
  PERSONNEL_SORT_ACCESSORS,
  PERSONNEL_SORT_FIRST,
  emailChangeCallouts,
  filterPersonnel,
  personnelRoleCounts,
  roleLabelOf,
  toPersonnelAccounts,
  type PersonnelAccount,
  type PersonnelRoleFilter,
  type PersonnelSortKey,
} from "../model";

/** A two-line toast: a bold title and a plain sentence under it. */
export function toastMessage(title: string, text: string): ReactElement {
  return (
    <>
      <span className="block font-semibold">{title}</span>
      <span className="mt-0.5 block text-(length:--tanaw-fs-meta,0.875rem) font-normal">{text}</span>
    </>
  );
}

export type PersonnelDialogState = { mode: "invite" } | { mode: "edit"; accountId: string };

export function usePersonnelPage() {
  const queryClient = useQueryClient();
  const viewerId = useAuthStore((state) => state.user?.id ?? null);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<PersonnelRoleFilter>("all");
  const [showDeactivated, setShowDeactivated] = useState(false);
  const [dialog, setDialog] = useState<PersonnelDialogState | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<PersonnelAccount | null>(null);
  // The approvals list in the header: whether it is open, and the request it opened on (from a row's mark).
  const [approvals, setApprovals] = useState<{ open: boolean; focusAccountId: string | null }>({ open: false, focusAccountId: null });

  const accountsQuery = useQuery({ queryKey: lguAccountsQueryKey, queryFn: listLguAccounts });
  const accounts = useMemo(() => toPersonnelAccounts(accountsQuery.data ?? []), [accountsQuery.data]);
  const rows = useMemo(() => filterPersonnel(accounts, { query, role, showDeactivated }), [accounts, query, role, showDeactivated]);
  const counts = useMemo(() => personnelRoleCounts(accounts, showDeactivated), [accounts, showDeactivated]);
  const callouts = useMemo(() => emailChangeCallouts(accounts, viewerId), [accounts, viewerId]);
  const dialogAccount = dialog?.mode === "edit" ? (accounts.find((account) => account.id === dialog.accountId) ?? null) : null;

  // One sort and one page for both the table and the stacked list. The accounts arrive newest first, which no
  // column shows, so no column is marked until someone picks one. A new search, role or checkbox goes back to page one.
  const view = useTableView({ rows, accessors: PERSONNEL_SORT_ACCESSORS, initialSort: null, resetKey: `${query}\u0000${role}\u0000${showDeactivated}` });

  // Someone just invited, edited, deactivated or activated may now sit on another page (a new invitation joins the
  // end of the list, a role change moves a row sorted by role), so the list turns to the page that holds them.
  const [revealId, setRevealId] = useState<string | null>(null);
  if (revealId !== null) {
    const index = view.sorted.findIndex((account) => account.id === revealId);
    if (index >= 0) {
      setRevealId(null);
      view.setPage(Math.floor(index / DEFAULT_PAGE_SIZE) + 1);
    } else if (accounts.some((account) => account.id === revealId)) {
      // Loaded, but outside the search or role filter: there is no page to show.
      setRevealId(null);
    }
  }

  const refreshAccounts = (withEmail = false) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: lguAccountsQueryKey }),
      ...(withEmail ? [queryClient.invalidateQueries({ queryKey: emailDeliveriesQueryKey })] : []),
    ]);

  const resendMutation = useMutation({
    mutationFn: (account: PersonnelAccount) => resendAccountActivation(account.id),
    onSuccess: async (_updated, account) => {
      await refreshAccounts(true);
      toast.success(toastMessage("Invitation sent again", `A new link went to ${account.email}.`));
    },
    onError: (error) => toast.error(toastMessage("Invitation not sent", getApiErrorMessage(error, "The invitation could not be sent. Try again."))),
  });

  const statusMutation = useMutation({
    mutationFn: ({ account, next }: { account: PersonnelAccount; next: "active" | "inactive" }) => updateAccountStatus(account.id, next),
    onSuccess: async (updated, { account, next }) => {
      const invitationSent = next === "active" && !updated.isActivated;
      await refreshAccounts(invitationSent);
      setRevealId(account.id);
      if (next === "inactive") {
        setConfirmDeactivate(null);
        setShowDeactivated(true);
        toast.success(toastMessage(`${account.displayName} is deactivated`, "You can activate them again at any time."));
      } else if (invitationSent) {
        toast.success(toastMessage(`${account.displayName} is active again`, `They have not set a password yet, so a new invitation link went to ${account.email}.`));
      } else {
        toast.success(toastMessage(`${account.displayName} can sign in again`, `Their role stays ${roleLabelOf(account.role)}.`));
      }
    },
    onError: async (error, { next }) => {
      await refreshAccounts();
      toast.error(toastMessage(next === "inactive" ? "Not deactivated" : "Not activated", getApiErrorMessage(error, "The account could not be changed. Try again.")));
    },
  });

  const emailChangeMutation = useMutation({
    mutationFn: ({ account, action }: { account: PersonnelAccount; action: "approve" | "decline" }) => resolveAccountEmailChangeRequest(account.id, action),
    onSuccess: async (_updated, { account, action }) => {
      await refreshAccounts(true);
      toast.success(
        action === "approve"
          ? toastMessage("Email change approved", `${account.displayName} now signs in with the new email.`)
          : toastMessage("Email change declined", `The current email stays, and ${account.displayName} was told.`),
      );
    },
    onError: async (error) => {
      await refreshAccounts();
      toast.error(toastMessage("Email change not saved", getApiErrorMessage(error, "The email change could not be saved. Try again.")));
    },
  });

  const pendingAccountId = (resendMutation.isPending && resendMutation.variables?.id) || (statusMutation.isPending && statusMutation.variables?.account.id) || null;

  return {
    viewerId,
    accounts,
    rows,
    /** The page shown: its accounts, in the chosen order, and the counts for the page controls. */
    current: view.current,
    setPage: view.setPage,
    sort: view.sort,
    setSort: view.setSort,
    /** Sort by a column header; Last signed in starts with the most recent. */
    sortBy: (key: PersonnelSortKey) => view.toggleSort(key, PERSONNEL_SORT_FIRST[key]),
    counts,
    callouts,
    isLoading: accountsQuery.isLoading,
    isError: accountsQuery.isError,
    retry: () => void accountsQuery.refetch(),
    query,
    setQuery,
    role,
    setRole,
    showDeactivated,
    setShowDeactivated,
    dialog,
    dialogAccount,
    openInvite: () => setDialog({ mode: "invite" }),
    openEdit: (account: PersonnelAccount) => setDialog({ mode: "edit", accountId: account.id }),
    closeDialog: () => {
      if (dialog?.mode === "edit") setRevealId(dialog.accountId);
      setDialog(null);
    },
    onInvited: (accountId: string) => {
      setDialog(null);
      setRole("all");
      setRevealId(accountId);
    },
    resend: (account: PersonnelAccount) => resendMutation.mutate(account),
    activate: (account: PersonnelAccount) => statusMutation.mutate({ account, next: "active" }),
    confirmDeactivate,
    askDeactivate: setConfirmDeactivate,
    cancelDeactivate: () => {
      if (!statusMutation.isPending) setConfirmDeactivate(null);
    },
    deactivate: () => confirmDeactivate && statusMutation.mutate({ account: confirmDeactivate, next: "inactive" }),
    isDeactivating: statusMutation.isPending && statusMutation.variables?.next === "inactive",
    pendingAccountId,
    resolveEmailChange: (accountId: string, action: "approve" | "decline") => {
      const account = accounts.find((item) => item.id === accountId);
      if (account) emailChangeMutation.mutate({ account, action });
    },
    approvalsOpen: approvals.open,
    approvalsFocusId: approvals.focusAccountId,
    /** Opens the approvals list, on one person's request when given. */
    openApprovals: (accountId?: string) => setApprovals({ open: true, focusAccountId: accountId ?? null }),
    closeApprovals: () => setApprovals({ open: false, focusAccountId: null }),
    resolvingAccountId: emailChangeMutation.isPending ? (emailChangeMutation.variables?.account.id ?? null) : null,
  };
}

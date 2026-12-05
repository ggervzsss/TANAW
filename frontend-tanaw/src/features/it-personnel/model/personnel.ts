import type { ApiSchemas } from "@/contracts/api";
import type { AccountProfileChangeRequest, AccountSummary } from "@/shared/types";
import type { SortAccessors, SortDirection } from "@/shared/ui-kit";
import { formatPhilippineDate, formatPhilippineDateAndTime, type SystemDateFormat, type SystemTimeFormat } from "@/shared/utils/dateTime";

/** A change request with the requester the API now names (`requestedByName`, `requestedByAccountId`). */
export type PersonnelChangeRequest = AccountProfileChangeRequest & {
  requestedByName?: string | null;
  requestedByAccountId?: string | null;
};

/** An LGU account as `GET /accounts/lgu` returns it, with the invitation and deactivation fields. */
export type PersonnelAccount = Omit<AccountSummary, "profileChangeRequests"> & {
  invitation?: ApiSchemas["AccountInvitation"] | null;
  deactivatedAt?: string | null;
  deactivatedByName?: string | null;
  profileChangeRequests: PersonnelChangeRequest[];
};

export type PersonnelRole = "admin" | "staff" | "it";
export type PersonnelRoleFilter = "all" | PersonnelRole;
export type PersonnelAccess = "active" | "invited" | "deactivated";
export type PersonnelFilters = { query: string; role: PersonnelRoleFilter; showDeactivated: boolean };
export type DateTimeFormats = { dateFormat: SystemDateFormat; timeFormat: SystemTimeFormat };

export const PERSONNEL_ROLES: readonly PersonnelRole[] = ["admin", "staff", "it"];

export const personnelRoleLabel: Record<PersonnelRole, string> = { admin: "Admin", staff: "Staff", it: "IT" };

export const personnelRoleAbout: Record<PersonnelRole, string> = {
  admin: "Sees the dashboard, map, enterprises and report status. Adds notes to requests.",
  staff: "Reviews enterprise reports and makes the monthly and annual reports for DOT.",
  it: "Handles requests, accounts, enterprises and system settings.",
};

/** The Role filter, in the order the dropdown lists it. All is the default. */
export const PERSONNEL_ROLE_FILTERS: readonly { value: PersonnelRoleFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "admin", label: "Admin" },
  { value: "it", label: "IT" },
  { value: "staff", label: "Staff" },
];

export function parsePersonnelRoleFilter(value: string | null): PersonnelRoleFilter {
  return PERSONNEL_ROLE_FILTERS.find((filter) => filter.value === value)?.value ?? "all";
}

export function roleLabelOf(role: string) {
  return personnelRoleLabel[role as PersonnelRole] ?? role;
}

/** Older responses may leave the list out; treat that as no requests. */
export function toPersonnelAccounts(accounts: readonly AccountSummary[]): PersonnelAccount[] {
  return accounts.map((account) => ({ ...account, profileChangeRequests: account.profileChangeRequests ?? [] }) as PersonnelAccount);
}

export function accessOf(account: Pick<PersonnelAccount, "status" | "isActivated">): PersonnelAccess {
  if (account.status === "inactive") return "deactivated";
  return account.isActivated ? "active" : "invited";
}

/** Accounts shown before the role and search filters: deactivated ones only when asked for. */
export function visiblePersonnel<T extends Pick<PersonnelAccount, "status">>(accounts: readonly T[], showDeactivated: boolean) {
  return showDeactivated ? [...accounts] : accounts.filter((account) => account.status !== "inactive");
}

/** The count beside each Role filter option, over the accounts the deactivated checkbox leaves visible. */
export function personnelRoleCounts(accounts: readonly Pick<PersonnelAccount, "status" | "role">[], showDeactivated: boolean): Record<PersonnelRoleFilter, number> {
  const visible = visiblePersonnel(accounts, showDeactivated);
  return {
    all: visible.length,
    admin: visible.filter((account) => account.role === "admin").length,
    staff: visible.filter((account) => account.role === "staff").length,
    it: visible.filter((account) => account.role === "it").length,
  };
}

/** Accounts matching the deactivated checkbox, the Role filter and the search (name or email). */
export function filterPersonnel<T extends Pick<PersonnelAccount, "status" | "role" | "displayName" | "email">>(accounts: readonly T[], filters: PersonnelFilters) {
  const query = filters.query.trim().toLowerCase();
  return visiblePersonnel(accounts, filters.showDeactivated).filter(
    (account) => (filters.role === "all" || account.role === filters.role) && (!query || `${account.displayName} ${account.email}`.toLowerCase().includes(query)),
  );
}

export type PersonnelSortKey = "person" | "role" | "access" | "lastSignIn";

/** The sortable columns in table order, as the Sort by menu lists them. */
export const PERSONNEL_SORT_COLUMNS: readonly (readonly [PersonnelSortKey, string])[] = [
  ["person", "Person"],
  ["role", "Role"],
  ["access", "Access"],
  ["lastSignIn", "Last signed in"],
];

/** Last signed in starts with the most recent sign-in; the other columns start A to Z or in their usual order. */
export const PERSONNEL_SORT_FIRST: Partial<Record<PersonnelSortKey, SortDirection>> = { lastSignIn: "descending" };

/** What the Sort by menu says while the list keeps the order the accounts arrive in, the most recently added first. */
export const PERSONNEL_DEFAULT_ORDER_LABEL = "Recently added";

/** Roles in the order the Role filter lists them (Admin, IT, Staff); any other role after them. */
function roleRank(role: string) {
  const index = PERSONNEL_ROLE_FILTERS.findIndex((filter) => filter.value === role);
  return index < 0 ? PERSONNEL_ROLE_FILTERS.length : index;
}

/** Access in the order an account moves through it: can sign in, invited, turned off. */
const ACCESS_ORDER: Record<PersonnelAccess, number> = { active: 0, invited: 1, deactivated: 2 };

/** What each sortable column sorts by. Someone who never signed in has no date, so they stay last either way. */
export const PERSONNEL_SORT_ACCESSORS: SortAccessors<PersonnelAccount, PersonnelSortKey> = {
  person: (account) => account.displayName,
  role: (account) => roleRank(account.role),
  access: (account) => ACCESS_ORDER[accessOf(account)],
  lastSignIn: (account) => (account.lastLoginAt ? new Date(account.lastLoginAt) : null),
};

/** Active IT and Admin accounts that can sign in, the ones TANAW must always keep at least one of. */
function activeSignInCount(accounts: readonly Pick<PersonnelAccount, "role" | "status" | "isActivated">[], role: PersonnelRole) {
  return accounts.filter((account) => account.role === role && account.status === "active" && account.isActivated).length;
}

export function isLastActiveOfRole(
  account: Pick<PersonnelAccount, "id" | "role" | "status" | "isActivated">,
  accounts: readonly Pick<PersonnelAccount, "role" | "status" | "isActivated">[],
  role: PersonnelRole,
) {
  return account.role === role && account.status === "active" && account.isActivated && activeSignInCount(accounts, role) <= 1;
}

export type AccessSummary = { access: PersonnelAccess; label: string; detail: string };

/** The Access column: the state and the line under it. */
export function describeAccess(account: PersonnelAccount, formats: DateTimeFormats): AccessSummary {
  const access = accessOf(account);
  if (access === "active") return { access, label: "Active", detail: "Can sign in" };
  if (access === "deactivated") {
    const when = account.deactivatedAt ? ` ${formatPhilippineDate(account.deactivatedAt, formats.dateFormat)}` : "";
    const by = account.deactivatedByName ? ` by ${account.deactivatedByName}` : "";
    return { access, label: "Deactivated", detail: `Turned off${when}${by}` };
  }
  const invitation = account.invitation;
  if (!invitation) return { access, label: "Invitation sent", detail: "Waiting for them to set a password" };
  if (invitation.expired) return { access, label: "Invitation sent", detail: "Invitation expired" };
  return {
    access,
    label: "Invitation sent",
    detail: `Sent ${formatPhilippineDate(invitation.sentAt, formats.dateFormat)}, expires ${formatPhilippineDate(invitation.expiresAt, formats.dateFormat)}`,
  };
}

export function describeLastSignIn(account: Pick<PersonnelAccount, "lastLoginAt">, formats: DateTimeFormats) {
  return account.lastLoginAt ? formatPhilippineDateAndTime(account.lastLoginAt, formats.dateFormat, formats.timeFormat) : "Never";
}

export type PersonnelTag = "You" | "First IT account" | "You · First IT account";

export function personnelTag(account: Pick<PersonnelAccount, "id" | "isProtectedDefault">, viewerId: string | null | undefined): PersonnelTag | null {
  const me = Boolean(viewerId) && account.id === viewerId;
  if (me && account.isProtectedDefault) return "You · First IT account";
  if (me) return "You";
  if (account.isProtectedDefault) return "First IT account";
  return null;
}

export type LockNote = "Protected" | "You" | "Last active IT account" | "Last active Admin account";

export type PersonnelActions = {
  canEdit: boolean;
  /** "Send invitation again", or "Send a new link" once the link expired; null when there is no invitation to send. */
  resendLabel: "Send invitation again" | "Send a new link" | null;
  canDeactivate: boolean;
  canActivate: boolean;
  /** Why Deactivate is missing on an account that can sign in. */
  lockNote: LockNote | null;
};

/**
 * Which row actions an account gets. The rules follow the API: the first IT account cannot be changed
 * or turned off, nobody turns off their own account, TANAW keeps at least one active IT and Admin
 * account, and an invitation that was never accepted cannot be deactivated.
 */
export function personnelActions(account: PersonnelAccount, accounts: readonly PersonnelAccount[], viewerId: string | null | undefined): PersonnelActions {
  const access = accessOf(account);
  const lockNote: LockNote | null =
    access !== "active"
      ? null
      : account.isProtectedDefault
        ? "Protected"
        : viewerId && account.id === viewerId
          ? "You"
          : isLastActiveOfRole(account, accounts, "it")
            ? "Last active IT account"
            : isLastActiveOfRole(account, accounts, "admin")
              ? "Last active Admin account"
              : null;
  return {
    canEdit: !account.isProtectedDefault && access !== "deactivated",
    resendLabel: access === "invited" ? (account.invitation?.expired ? "Send a new link" : "Send invitation again") : null,
    canDeactivate: access === "active" && lockNote === null,
    canActivate: access === "deactivated",
    lockNote,
  };
}

/** Roles the edit dialog can offer for this account; the API refuses the others. */
export function lockedRoleReason(account: PersonnelAccount, accounts: readonly PersonnelAccount[], viewerId: string | null | undefined) {
  if (account.role !== "it") return null;
  if (viewerId && account.id === viewerId) return "You cannot remove your own IT access.";
  if (isLastActiveOfRole(account, accounts, "it")) return "This is the last active IT account, so its role stays IT.";
  return null;
}

/**
 * Where an open sign-in email change stands for the person looking at it: ready for them to approve,
 * waiting for the new address to be verified, or verified but needing an IT account other than theirs.
 */
export type EmailChangeState = "ready" | "unverified" | "needsAnotherIt";

export type EmailChangeCallout = {
  accountId: string;
  /** The person whose sign-in email changes. */
  personName: string;
  /** The whole request in one sentence, the accessible name of its entry in the approvals list. */
  title: string;
  /** Who asked, as the list says it: "Asked by Ana Reyes", "Asked by you" or "Their own request". */
  requestedBy: string;
  requestedAt: string | null;
  from: string;
  to: string;
  verified: boolean;
  canApprove: boolean;
  state: EmailChangeState;
  /** The full sentence for the state, as it reads after "From … to …". */
  status: string;
};

/** How each state reads in the approvals list: the tinted chip, and the line that says why Approve is missing. */
export const EMAIL_CHANGE_STATE: Record<EmailChangeState, { chip: string; tone: "success" | "warning" | "neutral"; note: string | null }> = {
  ready: { chip: "Verified", tone: "success", note: null },
  unverified: { chip: "Waiting for verification", tone: "warning", note: "Approve appears once the new address is verified." },
  needsAnotherIt: { chip: "Verified", tone: "success", note: "Another IT account has to approve it." },
};

const OPEN_REQUEST_STATUSES: ReadonlySet<PersonnelChangeRequest["status"]> = new Set(["pending_verification", "verified", "pending_review"]);

/** Requests the viewer can approve now come first, then those waiting on another IT account, then unverified ones. */
const STATE_ORDER: Record<EmailChangeState, number> = { ready: 0, needsAnotherIt: 1, unverified: 2 };

/**
 * One entry per LGU account with an open sign-in email change, the ones the viewer can approve first
 * (otherwise in the order the accounts arrive). Approve is offered only when the API says this viewer may
 * approve a verified address; the IT account that asked, and the account's owner, can only decline.
 */
export function emailChangeCallouts(accounts: readonly PersonnelAccount[], viewerId?: string | null): EmailChangeCallout[] {
  const callouts = accounts.flatMap((account) => {
    const request = account.profileChangeRequests.find((item) => item.type === "businessEmail" && OPEN_REQUEST_STATUSES.has(item.status));
    if (!request) return [];
    const requester = request.requestedByName?.trim();
    const askedBySomeoneElse = Boolean(requester) && request.requestedByAccountId !== account.id && requester !== account.displayName;
    const title = askedBySomeoneElse ? `${requester} asked to change ${account.displayName}'s sign-in email` : `${account.displayName} asked to change the sign-in email`;
    const askedByViewer = Boolean(viewerId) && request.requestedByAccountId === viewerId;
    const requestedBy = askedByViewer ? "Asked by you" : askedBySomeoneElse ? `Asked by ${requester}` : "Their own request";
    const verified = request.isVerified;
    const canApprove = verified && request.canApprove;
    const state: EmailChangeState = !verified ? "unverified" : canApprove ? "ready" : "needsAnotherIt";
    const status = !verified ? "Waiting for the new address to be verified." : canApprove ? "The new address is verified." : "The new address is verified. Another IT account has to approve it.";
    return [
      {
        accountId: account.id,
        personName: account.displayName,
        title,
        requestedBy,
        requestedAt: request.requestedAt,
        from: account.email,
        to: request.requestedValue,
        verified,
        canApprove,
        state,
        status,
      },
    ];
  });
  return callouts.map((callout, index) => ({ callout, index })).sort((a, b) => STATE_ORDER[a.callout.state] - STATE_ORDER[b.callout.state] || a.index - b.index).map(({ callout }) => callout);
}

/** The approvals count, as the header button and the list say it: "1 email change", "3 email changes". */
export function emailChangeCount(count: number) {
  return `${count.toLocaleString("en-US")} email ${count === 1 ? "change" : "changes"}`;
}

/** The line under the approvals list's title: how many wait, and how many of them the viewer can approve now. */
export function emailChangeSummary(callouts: readonly Pick<EmailChangeCallout, "state">[]) {
  if (!callouts.length) return "Nothing is waiting for approval.";
  const ready = callouts.filter((callout) => callout.state === "ready").length;
  const waiting = `${emailChangeCount(callouts.length)} waiting`;
  if (ready === callouts.length) return `${waiting}, all ready for you to approve`;
  return ready ? `${waiting}, ${ready.toLocaleString("en-US")} ready for you to approve` : `${waiting}, none you can approve yet`;
}

/**
 * Which entry takes focus once a request closes: the one that moved into its place, or the one before it
 * when it was the last; null when the list is now empty.
 */
export function focusAfterResolve(remaining: readonly Pick<EmailChangeCallout, "accountId">[], resolvedIndex: number): string | null {
  if (!remaining.length) return null;
  return remaining[Math.min(Math.max(resolvedIndex, 0), remaining.length - 1)]?.accountId ?? null;
}

export type PersonnelChange = { label: string; from: string; to: string };

type ChangePayload = { firstName: string; lastName: string; email: string; phone?: string; role: string };

/** What an edit changes, for the review step before saving. */
export function personnelChanges(account: PersonnelAccount, payload: ChangePayload): PersonnelChange[] {
  const changes: PersonnelChange[] = [];
  const fullName = (first: string | null, last: string | null) => [first, last].filter(Boolean).join(" ") || "Not set";
  const currentName = fullName(account.firstName, account.lastName);
  const nextName = fullName(payload.firstName, payload.lastName);
  if (currentName !== nextName) changes.push({ label: "Name", from: currentName, to: nextName });
  if (account.email !== payload.email) changes.push({ label: "Work email", from: account.email, to: payload.email });
  if ((account.phone ?? "") !== (payload.phone ?? "")) changes.push({ label: "Phone", from: account.phone || "Not set", to: payload.phone || "Not set" });
  if (account.role !== payload.role) changes.push({ label: "Role", from: roleLabelOf(account.role), to: roleLabelOf(payload.role) });
  return changes;
}

/** How a new work email takes effect: right away for invitations, after verification once they have signed in. */
export function emailChangeEffect(account: Pick<PersonnelAccount, "isActivated">) {
  return account.isActivated ? "verify" : "immediate";
}

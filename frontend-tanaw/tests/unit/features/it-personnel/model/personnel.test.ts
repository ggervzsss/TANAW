import { describe, expect, it } from "vitest";
import {
  accessOf,
  describeAccess,
  describeLastSignIn,
  EMAIL_CHANGE_STATE,
  emailChangeCallouts,
  emailChangeCount,
  emailChangeEffect,
  emailChangeSummary,
  focusAfterResolve,
  filterPersonnel,
  lockedRoleReason,
  parsePersonnelRoleFilter,
  PERSONNEL_DEFAULT_ORDER_LABEL,
  PERSONNEL_ROLE_FILTERS,
  PERSONNEL_SORT_ACCESSORS,
  PERSONNEL_SORT_COLUMNS,
  PERSONNEL_SORT_FIRST,
  personnelActions,
  personnelChanges,
  personnelRoleCounts,
  personnelTag,
  toPersonnelAccounts,
  type PersonnelAccount,
  type PersonnelChangeRequest,
} from "@/features/it-personnel/model";
import { nextSort, pageOf, sortRows } from "@/shared/ui-kit";

const formats = { dateFormat: "MMM d, yyyy", timeFormat: "12-hour" } as const;

function person(overrides: Partial<PersonnelAccount> & Pick<PersonnelAccount, "id">): PersonnelAccount {
  return {
    email: `${overrides.id}@lgu.example.test`,
    phone: null,
    firstName: "Test",
    lastName: overrides.id,
    enterpriseName: null,
    category: null,
    managerName: null,
    barangay: null,
    address: null,
    latitude: null,
    longitude: null,
    locationUpdatedAt: null,
    enterpriseId: null,
    gatewayStatus: null,
    buildingCapacity: 0,
    displayName: `Test ${overrides.id}`,
    role: "staff",
    title: "LGU Staff",
    status: "active",
    isActivated: true,
    isProtectedDefault: false,
    profileChangeRequests: [],
    createdAt: "2026-10-01T00:00:00Z",
    lastLoginAt: null,
    invitation: null,
    deactivatedAt: null,
    deactivatedByName: null,
    ...overrides,
  };
}

function emailRequest(overrides: Partial<PersonnelChangeRequest> = {}): PersonnelChangeRequest {
  return {
    type: "businessEmail",
    label: "Business email",
    requestedValue: "new@lgu.example.test",
    requestedAt: "2026-11-20T02:00:00Z",
    requestId: "req-1",
    status: "verified",
    isVerified: true,
    canApprove: true,
    expiresAt: null,
    requestedByName: null,
    requestedByAccountId: null,
    ...overrides,
  };
}

const firstIt = person({ id: "first", role: "it", isProtectedDefault: true, displayName: "Ana Reyes" });
const otherIt = person({ id: "carlo", role: "it", displayName: "Carlo Mendoza", email: "carlo@lgu.example.test" });
const admin = person({ id: "admin", role: "admin", displayName: "LGU Admin" });
const secondAdmin = person({ id: "admin2", role: "admin", displayName: "Second Admin" });
const staff = person({ id: "mark", role: "staff", displayName: "Mark Dela Cruz", email: "mark.delacruz@lgu.example.test" });
const invited = person({
  id: "grace",
  role: "staff",
  isActivated: false,
  displayName: "Grace Bautista",
  invitation: { sentAt: "2026-11-22T02:00:00Z", expiresAt: "2026-11-23T02:00:00Z", expired: false },
});
const deactivated = person({ id: "paolo", role: "staff", status: "inactive", displayName: "Paolo Santos", deactivatedAt: "2026-10-31T03:00:00Z", deactivatedByName: "Carlo Mendoza" });
const everyone = [firstIt, otherIt, admin, secondAdmin, staff, invited, deactivated];

describe("personnel filters and counts", () => {
  it("hides deactivated accounts until asked for", () => {
    expect(filterPersonnel(everyone, { query: "", role: "all", showDeactivated: false }).map((a) => a.id)).not.toContain("paolo");
    expect(filterPersonnel(everyone, { query: "", role: "all", showDeactivated: true }).map((a) => a.id)).toContain("paolo");
  });

  it("filters by role and by name or email, ignoring case and spaces", () => {
    expect(filterPersonnel(everyone, { query: "", role: "it", showDeactivated: false }).map((a) => a.id)).toEqual(["first", "carlo"]);
    expect(filterPersonnel(everyone, { query: "  DELA cruz ", role: "all", showDeactivated: false }).map((a) => a.id)).toEqual(["mark"]);
    expect(filterPersonnel(everyone, { query: "carlo@lgu", role: "all", showDeactivated: false }).map((a) => a.id)).toEqual(["carlo"]);
    expect(filterPersonnel(everyone, { query: "carlo", role: "staff", showDeactivated: false })).toEqual([]);
  });

  it("offers the Role filter as All, Admin, IT and Staff, and reads anything else as All", () => {
    expect(PERSONNEL_ROLE_FILTERS.map((filter) => filter.label)).toEqual(["All", "Admin", "IT", "Staff"]);
    expect(PERSONNEL_ROLE_FILTERS.map((filter) => filter.value)).toEqual(["all", "admin", "it", "staff"]);
    expect(parsePersonnelRoleFilter("it")).toBe("it");
    expect(parsePersonnelRoleFilter("enterprise")).toBe("all");
    expect(parsePersonnelRoleFilter(null)).toBe("all");
  });

  it("counts each role over the visible accounts", () => {
    expect(personnelRoleCounts(everyone, false)).toEqual({ all: 6, admin: 2, staff: 2, it: 2 });
    expect(personnelRoleCounts(everyone, true)).toEqual({ all: 7, admin: 2, staff: 3, it: 2 });
  });

  it("fills a missing change-request list", () => {
    const [account] = toPersonnelAccounts([{ ...staff, profileChangeRequests: undefined as unknown as [] }]);
    expect(account?.profileChangeRequests).toEqual([]);
  });
});

describe("personnel sorting", () => {
  const signedIn = [
    { ...firstIt, lastLoginAt: "2026-11-26T01:00:00Z" },
    { ...otherIt, lastLoginAt: "2026-11-25T07:38:00Z" },
    admin,
    secondAdmin,
    { ...staff, lastLoginAt: "2026-11-24T08:47:00Z" },
    invited,
    { ...deactivated, lastLoginAt: "2026-10-30T02:00:00Z" },
  ];
  const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

  it("offers the four data columns, with Last signed in starting at the most recent", () => {
    expect(PERSONNEL_SORT_COLUMNS.map(([, label]) => label)).toEqual(["Person", "Role", "Access", "Last signed in"]);
    expect(PERSONNEL_SORT_FIRST).toEqual({ lastSignIn: "descending" });
    expect(nextSort(null, "lastSignIn", PERSONNEL_SORT_FIRST.lastSignIn)).toEqual({ key: "lastSignIn", direction: "descending" });
    expect(PERSONNEL_DEFAULT_ORDER_LABEL).toBe("Recently added");
  });

  it("sorts by name", () => {
    expect(sortRows(signedIn, PERSONNEL_SORT_ACCESSORS, { key: "person", direction: "ascending" }).map((row) => row.displayName)).toEqual([
      "Ana Reyes",
      "Carlo Mendoza",
      "Grace Bautista",
      "LGU Admin",
      "Mark Dela Cruz",
      "Paolo Santos",
      "Second Admin",
    ]);
  });

  it("sorts roles as the Role filter lists them, keeping the list's order within a role", () => {
    expect(ids(sortRows(signedIn, PERSONNEL_SORT_ACCESSORS, { key: "role", direction: "ascending" }))).toEqual(["admin", "admin2", "first", "carlo", "mark", "grace", "paolo"]);
    expect(ids(sortRows(signedIn, PERSONNEL_SORT_ACCESSORS, { key: "role", direction: "descending" }))).toEqual(["mark", "grace", "paolo", "first", "carlo", "admin", "admin2"]);
  });

  it("sorts access active, invited, then deactivated", () => {
    expect(ids(sortRows(signedIn, PERSONNEL_SORT_ACCESSORS, { key: "access", direction: "ascending" }))).toEqual(["first", "carlo", "admin", "admin2", "mark", "grace", "paolo"]);
  });

  it("sorts by last sign-in, with people who never signed in last either way", () => {
    expect(ids(sortRows(signedIn, PERSONNEL_SORT_ACCESSORS, { key: "lastSignIn", direction: "descending" }))).toEqual(["first", "carlo", "mark", "paolo", "admin", "admin2", "grace"]);
    expect(ids(sortRows(signedIn, PERSONNEL_SORT_ACCESSORS, { key: "lastSignIn", direction: "ascending" }))).toEqual(["paolo", "mark", "carlo", "first", "admin", "admin2", "grace"]);
  });

  it("keeps the order the accounts arrive in until a column is chosen, and pages the whole sorted list", () => {
    expect(ids(sortRows(signedIn, PERSONNEL_SORT_ACCESSORS, null))).toEqual(ids(signedIn));
    const sorted = sortRows(signedIn, PERSONNEL_SORT_ACCESSORS, { key: "person", direction: "descending" });
    expect(pageOf(sorted, 1).rows.map((row) => row.displayName)).toEqual(["Second Admin", "Paolo Santos", "Mark Dela Cruz", "LGU Admin", "Grace Bautista"]);
    expect(pageOf(sorted, 2)).toMatchObject({ page: 2, pageCount: 2, first: 6, last: 7, total: 7 });
  });
});

describe("access labels", () => {
  it("reads active, invited and deactivated states", () => {
    expect(accessOf(staff)).toBe("active");
    expect(accessOf(invited)).toBe("invited");
    expect(accessOf(deactivated)).toBe("deactivated");
    expect(accessOf({ status: "inactive", isActivated: false })).toBe("deactivated");
  });

  it("describes each access state with its sub-line", () => {
    expect(describeAccess(staff, formats)).toEqual({ access: "active", label: "Active", detail: "Can sign in" });
    expect(describeAccess(invited, formats)).toEqual({ access: "invited", label: "Invitation sent", detail: "Sent Nov 22, 2026, expires Nov 23, 2026" });
    expect(describeAccess({ ...invited, invitation: { ...invited.invitation!, expired: true } }, formats).detail).toBe("Invitation expired");
    expect(describeAccess({ ...invited, invitation: null }, formats).detail).toBe("Waiting for them to set a password");
    expect(describeAccess(deactivated, formats)).toEqual({ access: "deactivated", label: "Deactivated", detail: "Turned off Oct 31, 2026 by Carlo Mendoza" });
    expect(describeAccess({ ...deactivated, deactivatedAt: null, deactivatedByName: null }, formats).detail).toBe("Turned off");
  });

  it("uses the system date format", () => {
    expect(describeAccess(deactivated, { dateFormat: "yyyy-MM-dd", timeFormat: "24-hour" }).detail).toBe("Turned off 2026-10-31 by Carlo Mendoza");
  });

  it("shows the last sign-in in the system formats, or Never", () => {
    expect(describeLastSignIn(staff, formats)).toBe("Never");
    expect(describeLastSignIn({ lastLoginAt: "2026-11-25T07:38:00Z" }, formats)).toBe("Nov 25, 2026, 3:38 PM");
    expect(describeLastSignIn({ lastLoginAt: "2026-11-25T07:38:00Z" }, { dateFormat: "d MMM yyyy", timeFormat: "24-hour" })).toBe("25 Nov 2026, 15:38");
  });
});

describe("tags", () => {
  it("marks the viewer and the first IT account", () => {
    expect(personnelTag(firstIt, "first")).toBe("You · First IT account");
    expect(personnelTag(firstIt, "carlo")).toBe("First IT account");
    expect(personnelTag(otherIt, "carlo")).toBe("You");
    expect(personnelTag(staff, "carlo")).toBeNull();
    expect(personnelTag(staff, null)).toBeNull();
  });
});

describe("row actions and lock rules", () => {
  it("lets IT edit and deactivate an ordinary active account", () => {
    expect(personnelActions(staff, everyone, "carlo")).toEqual({ canEdit: true, resendLabel: null, canDeactivate: true, canActivate: false, lockNote: null });
  });

  it("protects the first IT account", () => {
    expect(personnelActions(firstIt, everyone, "carlo")).toMatchObject({ canEdit: false, canDeactivate: false, lockNote: "Protected" });
  });

  it("never lets you turn off your own account", () => {
    expect(personnelActions(otherIt, everyone, "carlo")).toMatchObject({ canEdit: true, canDeactivate: false, lockNote: "You" });
  });

  it("keeps the last active IT account", () => {
    const accounts = [otherIt, staff, admin, { ...firstIt, status: "inactive" as const }];
    expect(personnelActions(otherIt, accounts, "admin")).toMatchObject({ canDeactivate: false, lockNote: "Last active IT account" });
    const twoIt = [...accounts, person({ id: "it2", role: "it" })];
    expect(personnelActions(otherIt, twoIt, "admin")).toMatchObject({ canDeactivate: true, lockNote: null });
  });

  it("does not count invited IT accounts as active", () => {
    const accounts = [otherIt, person({ id: "it-invited", role: "it", isActivated: false })];
    expect(personnelActions(otherIt, accounts, "someone")).toMatchObject({ lockNote: "Last active IT account" });
  });

  it("keeps the last active Admin account", () => {
    expect(personnelActions(admin, [admin, staff, otherIt], "carlo")).toMatchObject({ canDeactivate: false, lockNote: "Last active Admin account" });
    expect(personnelActions(admin, everyone, "carlo")).toMatchObject({ canDeactivate: true, lockNote: null });
  });

  it("offers a resend for invitations and a new link once expired", () => {
    expect(personnelActions(invited, everyone, "carlo")).toEqual({ canEdit: true, resendLabel: "Send invitation again", canDeactivate: false, canActivate: false, lockNote: null });
    const expired = { ...invited, invitation: { ...invited.invitation!, expired: true } };
    expect(personnelActions(expired, everyone, "carlo").resendLabel).toBe("Send a new link");
  });

  it("offers Activate, and nothing else, on deactivated accounts", () => {
    expect(personnelActions(deactivated, everyone, "carlo")).toEqual({ canEdit: false, resendLabel: null, canDeactivate: false, canActivate: true, lockNote: null });
  });

  it("locks the role of your own IT account and of the last active IT account", () => {
    expect(lockedRoleReason(otherIt, everyone, "carlo")).toBe("You cannot remove your own IT access.");
    expect(lockedRoleReason(otherIt, [otherIt, staff], "admin")).toBe("This is the last active IT account, so its role stays IT.");
    expect(lockedRoleReason(otherIt, everyone, "admin")).toBeNull();
    expect(lockedRoleReason(staff, everyone, "carlo")).toBeNull();
  });
});

describe("email change approvals", () => {
  const accounts = [
    { ...admin, profileChangeRequests: [emailRequest({ status: "pending_verification", isVerified: false, canApprove: true, requestedValue: "admin@new.example.test" })] },
    { ...staff, profileChangeRequests: [emailRequest({ requestedValue: "mark@new.example.test", canApprove: false, requestedByAccountId: "carlo", requestedByName: "Carlo Mendoza" })] },
    { ...otherIt, profileChangeRequests: [emailRequest({ requestedByAccountId: "carlo", requestedByName: "Carlo Mendoza" })] },
    { ...secondAdmin, profileChangeRequests: [emailRequest({ status: "expired" })] },
    { ...invited, profileChangeRequests: [emailRequest({ type: "contactNumber" })] },
  ];

  it("lists open sign-in email changes, the ones the viewer can approve first, with who asked and the next step", () => {
    expect(emailChangeCallouts(accounts, "first")).toEqual([
      {
        accountId: "carlo",
        personName: "Carlo Mendoza",
        title: "Carlo Mendoza asked to change the sign-in email",
        requestedBy: "Their own request",
        requestedAt: "2026-11-20T02:00:00Z",
        from: "carlo@lgu.example.test",
        to: "new@lgu.example.test",
        verified: true,
        canApprove: true,
        state: "ready",
        status: "The new address is verified.",
      },
      {
        accountId: "mark",
        personName: "Mark Dela Cruz",
        title: "Carlo Mendoza asked to change Mark Dela Cruz's sign-in email",
        requestedBy: "Asked by Carlo Mendoza",
        requestedAt: "2026-11-20T02:00:00Z",
        from: "mark.delacruz@lgu.example.test",
        to: "mark@new.example.test",
        verified: true,
        canApprove: false,
        state: "needsAnotherIt",
        status: "The new address is verified. Another IT account has to approve it.",
      },
      {
        accountId: "admin",
        personName: "LGU Admin",
        title: "LGU Admin asked to change the sign-in email",
        requestedBy: "Their own request",
        requestedAt: "2026-11-20T02:00:00Z",
        from: "admin@lgu.example.test",
        to: "admin@new.example.test",
        verified: false,
        // An unverified address is never approvable, whatever the API says about the viewer.
        canApprove: false,
        state: "unverified",
        status: "Waiting for the new address to be verified.",
      },
    ]);
  });

  it("says when the viewer asked for the change themselves", () => {
    const [mark] = emailChangeCallouts([accounts[1]], "carlo");
    expect(mark).toMatchObject({ requestedBy: "Asked by you", state: "needsAnotherIt", canApprove: false });
    expect(EMAIL_CHANGE_STATE[mark.state]).toEqual({ chip: "Verified", tone: "success", note: "Another IT account has to approve it." });
    expect(EMAIL_CHANGE_STATE.unverified.chip).toBe("Waiting for verification");
    expect(EMAIL_CHANGE_STATE.ready.note).toBeNull();
  });

  it("counts and summarises what waits", () => {
    expect(emailChangeCount(1)).toBe("1 email change");
    expect(emailChangeCount(3)).toBe("3 email changes");
    expect(emailChangeSummary([])).toBe("Nothing is waiting for approval.");
    expect(emailChangeSummary([{ state: "ready" }, { state: "ready" }])).toBe("2 email changes waiting, all ready for you to approve");
    expect(emailChangeSummary([{ state: "ready" }, { state: "needsAnotherIt" }, { state: "unverified" }])).toBe("3 email changes waiting, 1 ready for you to approve");
    expect(emailChangeSummary([{ state: "unverified" }])).toBe("1 email change waiting, none you can approve yet");
  });

  it("moves focus to the request that takes the resolved one's place", () => {
    const left = [{ accountId: "a" }, { accountId: "b" }];
    expect(focusAfterResolve(left, 0)).toBe("a");
    expect(focusAfterResolve(left, 1)).toBe("b");
    expect(focusAfterResolve(left, 2)).toBe("b");
    expect(focusAfterResolve(left, -1)).toBe("a");
    expect(focusAfterResolve([], 0)).toBeNull();
  });
});

describe("edit review", () => {
  it("lists what an edit changes, with the portal's role names", () => {
    const account = { ...staff, firstName: "Mark", lastName: "Dela Cruz", phone: null };
    expect(personnelChanges(account, { firstName: "Mark", lastName: "Dela Cruz", email: account.email, role: "staff" })).toEqual([]);
    expect(personnelChanges(account, { firstName: "Mark", lastName: "D. Cruz", email: "m@lgu.example.test", phone: "+639171234567", role: "it" })).toEqual([
      { label: "Name", from: "Mark Dela Cruz", to: "Mark D. Cruz" },
      { label: "Work email", from: account.email, to: "m@lgu.example.test" },
      { label: "Phone", from: "Not set", to: "+639171234567" },
      { label: "Role", from: "Staff", to: "IT" },
    ]);
  });

  it("says how a new email takes effect", () => {
    expect(emailChangeEffect(staff)).toBe("verify");
    expect(emailChangeEffect(invited)).toBe("immediate");
  });
});

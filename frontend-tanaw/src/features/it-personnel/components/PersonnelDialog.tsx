import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import toast from "react-hot-toast/headless";
import { emailDeliveriesQueryKey } from "@/features/email-deliveries";
import { createLguUpdatePayload, getInitialLguEditState, getInvalidLguEditFieldNames, validateLguEditForm, type LguEditErrors, type LguEditState } from "@/features/lgu-accounts/model";
import { createLguAccount, lguAccountsQueryKey, updateLguAccount, type CreateLguAccountPayload } from "@/features/lgu-accounts/services";
import { useFocusFirstInvalidField } from "@/shared/hooks/useFocusFirstInvalidField";
import { Alert, Button, Dialog, cn, initialsOf } from "@/shared/ui-kit";
import { normalizeMiddleInitial, PERSON_NAME_MAX_LENGTH } from "@/shared/utils/accountValidation";
import { getApiErrorMessage } from "@/shared/utils/apiErrors";
import { toastMessage } from "../hooks/usePersonnelPage";
import { accessOf, emailChangeEffect, personnelChanges, roleLabelOf, type PersonnelAccess, type PersonnelAccount, type PersonnelChange, type PersonnelRole } from "../model";
import { RoleCards, PersonnelPhoneField, PersonnelTextField } from "./PersonnelFields";

type Props = {
  /** The account being edited; null to invite someone new. */
  account: PersonnelAccount | null;
  lockedRoleReason: string | null;
  onClose: () => void;
  /** Called with the new account's ID once the list has it. */
  onInvited: (accountId: string) => void;
};

const EMPTY_FORM: LguEditState = { firstName: "", middleInitial: "", lastName: "", email: "", phoneLocal: "", role: "staff" };

type Review = { payload: CreateLguAccountPayload; changes: PersonnelChange[] };

export function PersonnelDialog({ account, lockedRoleReason, onClose, onInvited }: Props) {
  const queryClient = useQueryClient();
  const focusFirstInvalidField = useFocusFirstInvalidField();
  const formId = useId();
  const editing = account !== null;
  const [form, setForm] = useState<LguEditState>(() => (account ? getInitialLguEditState(account) : EMPTY_FORM));
  const [errors, setErrors] = useState<LguEditErrors>({});
  const [review, setReview] = useState<Review | null>(null);
  const [nothingChanged, setNothingChanged] = useState(false);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: lguAccountsQueryKey }),
      queryClient.invalidateQueries({ queryKey: emailDeliveriesQueryKey }),
    ]);

  const inviteMutation = useMutation({
    mutationFn: createLguAccount,
    onSuccess: async (created) => {
      await refresh();
      toast.success(toastMessage("Invitation sent", `${created.displayName} will get a link at ${created.email}.`));
      onInvited(created.id);
    },
    onError: (error) => toast.error(toastMessage("Invitation not sent", getApiErrorMessage(error, "The invitation could not be sent. Try again."))),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: CreateLguAccountPayload) => updateLguAccount(account?.id ?? "", payload),
    onSuccess: async (updated, payload) => {
      await refresh();
      toast.success(toastMessage("Changes saved", savedMessage(account, updated.displayName, payload)));
      onClose();
    },
    onError: (error) => {
      setReview(null);
      toast.error(toastMessage("Changes not saved", getApiErrorMessage(error, "The changes could not be saved. Try again.")));
    },
  });

  const busy = inviteMutation.isPending || saveMutation.isPending;
  const close = () => {
    if (!busy) onClose();
  };

  const update = <K extends keyof LguEditState>(field: K, value: LguEditState[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setReview(null);
    setNothingChanged(false);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (review) {
      saveMutation.mutate(review.payload);
      return;
    }
    const nextErrors = validateLguEditForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      focusFirstInvalidField(event.currentTarget, getInvalidLguEditFieldNames(nextErrors));
      return;
    }
    const payload = createLguUpdatePayload(form);
    if (!account) {
      inviteMutation.mutate(payload);
      return;
    }
    const changes = personnelChanges(account, payload);
    if (!changes.length) {
      setNothingChanged(true);
      return;
    }
    setReview({ payload, changes });
  };

  const emailEffect = account ? emailChangeEffect(account) : null;
  const emailHint =
    emailEffect === "verify"
      ? "If you change it, TANAW sends a verification link to the new address. The sign-in email changes after the new address is verified and another IT account approves it."
      : emailEffect === "immediate"
        ? "They have not set a password yet, so a new address takes effect at once and a fresh invitation link goes to it."
        : "The invitation link goes to this address.";

  return (
    <Dialog
      title={account ? `Edit ${account.displayName}` : "Register personnel"}
      description={account ? "Changes take effect the next time they open TANAW." : "TANAW emails them a link to set a password. If the link expires, you can send a new one from this list."}
      onClose={close}
      closeLabel="Close"
      accent="thread"
      size="lg"
      className="it-personnel-dialog"
      initialFocus="input:not([type='hidden'])"
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={review ? () => setReview(null) : close} disabled={busy}>
            {review ? "Back to editing" : "Cancel"}
          </Button>
          <Button type="submit" form={formId} size="lg" loading={busy}>
            {!editing ? "Send invitation" : review ? "Confirm and save" : "Save changes"}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="grid gap-7">
        {account && <PersonSummary account={account} />}
        <FormSection title="Name">
          <div className="grid grid-cols-[minmax(0,1fr)_11rem_minmax(0,1fr)] items-start gap-x-4 gap-y-5 max-sm:grid-cols-[minmax(0,1fr)_5.5rem] max-sm:items-end">
            <PersonnelTextField
              name="firstName"
              label="First name"
              value={form.firstName}
              onChange={(value) => update("firstName", value)}
              error={errors.firstName}
              autoComplete="given-name"
              maxLength={PERSON_NAME_MAX_LENGTH}
            />
            <PersonnelTextField
              name="middleInitial"
              label="Middle initial"
              value={form.middleInitial}
              onChange={(value) => update("middleInitial", normalizeMiddleInitial(value))}
              error={errors.middleInitial}
              autoComplete="additional-name"
              maxLength={1}
              optional
            />
            <div className="max-sm:col-span-2">
              <PersonnelTextField
                name="lastName"
                label="Last name"
                value={form.lastName}
                onChange={(value) => update("lastName", value)}
                error={errors.lastName}
                autoComplete="family-name"
                maxLength={PERSON_NAME_MAX_LENGTH}
              />
            </div>
          </div>
        </FormSection>
        <FormSection title="Contact">
          <div className="grid grid-cols-2 items-start gap-x-4 gap-y-5 max-sm:grid-cols-1">
            <PersonnelTextField name="email" type="email" label="Work email" value={form.email} onChange={(value) => update("email", value)} error={errors.email} hint={emailHint} autoComplete="email" />
            <PersonnelPhoneField value={form.phoneLocal} onChange={(value) => update("phoneLocal", value)} error={errors.phoneLocal} />
          </div>
        </FormSection>
        <FormSection>
          <RoleCards value={form.role} onChange={(role: PersonnelRole) => update("role", role)} lockedReason={lockedRoleReason} error={errors.role} />
        </FormSection>
        {nothingChanged && (
          <p role="status" className="text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text-secondary)">
            Nothing has changed yet.
          </p>
        )}
        {review && <ChangeReview changes={review.changes} />}
      </form>
    </Dialog>
  );
}

/** One part of the form, set off from the one before by a hairline and air rather than a box. */
function FormSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-(--tanaw-border-soft) pt-6 first:border-t-0 first:pt-0">
      {title && <h3 className="text-(length:--tanaw-fs-lead) font-[650] text-(--tanaw-text)">{title}</h3>}
      {children}
    </section>
  );
}

const accessLabel: Record<PersonnelAccess, string> = { active: "Active", invited: "Invitation sent", deactivated: "Deactivated" };
const accessClass: Record<PersonnelAccess, string> = {
  active: "bg-(--tanaw-selected-bg) text-(--tanaw-accent-ink)",
  invited: "bg-(--tanaw-st-waiting-bg) text-(--tanaw-st-waiting)",
  deactivated: "bg-(--tanaw-control-bg) text-(--tanaw-text-muted)",
};

/** Who is being edited: their initials, name, current role and sign-in email, and whether the account is in use. */
function PersonSummary({ account }: { account: PersonnelAccount }) {
  const access = accessOf(account);
  return (
    <div className="flex items-center gap-4 rounded-tanaw-xl bg-(--tanaw-surface-inset) px-4 py-3.5 max-sm:flex-wrap">
      <span
        aria-hidden="true"
        className="flex size-12 shrink-0 items-center justify-center rounded-full bg-(--tanaw-selected-bg) font-display text-(length:--tanaw-fs-lead) font-bold text-(--tanaw-accent-ink) ring-1 ring-(--tanaw-success-line)"
      >
        {initialsOf(account.displayName)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-(length:--tanaw-fs-lead) font-[650] text-(--tanaw-text)">{account.displayName}</p>
        <p className="truncate text-(length:--tanaw-fs-meta) text-(--tanaw-text-muted)">
          {roleLabelOf(account.role)} <span aria-hidden="true">·</span> {account.email}
        </p>
      </div>
      <span className={cn("inline-flex h-7.5 shrink-0 items-center rounded-full px-3 text-(length:--tanaw-fs-meta) font-semibold", accessClass[access])}>{accessLabel[access]}</span>
    </div>
  );
}

function ChangeReview({ changes }: { changes: PersonnelChange[] }) {
  return (
    <Alert tone="warning" title="Save these changes?">
      <ul className="mt-1 grid gap-1.5">
        {changes.map((change) => (
          <li key={change.label} className="wrap-anywhere">
            <span className="font-semibold text-(--tanaw-text)">{change.label}: </span>
            {change.from}
            <ArrowRight size={13} aria-label="to" className="mx-1 inline align-[-2px]" />
            <span className="font-semibold text-(--tanaw-text)">{change.to}</span>
          </li>
        ))}
      </ul>
    </Alert>
  );
}

function savedMessage(account: PersonnelAccount | null, name: string, payload: CreateLguAccountPayload) {
  if (!account) return `${name}'s details are up to date.`;
  if (account.email !== payload.email) {
    return account.isActivated ? `A verification link went to ${payload.email}. The sign-in email changes once it is verified and approved.` : `A new invitation link went to ${payload.email}.`;
  }
  if (account.role !== payload.role) return `${name} is now ${roleLabelOf(payload.role)}.`;
  return `${name}'s details are up to date.`;
}

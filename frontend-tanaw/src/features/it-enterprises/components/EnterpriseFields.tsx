import { useId, useState, type ReactNode } from "react";
import { attractionClassifications, otherAttractionCode } from "@/contracts/generated/attractions";
import type { EnterpriseFormErrors, EnterpriseFormState } from "@/features/enterprise-accounts/model";
import { sanPedroBarangays } from "@/shared/data/enterpriseOptions";
import { Input, Select, cn, controlClassName } from "@/shared/ui-kit";
import { PERSON_NAME_MAX_LENGTH, PHILIPPINE_MOBILE_ERROR, normalizeMiddleInitial, pastedPhilippineMobile, readPhilippineMobileInput } from "@/shared/utils/accountValidation";
import { FieldError, FieldLabel } from "./StateText";

export type TextField = Exclude<keyof EnterpriseFormState, "openingHours">;

/**
 * The DOT categories to choose from. "Others (Please specify)" is left out of the list; an enterprise
 * already saved with it keeps it, so its category still shows until it is changed.
 */
const allAttractionOptions = attractionClassifications.map((item) => ({
  value: item.code,
  label: item.category,
  meta: `${item.code} · ${item.type}`,
  searchText: `${item.type} ${item.portfolioCategory} ${item.ntdpCode}`,
}));
const attractionOptions = allAttractionOptions.filter((option) => option.value !== otherAttractionCode);

const barangayOptions = sanPedroBarangays.map((name) => [name, name] as const);

type FieldsProps = {
  form: EnterpriseFormState;
  errors: EnterpriseFormErrors;
  onChange: (field: TextField, value: string) => void;
};

/** One text field with its label and error, wrapped so the form-error helper can find it. */
function TextInput({
  field,
  label,
  form,
  errors,
  onChange,
  type = "text",
  optional = false,
  className,
  ...props
}: FieldsProps & {
  field: TextField;
  label: string;
  type?: string;
  optional?: boolean;
  className?: string;
  placeholder?: string;
  autoComplete?: string;
  maxLength?: number;
  inputMode?: "numeric" | "text" | "email";
  normalize?: (value: string) => string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const { normalize, ...inputProps } = props;
  return (
    <div data-field-name={field} className={className}>
      <FieldLabel htmlFor={id} optional={optional}>
        {label}
      </FieldLabel>
      <Input
        id={id}
        name={field}
        type={type}
        value={form[field]}
        invalid={Boolean(errors[field])}
        aria-describedby={errors[field] ? errorId : undefined}
        required={!optional}
        onChange={(event) => onChange(field, normalize ? normalize(event.target.value) : event.target.value)}
        {...inputProps}
      />
      <FieldError id={errorId}>{errors[field]}</FieldError>
    </div>
  );
}

export function NameField(props: FieldsProps) {
  return <TextInput {...props} field="enterpriseName" label="Enterprise name" placeholder="For example: Cuyab River Eco Park" maxLength={120} />;
}

/** The DOT attraction category, and what it is when "Other". */
export function AttractionFields({ form, errors, onChange, className }: FieldsProps & { className?: string }) {
  const id = useId();
  return (
    <div className={cn("grid grid-cols-1 gap-6 max-sm:gap-5", className)}>
      <div data-field-name="attractionCode">
        <FieldLabel htmlFor={id}>Attraction type</FieldLabel>
        <Select
          id={id}
          name="attractionCode"
          ariaLabel="Attraction type"
          placeholder="Choose a DOT attraction category"
          options={form.attractionCode === otherAttractionCode ? allAttractionOptions : attractionOptions}
          value={form.attractionCode}
          onChange={(value) => onChange("attractionCode", value)}
          error={errors.attractionCode}
          required
          searchable
          searchPlaceholder="Search category, type or code"
          focusOnFormError
        />
      </div>
      {form.attractionCode === otherAttractionCode && (
        <TextInput form={form} errors={errors} onChange={onChange} field="attractionDescription" label="What kind of attraction is it?" maxLength={120} />
      )}
    </div>
  );
}

/** The street address and barangay under the map. */
export function AddressFields({ form, errors, onChange }: FieldsProps) {
  const barangayId = useId();
  return (
    <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-x-4 gap-y-6 max-sm:grid-cols-1 max-sm:gap-y-5">
      <TextInput form={form} errors={errors} onChange={onChange} field="address" label="Block, lot and street" placeholder="For example: Lakeside Road" maxLength={200} />
      <div data-field-name="barangay">
        <FieldLabel htmlFor={barangayId}>Barangay</FieldLabel>
        <Select
          id={barangayId}
          name="barangay"
          ariaLabel="Barangay"
          placeholder="Choose a barangay"
          options={barangayOptions}
          value={form.barangay}
          onChange={(value) => onChange("barangay", value)}
          error={errors.barangay}
          required
          searchable
          searchPlaceholder="Search barangays"
          focusOnFormError
        />
      </div>
    </div>
  );
}

/** First name, middle initial and last name of the owner or manager. */
export function ManagerFields(props: FieldsProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-(length:--tanaw-fs-meta,0.875rem) font-medium text-(--tanaw-text-secondary)">Owner or manager</legend>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] gap-x-4 gap-y-6 max-sm:grid-cols-[minmax(0,1fr)_5rem] max-sm:items-end max-sm:gap-x-3 max-sm:gap-y-5">
        <TextInput {...props} field="managerFirstName" label="First name" autoComplete="given-name" maxLength={PERSON_NAME_MAX_LENGTH} />
        <TextInput {...props} field="managerMiddleInitial" label="M.I." optional autoComplete="additional-name" maxLength={1} normalize={normalizeMiddleInitial} />
        <TextInput {...props} field="managerLastName" label="Last name" autoComplete="family-name" maxLength={PERSON_NAME_MAX_LENGTH} className="max-sm:col-span-2" />
      </div>
    </fieldset>
  );
}

/** A Philippine mobile number: +63 and ten digits starting with 9. */
export function ContactNumberInput({ form, errors, onChange }: FieldsProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const [typingError, setTypingError] = useState("");
  const error = errors.contactLocal || typingError;
  const update = (value: string) => {
    const digits = readPhilippineMobileInput(value);
    if (digits === null) {
      setTypingError(PHILIPPINE_MOBILE_ERROR);
      return;
    }
    setTypingError("");
    onChange("contactLocal", digits);
  };
  return (
    <div data-field-name="contactNumber">
      <FieldLabel htmlFor={id} optional>
        Contact number
      </FieldLabel>
      <div
        className={cn(
          controlClassName,
          "tanaw-field group flex h-11 items-stretch overflow-hidden p-0 focus-within:border-(--tanaw-accent-ink) focus-within:bg-(--tanaw-control-bg-focus) focus-within:shadow-(--tanaw-field-ring)",
          error && "border-(--tanaw-error) hover:border-(--tanaw-error)",
        )}
      >
        <span
          aria-hidden="true"
          className="ease-tanaw-out flex items-center pr-2.5 pl-3.5 text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text-secondary) tabular-nums transition-colors duration-200 group-focus-within:text-(--tanaw-accent-ink)"
        >
          +63
        </span>
        <span aria-hidden="true" className="my-2.5 w-px shrink-0 bg-(--tanaw-control-border-hover)" />
        <input
          id={id}
          name="contactNumber"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          data-form-error-focus
          value={form.contactLocal}
          maxLength={10}
          placeholder="9171234567"
          onChange={(event) => update(event.target.value)}
          // A pasted "0917 123 4567" or "+63 917-123-4567" is longer than the ten-digit limit, so it is read before the limit cuts it.
          onPaste={(event) => {
            event.preventDefault();
            const input = event.currentTarget;
            update(pastedPhilippineMobile(input.value, event.clipboardData.getData("text"), input.selectionStart, input.selectionEnd));
          }}
          className="min-w-0 flex-1 bg-transparent px-3 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text) outline-none placeholder:text-(--tanaw-text-placeholder)"
        />
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

export function EmailField({ hint, ...props }: FieldsProps & { hint?: ReactNode }) {
  return (
    <div>
      <TextInput {...props} field="email" label="Owner email" type="email" inputMode="email" autoComplete="email" placeholder="The sign-in invitation goes here" maxLength={254} />
      {hint && <p className="mt-1.5 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">{hint}</p>}
    </div>
  );
}

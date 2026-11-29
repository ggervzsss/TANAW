import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export type DetailFieldProps = {
  label: string;
  value: ReactNode;
  /** "card" sits on a hairline with air (detail dialogs); "plain" is label above value with no line. */
  variant?: "card" | "plain";
  className?: string;
};

/** A label and value pair for detail dialogs and summaries. */
export function DetailField({ label, value, variant = "card", className }: DetailFieldProps) {
  return (
    <div data-detail-field className={cn(variant === "card" && "border-b border-(--tanaw-border-soft) py-3", className)}>
      <p className="mb-1 text-(length:--tanaw-fs-meta) font-medium text-(--tanaw-text-muted)">{label}</p>
      <div className="text-(length:--tanaw-fs-body) leading-relaxed font-semibold wrap-break-word text-(--tanaw-text)">{value}</div>
    </div>
  );
}

export type DetailListProps = {
  items: ReadonlyArray<{ label: string; value: ReactNode }>;
  /** Columns at wide widths; always one column on phones. */
  columns?: 1 | 2 | 3;
  className?: string;
};

/** Several label and value pairs as a description list. */
export function DetailList({ items, columns = 2, className }: DetailListProps) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-4", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-2 lg:grid-cols-3", className)}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-(length:--tanaw-fs-meta) font-medium text-(--tanaw-text-muted)">{item.label}</dt>
          <dd className="mt-1 text-(length:--tanaw-fs-body) font-semibold wrap-break-word text-(--tanaw-text)">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

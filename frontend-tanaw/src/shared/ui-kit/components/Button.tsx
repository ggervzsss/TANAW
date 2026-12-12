import { Check } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "danger" | "destructive" | "ghost" | "link";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  children: ReactNode;
  /** primary: the one Civic Green action; secondary: a quiet tint; danger: a red tint for destructive actions; destructive: solid red, for the confirm button of a destructive confirmation; ghost: no fill until hovered; link: inline text. */
  variant?: ButtonVariant;
  /** sm 40px (14px text), md 44px (15px, the default), lg 48px (16px); on touch screens sm is 44px too. */
  size?: ButtonSize;
  /** Shows a spinner, keeps the width and blocks presses. */
  loading?: boolean;
  /**
   * Shows a check in the spinner's place, written in as the spinner goes, for the moment after the
   * action went through (keep it about 1.5s, then clear it). Set it only once the server has
   * confirmed: never ahead of the answer.
   */
  succeeded?: boolean;
  /** An icon before the label (lucide icons at 16-18px fit). */
  leadingIcon?: ReactNode;
  /** An icon after the label. */
  trailingIcon?: ReactNode;
  fullWidth?: boolean;
};

const base =
  "tanaw-button relative isolate inline-flex shrink-0 items-center justify-center gap-2 rounded-tanaw-md font-semibold tracking-[-0.006em] whitespace-nowrap transition-[background-color,border-color,color,box-shadow,translate,scale,opacity] duration-200 ease-tanaw-out select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-(--tanaw-press-scale) active:duration-(--tanaw-duration-press) disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 motion-reduce:transition-none motion-reduce:active:scale-100";

/* Hover lifts a button by a pixel and pressing settles it back; the kit stylesheet (Controls.css) adds the
   light sweep across the primary button and the icon nudges. */
const lift = "enabled:hover:-translate-y-px enabled:active:translate-y-0 motion-reduce:enabled:hover:translate-y-0";

const variants: Record<ButtonVariant, string> = {
  primary: cn(
    "bg-(--tanaw-action) text-(--tanaw-on-action) shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(5_91_37/0.18)] enabled:hover:bg-(--tanaw-action-hover) enabled:hover:shadow-(--tanaw-button-lift)",
    lift,
  ),
  secondary: cn(
    "border border-transparent bg-(--tanaw-control-bg) text-(--tanaw-text) enabled:hover:border-(--tanaw-control-border) enabled:hover:bg-(--tanaw-control-bg-hover)",
    lift,
  ),
  danger: cn("border border-transparent bg-(--tanaw-tonal-danger) text-(--tanaw-danger) enabled:hover:bg-(--tanaw-tonal-danger-hover)", lift),
  destructive: cn(
    "bg-(--tanaw-danger-action) text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(127_29_29/0.2)] enabled:hover:bg-(--tanaw-danger-action-hover) enabled:hover:shadow-[0_8px_20px_-6px_rgb(180_35_24/0.45)]",
    lift,
  ),
  ghost: "text-(--tanaw-text-secondary) enabled:hover:bg-(--tanaw-control-bg) enabled:hover:text-(--tanaw-text)",
  // On touch screens an inline link reaches a 44px-tall target through an invisible margin round its words.
  link: "h-auto! px-0! text-(--tanaw-accent-ink) underline-offset-4 hover:underline active:scale-100 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3 pointer-coarse:after:content-['']",
};

/* On touch screens sm grows to 44px like md, so every button is an easy press. */
const sizes: Record<ButtonSize, string> = {
  sm: "h-10 px-4 text-(length:--tanaw-fs-meta) pointer-coarse:h-11",
  md: "h-11 px-5 text-[0.9375rem]",
  lg: "h-12 px-6 text-(length:--tanaw-fs-body)",
};

/**
 * The one TANAW button: 12px corners, sentence case, Civic Green only for the primary action. Secondary,
 * danger and ghost buttons are tonal (a soft tint, never a white box), so they sit on the page like the fields.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { children, variant = "primary", size = "md", loading = false, succeeded = false, leadingIcon, trailingIcon, fullWidth = false, className, disabled, type = "button", ...props },
  ref,
) {
  const iconSize = size === "sm" ? 15 : 17;
  // The leading slot morphs: its icon becomes the spinner while working, and the spinner becomes a check when done.
  const lead = loading ? (
    <Spinner size={iconSize} label="" className="tanaw-button__busy" />
  ) : succeeded ? (
    <Check size={iconSize} strokeWidth={2.6} aria-hidden="true" className="tanaw-button__done" />
  ) : (
    leadingIcon
  );
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-variant={variant}
      data-succeeded={succeeded || undefined}
      className={cn(base, variants[variant], sizes[size], fullWidth && "w-full", className)}
      {...props}
    >
      {lead}
      <span className="min-w-0 truncate">{children}</span>
      {!loading && !succeeded && trailingIcon}
    </button>
  );
});

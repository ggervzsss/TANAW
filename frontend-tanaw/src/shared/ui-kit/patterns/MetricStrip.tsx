import { Fragment, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { RollingNumber } from "../components/RollingNumber";
import { figureValue } from "../lib/rolling-number";
import { Skeleton } from "../components/Spinner";
import { cn } from "../lib/cn";
import { useSkeletonReveal } from "../lib/skeleton";
import { fadeInDown } from "../lib/motion";

/** The category tone colours a figure's icon, dot and detail line; the count stays Ink unless emphasized. */
export type MetricTone = "danger" | "info" | "neutral" | "purple" | "success" | "teal" | "warning";

/** One figure in the strip. */
export type Metric = {
  id: string;
  title: string;
  value: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  tone?: MetricTone;
  badge?: ReactNode;
  isLoading?: boolean;
  showPulse?: boolean;
  showStatusDot?: boolean;
  emphasizeValue?: boolean;
  valueTitle?: string;
  href?: string;
  onClick?: () => void;
  ariaLabel?: string;
  testId?: string;
};

/** A last segment holding a control instead of a figure, such as a reporting-period select. */
export type MetricStripControl = {
  id: string;
  title: string;
  description?: ReactNode;
  content: ReactNode;
};

export type MetricStripProps = {
  metrics: readonly Metric[];
  ariaLabel?: string;
  controlSegment?: MetricStripControl;
  /** "scroll" (default) keeps one row that scrolls sideways; "grid" wraps into 1, 2 or 4 columns. */
  layout?: "scroll" | "grid";
  className?: string;
};

const toneClasses: Record<
  MetricTone,
  {
    description: string;
    dot: string;
    icon: string;
    value: string;
  }
> = {
  danger: {
    description: "text-red-600 dark:text-red-300",
    dot: "bg-red-500 dark:bg-red-400",
    icon: "text-red-600 dark:text-red-300",
    value: "text-red-700 dark:text-red-200",
  },
  info: {
    description: "text-blue-700 dark:text-blue-300",
    dot: "bg-blue-500 dark:bg-blue-400",
    icon: "text-blue-600 dark:text-blue-300",
    value: "text-blue-700 dark:text-blue-200",
  },
  neutral: {
    description: "text-slate-500 dark:text-slate-400",
    dot: "bg-slate-400 dark:bg-slate-500",
    icon: "text-slate-500 dark:text-slate-300",
    value: "text-slate-800 dark:text-slate-100",
  },
  purple: {
    description: "text-violet-700 dark:text-violet-300",
    dot: "bg-violet-500 dark:bg-violet-400",
    icon: "text-violet-600 dark:text-violet-300",
    value: "text-violet-700 dark:text-violet-200",
  },
  success: {
    description: "tanaw-unified-metrics__success-detail text-emerald-700",
    dot: "tanaw-unified-metrics__success-dot bg-emerald-500",
    icon: "tanaw-unified-metrics__success-detail text-emerald-700",
    value: "tanaw-unified-metrics__success-value text-emerald-800",
  },
  teal: {
    description: "text-teal-700 dark:text-teal-300",
    dot: "bg-teal-500 dark:bg-teal-400",
    icon: "text-teal-700 dark:text-teal-300",
    value: "text-teal-800 dark:text-teal-200",
  },
  warning: {
    description: "text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500 dark:bg-amber-400",
    icon: "text-amber-700 dark:text-amber-300",
    value: "text-amber-800 dark:text-amber-200",
  },
};

/**
 * The metric strip: several figures side by side on the page surface, separated by fading
 * dividers, between a hairline above and below. No card: each figure has a sentence-case
 * label, a 40px tabular count and a one-line detail, and tints softly on hover.
 */
export function MetricStrip({ metrics, ariaLabel = "Summary metrics", controlSegment, layout = "scroll", className = "" }: MetricStripProps) {
  const grid = layout === "grid";
  const instanceId = useId();

  return (
    <motion.section
      aria-label={ariaLabel}
      className={cn("tanaw-unified-metrics relative overflow-hidden border-b border-(--tanaw-border-soft) transition-[border-color] duration-200", className)}
      variants={fadeInDown}
      data-unified-metrics-header
    >
      <div className="tanaw-unified-metrics__accent absolute inset-x-0 top-0 z-20 h-px" aria-hidden="true" data-metrics-accent />
      <div
        className="tanaw-unified-metrics__scroller overflow-x-auto py-2 max-sm:py-0 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-(--tanaw-focus-ring)"
        tabIndex={0}
        aria-label={`${ariaLabel}; scroll horizontally for additional metrics when needed`}
      >
        <ul className={grid ? "grid min-w-0 grid-cols-2 items-stretch max-[22.5rem]:grid-cols-1 xl:grid-cols-4" : "tanaw-metric-row flex min-w-max items-stretch"} role="list">
          {metrics.map((metric, index) => (
            <Fragment key={metric.id}>
              {index > 0 && grid === false && <MetricDivider />}
              <MetricSegment metric={metric} labelId={`${instanceId}-${metric.id}-label`} grid={grid} />
            </Fragment>
          ))}
          {controlSegment && (
            <>
              {metrics.length > 0 && <MetricDivider />}
              <li className="tanaw-metric-control flex min-w-60 flex-1 basis-60">
                <div className="tanaw-unified-metrics__segment group relative flex min-h-40 w-full flex-col justify-between overflow-hidden px-6 py-6 sm:px-7 sm:py-7">
                  <span className="tanaw-unified-metrics__hover pointer-events-none absolute inset-0" aria-hidden="true" />
                  <div className="relative z-10">
                    <p className="text-(length:--tanaw-fs-meta) leading-5 font-semibold text-(--tanaw-text-secondary)">{controlSegment.title}</p>
                    {controlSegment.description && <div className="mt-3 text-(length:--tanaw-fs-meta) leading-relaxed font-medium text-(--tanaw-text-muted)">{controlSegment.description}</div>}
                  </div>
                  <div className="relative z-10 mt-5">{controlSegment.content}</div>
                </div>
              </li>
            </>
          )}
        </ul>
      </div>
    </motion.section>
  );
}

function MetricDivider() {
  return (
    <li
      className="my-5 w-px shrink-0 self-stretch max-sm:hidden bg-linear-to-b from-transparent via-(--tanaw-border) to-transparent opacity-80"
      aria-hidden="true"
      role="presentation"
      data-metric-divider
    />
  );
}

function MetricSegment({ metric, labelId, grid }: { metric: Metric; labelId: string; grid: boolean }) {
  const tone = toneClasses[metric.tone ?? "neutral"];
  const Icon = metric.icon;
  const value = normalizedMetricValue(metric.value);
  const valueRef = useRef<HTMLParagraphElement>(null);
  useSkeletonReveal(valueRef, Boolean(metric.isLoading));
  const interactiveClassName = metric.href || metric.onClick ? "focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-(--tanaw-focus-ring)" : "";
  const content = (
    <>
      <span className="tanaw-unified-metrics__hover pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative z-10 flex w-full items-start justify-between gap-5">
        <div className="min-w-0 flex-1">
          <div className="flex min-h-5 items-start gap-2.5">
            <p id={labelId} className="min-w-0 text-(length:--tanaw-fs-meta) leading-5 font-semibold text-(--tanaw-text-secondary)">
              {metric.title}
            </p>
            {metric.badge && <span className="shrink-0">{metric.badge}</span>}
          </div>
          {metric.isLoading ? (
            <div className="mt-3" role="status" aria-label={`Loading ${metric.title}`}>
              <Skeleton className="h-10 w-24" />
            </div>
          ) : (
            <p
              ref={valueRef}
              className={`tanaw-unified-metrics__value mt-3 max-w-full text-4xl leading-none max-sm:text-(length:--tanaw-fs-stat) font-semibold tracking-tight text-(--tanaw-text) tabular-nums sm:text-[2.5rem] ${metric.emphasizeValue ? tone.value : ""}`}
              aria-labelledby={labelId}
              title={metric.valueTitle}
            >
              <RollingValue value={value} />
            </p>
          )}
          {metric.description && (
            <div className={`mt-3 flex items-start gap-2.5 text-(length:--tanaw-fs-meta) leading-relaxed font-medium ${tone.description}`}>
              {metric.showStatusDot !== false && (
                <span className={`mt-[0.42em] h-2 w-2 shrink-0 rounded-full ${tone.dot} ${metric.showPulse ? "animate-pulse motion-reduce:animate-none" : ""}`} aria-hidden="true" />
              )}
              <span className="min-w-0">{metric.description}</span>
            </div>
          )}
        </div>
        {Icon && <Icon className={`tanaw-unified-metrics__icon h-5 w-5 shrink-0 ${tone.icon}`} aria-hidden="true" />}
      </div>
    </>
  );
  const segmentClassName = cn(
    "tanaw-unified-metrics__segment group relative flex min-h-40 w-full flex-1 overflow-hidden text-left",
    grid ? "min-w-0 px-5 py-7 max-sm:min-h-0 max-sm:px-4 max-sm:py-3.5" : "min-w-52 basis-52 px-6 py-6 max-sm:min-h-0 max-sm:min-w-0 max-sm:basis-auto max-sm:px-4 max-sm:py-3.5 sm:min-w-56 sm:basis-56 sm:px-7 sm:py-7",
    interactiveClassName,
  );

  return (
    <li className={grid ? "flex min-w-0 border-r border-b border-(--tanaw-border-soft)" : "tanaw-metric-cell flex min-w-52 flex-1 basis-52 sm:min-w-56 sm:basis-56"} data-metric-segment={metric.id} data-testid={metric.testId}>
      {metric.href ? (
        <a href={metric.href} className={segmentClassName} aria-label={metric.ariaLabel}>
          {content}
        </a>
      ) : metric.onClick ? (
        <button type="button" onClick={metric.onClick} className={segmentClassName} aria-label={metric.ariaLabel}>
          {content}
        </button>
      ) : (
        <div className={segmentClassName}>{content}</div>
      )}
    </li>
  );
}

/**
 * A figure that changes rolls only the digits that changed (RollingNumber); a reading that is not a
 * figure (a word, "—") swaps with the short roll-in of .tanaw-roll instead of a blink. The first
 * reading shows as it is.
 */
function RollingValue({ value }: { value: ReactNode }) {
  const [shown, setShown] = useState(value);
  const [changed, setChanged] = useState(false);
  if (shown !== value) {
    setShown(value);
    setChanged(true);
  }
  if (typeof value === "number" || (typeof value === "string" && figureValue(value) !== null)) return <RollingNumber value={value} />;
  if (!changed || typeof value !== "string") return <>{value}</>;
  return (
    <span key={value} className="tanaw-roll">
      {value}
    </span>
  );
}

function normalizedMetricValue(value: ReactNode) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number" && Number.isNaN(value)) return "—";
  return value;
}

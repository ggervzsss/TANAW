/*
 * This app's shared UI components, helpers and page patterns. The look they follow is described in
 * DESIGN.md at the repository root; the other TANAW app keeps its own copy and may differ.
 */

// Primitives
export { Alert, type AlertProps, type AlertTone } from "./components/Alert";
export { Badge, type BadgeProps, type BadgeTone } from "./components/Badge";
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from "./components/Button";
export { Card, CardFooter, CardHeader, type CardHeaderProps, type CardPadding, type CardProps } from "./components/Card";
export { ConfirmDialog, type ConfirmDialogProps } from "./components/ConfirmDialog";
export { Dialog, type DialogProps, type DialogSize } from "./components/Dialog";
export { LiquidGlassFilter } from "./components/LiquidGlass";
export { ExpandableText, type ExpandableTextProps } from "./components/ExpandableText";
export { ModalPortal, type ModalPortalProps } from "./components/ModalPortal";
export { Pagination, type PaginationProps } from "./components/Pagination";
export { RollingNumber, type RollingNumberProps } from "./components/RollingNumber";
export { StepProgress, type StepProgressProps } from "./components/StepProgress";
export { SuccessMark, type SuccessMarkProps } from "./components/SuccessMark";
export { SortButton, type SortButtonProps } from "./components/SortButton";
export { Select, type SelectOption, type SelectProps } from "./components/Select";
export { Skeleton, SkeletonLine, SkeletonText, Spinner, type SkeletonLineProps, type SkeletonProps, type SkeletonTextProps, type SpinnerProps } from "./components/Spinner";
export { Switch, type SwitchProps } from "./components/Switch";
export { Textarea, type TextareaProps } from "./components/Textarea";
export { Tooltip, type TooltipProps } from "./components/Tooltip";

// Patterns
export { DatePicker, TimePicker, type DatePickerProps, type TimePickerProps } from "./patterns/DatePicker";
export { MetricStrip, type Metric, type MetricStripControl, type MetricStripProps, type MetricTone } from "./patterns/MetricStrip";
export { MonthPicker, type MonthChoice, type MonthPickerProps, type PickerMonth } from "./patterns/MonthPicker";
export { PasswordMatchIndicator, PasswordRequirements, type PasswordMatchIndicatorProps, type PasswordRequirementStatus, type PasswordRequirementsProps } from "./patterns/PasswordRequirements";
export { TopbarNavigation } from "./patterns/TopbarNavigation";
export { UnsavedChangesBar, type UnsavedChangesBarProps } from "./patterns/UnsavedChangesBar";
export { ViewSkeleton, type ViewSkeletonProps, type ViewSkeletonVariant } from "./patterns/ViewSkeleton";

// Helpers
export { formatCalendarDay, formatClockTime, philippineTodayIso, type PickerDateFormat, type PickerTimeFormat } from "./lib/calendarDate";
export { cn } from "./lib/cn";
export { DROPDOWN_SEARCH_MIN_OPTIONS, getNextDropdownIndex, shouldShowDropdownSearch, type DropdownKey } from "./lib/dropdown";
export { useDialogFocus } from "./lib/focus-trap";
export { initialsOf } from "./lib/initials";
export { LIQUID_GLASS_FILTER_ID, refractionMode, supportsBackdropRefraction, useGlassMirror, useLiquidGlass, type LiquidGlass, type RefractionMode } from "./lib/liquidGlassMap";
export {
  ROLL_MS,
  STAGGER_MAX_MS,
  STAGGER_STEP_MS,
  dialogIn,
  easeEmphasizedCss,
  easeIn,
  easeInCss,
  easeOut,
  easeOutCss,
  fadeInDown,
  glide,
  popIn,
  prefersReducedMotion,
  staggerDelay,
} from "./lib/motion";
export { PRESS_ORIGIN_FRESH_MS, recentPress, trackPressOrigins, transformOriginFor, type PressPoint } from "./lib/press-origin";
export { figureValue, rollTarget } from "./lib/rolling-number";
export { flashChange, useChangeHighlight, useCountBump } from "./lib/change-highlight";
export { SUCCESS_FLASH_MS, useSuccessFlash } from "./lib/success-flash";
export { usePageEnter } from "./lib/page-enter";
export { hasVisualOverflow } from "./lib/overflow";
export { useExclusivePopupDismissal } from "./lib/popup-dismissal";
export { visiblePages } from "./lib/pagination";
export {
  DEFAULT_PAGE_SIZE,
  ariaSortFor,
  compareSortValues,
  nextSort,
  pageOf,
  pageSummary,
  sortRows,
  type SortAccessors,
  type SortDirection,
  type SortValue,
  type TablePage,
  type TableSort,
} from "./lib/tableView";
export { useTableView, type TableView, type TableViewOptions } from "./lib/useTableView";
export { toSentenceCase } from "./lib/sentence-case";
export { SAVED_NOTICE_MS, isFloating, savedJustNow, unsavedChangesLine, unsavedChangesStatus, type UnsavedChangesState, type UnsavedChangesStatus } from "./lib/unsavedChanges";
export { SKELETON_WAIT_MS, SkeletonScreenReveal, syncSkeletonSweep, useSkeletonReveal, useSkeletonScreen } from "./lib/skeleton";

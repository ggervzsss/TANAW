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
export { DetailField, DetailList, type DetailFieldProps, type DetailListProps } from "./components/DetailField";
export { Dialog, type DialogProps, type DialogSize } from "./components/Dialog";
export { EmptyState, type EmptyStateProps } from "./components/EmptyState";
export { ExpandableText, type ExpandableTextProps } from "./components/ExpandableText";
export { Input, controlClassName, type InputProps } from "./components/Input";
export { Textarea, type TextareaProps } from "./components/Textarea";
export { ModalPortal, type ModalPortalProps } from "./components/ModalPortal";
export { SearchField, type SearchFieldProps } from "./components/SearchField";
export { SegmentedControl, type SegmentedControlProps, type SegmentedOption } from "./components/SegmentedControl";
export { Pagination, type PaginationProps } from "./components/Pagination";
export { RollingNumber, type RollingNumberProps } from "./components/RollingNumber";
export { figureValue, rollTarget } from "./lib/rolling-number";
export { StepProgress, type StepProgressProps } from "./components/StepProgress";
export { SuccessMark, type SuccessMarkProps } from "./components/SuccessMark";
export { SortButton, type SortButtonProps } from "./components/SortButton";
export { TableSortControl, type TableSortControlProps } from "./components/TableSortControl";
export { Select, type SelectOption, type SelectProps } from "./components/Select";
export { Skeleton, SkeletonText, Spinner, type SkeletonProps, type SkeletonTextProps, type SpinnerProps } from "./components/Spinner";
export { StatusPill, type StatusPillProps } from "./components/StatusPill";
export { Switch, type SwitchProps } from "./components/Switch";
export { Tabs, type TabItem, type TabsProps } from "./components/Tabs";
export { Tooltip, type TooltipProps } from "./components/Tooltip";
export { LiquidGlassFilter } from "./components/LiquidGlass";
export { GlassSurface, MorphShape } from "./components/GlassSurface";
export { FloatingPanel } from "./components/FloatingPanel";

// Patterns
export { CalendarMonth, type CalendarMonthProps, type CalendarView } from "./patterns/CalendarMonth";
export { DatePicker, type DatePickerProps } from "./patterns/DatePicker";
export { DateRangePicker, type DateRangePickerProps } from "./patterns/DateRangePicker";
export { TimeColumns, type TimeColumnsProps } from "./patterns/TimeColumns";
export { TimePicker, type TimePickerProps } from "./patterns/TimePicker";
export { MonthPicker, type MonthPickerProps } from "./patterns/MonthPicker";
export { MetricStrip, type Metric, type MetricStripControl, type MetricStripProps, type MetricTone } from "./patterns/MetricStrip";
export { PasswordMatchIndicator, PasswordRequirements, type PasswordMatchIndicatorProps, type PasswordRequirementStatus, type PasswordRequirementsProps } from "./patterns/PasswordRequirements";
export { PortalPageHeader, type PortalPageHeaderProps } from "./patterns/PortalPageHeader";
export { TopbarNavigation } from "./patterns/TopbarNavigation";
export { UnsavedChangesBar, type UnsavedChangesBarProps } from "./patterns/UnsavedChangesBar";
export { ViewSkeleton, type ViewSkeletonProps, type ViewSkeletonVariant } from "./patterns/ViewSkeleton";

// Helpers
export { cn } from "./lib/cn";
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
export { recordStatusTextClass, type RecordStatusTone } from "./lib/recordStatus";
export {
  DATE_RANGE_PRESETS,
  customRange,
  formatRangeLabel,
  formatRangeText,
  isInDateRange,
  isValidDateRange,
  monthRange,
  parseIsoDate,
  presetRange,
  rangeDayCount,
  rangeEndMonth,
  toIsoDate,
  type DateRange,
  type DateRangePreset,
} from "./lib/dateRange";
export { formatCalendarDay, formatClockTime, joinDateTime, philippineTodayIso, splitDateTime, type PickerDateFormat, type PickerTimeFormat } from "./lib/calendarDate";
export { DROPDOWN_SEARCH_MIN_OPTIONS, getNextDropdownIndex, shouldShowDropdownSearch, type DropdownKey } from "./lib/dropdown";
export { useDialogFocus } from "./lib/focus-trap";
export { initialsOf } from "./lib/initials";
export {
  DISPERSION_PX,
  LIQUID_GLASS_FILTER_ID,
  REFRACTION_PX,
  channelMatrix,
  displacementField,
  refractionMode,
  rimDepth,
  supportsBackdropRefraction,
  useGlassMirror,
  useLiquidGlass,
  type GlassSize,
  type LiquidGlass,
  type RefractionMode,
} from "./lib/liquidGlassMap";
export { SAVED_NOTICE_MS, isFloating, savedJustNow, unsavedChangesLine, unsavedChangesStatus, type UnsavedChangesState, type UnsavedChangesStatus } from "./lib/unsavedChanges";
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
  settle,
  sheetSpring,
  staggerDelay,
} from "./lib/motion";
export { VelocityTracker, isFling, projectDistance, rubberBand, type FlingInput } from "./lib/gesture";
export { useSwipeDismiss, type SwipeDirection, type SwipeDismissOptions } from "./lib/swipe-dismiss";
export { PRESS_ORIGIN_FRESH_MS, recentPress, recentPressControl, trackPressOrigins, transformOriginFor, type PressPoint } from "./lib/press-origin";
export { MORPH_CLOSE, MORPH_OPEN, morphBoxOf, useOriginMorph, type GlassFrame, type MorphRadius, type OriginMorph } from "./lib/originMorph";
export { flashChange, useChangeHighlight, useCountBump } from "./lib/change-highlight";
export { SUCCESS_FLASH_MS, useSuccessFlash } from "./lib/success-flash";
export { SHARED_ELEMENT_MS, captureSharedElement, useSharedElementTarget, type SharedElementTargetOptions } from "./lib/shared-element";
export { usePageEnter } from "./lib/page-enter";
export { SKELETON_WAIT_MS, SkeletonScreenReveal, syncSkeletonSweep, useSkeletonReveal, useSkeletonScreen } from "./lib/skeleton";
export { hasVisualOverflow } from "./lib/overflow";
export { useExclusivePopupDismissal } from "./lib/popup-dismissal";
export { isMonthInRange, pickerMonthLabel, type PickerMonth } from "./lib/pickerMonth";
export { endsTextSelection, nestedRowControl, openRowFromClick } from "./lib/rowClick";
export { toSentenceCase } from "./lib/sentence-case";

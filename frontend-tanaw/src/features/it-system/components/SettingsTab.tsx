import { CalendarClock, Cctv, Check, Database, FileClock, Globe2, LoaderCircle, ShieldCheck, Trash2, Wrench, type LucideIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { getRoleSettingsPath } from "@/app/routers/roleRoutes";
import { MaintenanceBanner } from "@/features/system-notice";
import { MONTH_NAMES, reportDueDate } from "@/features/reports/model/reportStatuses";
import { useSettingsDraft } from "@/shared/ui-kit/lib/settingsDraft";
import { Alert, Button, ConfirmDialog, Input, SegmentedControl, Select, Skeleton, Switch, Textarea } from "@/shared/ui-kit";
import { formatPhilippineDate, type SystemDateFormat, type SystemTimeFormat } from "@/shared/utils/dateTime";
import { ordinalDay, philippineInputToIso } from "@/shared/utils/systemSettings";
import {
  BUSY_ALERT_PERCENT_OPTIONS,
  CAMERA_WAIT_MINUTE_OPTIONS,
  categoriesWithErrors,
  categoryOf,
  changedCategories,
  changesLockout,
  cleanupText,
  dateFormatOptions,
  IDLE_SIGN_OUT_MINUTE_OPTIONS,
  idleSignOutLabel,
  lastChangedText,
  LOGIN_ATTEMPT_OPTIONS,
  LOGIN_LOCK_MINUTE_OPTIONS,
  MAINTENANCE_MESSAGE_MAX_LENGTH,
  REPORT_DUE_DAY_OPTIONS,
  RETENTION_DAY_OPTIONS,
  retentionLabel,
  SETTINGS_CATEGORIES,
  settingsFormErrors,
  timeFormatOptions,
  unsavedChangesText,
  type ActivityCleanup,
  type SettingsCategoryId,
  type SystemSettingsForm,
} from "../model";

const numberOptions = (values: readonly number[]) => values.map((value) => [String(value), String(value)] as const);
const linkButton = "font-semibold text-(--tanaw-accent-ink) underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring)";
const sentence = "flex flex-wrap items-center gap-x-2 gap-y-2.5 text-(length:--tanaw-fs-body,1rem) leading-relaxed text-(--tanaw-text)";

const CATEGORY_ICONS: Record<SettingsCategoryId, LucideIcon> = {
  security: ShieldCheck,
  monitoring: Cctv,
  reports: FileClock,
  data: Database,
  display: CalendarClock,
  maintenance: Wrench,
};

type SettingsTabProps = {
  saved: SystemSettingsForm | null;
  draft: SystemSettingsForm | null;
  onDraftChange: (draft: SystemSettingsForm) => void;
  onDiscard: () => void;
  onSave: () => void;
  isSaving: boolean;
  isLoading: boolean;
  isError: boolean;
  onReload: () => void;
  updatedAt: string | null;
  updatedBy: string | null;
  cleanup: ActivityCleanup | null;
  cleanupLoading: boolean;
  onRemoveOld: () => void;
  isRemoving: boolean;
  now: Date;
  /** The saved display formats, used for the cleanup and last-changed lines. */
  dateFormat: SystemDateFormat;
  timeFormat: SystemTimeFormat;
  /** The section a link names (`?section=`): Settings scrolls to it when it opens. */
  section: SettingsCategoryId | null;
  /** Keeps the section chosen in the list in the address. */
  onSectionChange: (section: SettingsCategoryId) => void;
  /** Whether the Settings tab is on show: the save bar sits at the foot of the window only then. */
  visible: boolean;
};

const sectionId = (id: SettingsCategoryId) => `settings-${id}`;

function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function scrollToSection(id: SettingsCategoryId) {
  document.getElementById(sectionId(id))?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}

/**
 * The rules every account follows, on one page: the sections run top to bottom, a list on the left
 * jumps between them and follows the one in view, and the save bar stays at the foot of the window
 * for every section, saving all changes at once.
 */
export function SettingsTab(props: SettingsTabProps) {
  const { saved, draft, onDraftChange, onDiscard, onSave, isSaving, isLoading, isError, onReload, updatedAt, updatedBy, now, dateFormat, timeFormat, section, onSectionChange, visible } = props;
  const formId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState(0);
  const [confirm, setConfirm] = useState<"lockout" | "remove" | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const changed = saved && draft ? changedCategories(saved, draft) : [];
  const dirty = changed.length > 0;
  const draftMarker = useSettingsDraft(dirty);
  const ready = !isLoading && !isError && Boolean(saved && draft);
  const [active, setActive] = useActiveSection(ready, section ?? "security");

  // A link that names a section opens Settings there.
  const openedAt = useRef<SettingsCategoryId | null>(null);
  useEffect(() => {
    if (!ready || !section || openedAt.current === section) return;
    openedAt.current = section;
    requestAnimationFrame(() => document.getElementById(sectionId(section))?.scrollIntoView({ block: "start" }));
  }, [ready, section]);

  if (isLoading) return <SettingsSkeleton />;
  if (isError || !saved || !draft) {
    return (
      <Alert
        tone="danger"
        title="The settings could not be loaded."
        action={
          <button type="button" onClick={onReload} className={linkButton}>
            Try again
          </button>
        }
      />
    );
  }

  const errors = settingsFormErrors(draft);
  const errorSections = showErrors ? categoriesWithErrors(draft) : [];
  const shownErrors = showErrors ? errors : {};
  const set = <K extends keyof SystemSettingsForm>(key: K, value: SystemSettingsForm[K]) => onDraftChange({ ...draft, [key]: value });

  const jump = (id: SettingsCategoryId) => {
    setActive(id);
    openedAt.current = id;
    onSectionChange(id);
    scrollToSection(id);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dirty || isSaving) return;
    const firstError = Object.keys(errors)[0] as keyof SystemSettingsForm | undefined;
    if (firstError) {
      setShowErrors(true);
      jump(categoryOf(firstError));
      return;
    }
    if (changesLockout(saved, draft)) setConfirm("lockout");
    else onSave();
  };

  const discard = () => {
    setShowErrors(false);
    onDiscard();
  };

  const status = isSaving ? "saving" : dirty ? "dirty" : "saved";

  return (
    <form id={formId} onSubmit={submit} data-settings-draft={draftMarker} className="it-settings" aria-label="System settings" noValidate>
      <div className="it-settings__layout">
        <aside className="it-settings__aside">
          <nav className="it-settings__rail" aria-label="Settings sections">
            {SETTINGS_CATEGORIES.map((item) => {
              const Icon = CATEGORY_ICONS[item.id];
              const current = item.id === active;
              const mark = errorSections.includes(item.id) ? "error" : changed.includes(item.id) ? "changed" : null;
              return (
                <a
                  key={item.id}
                  href={`#${sectionId(item.id)}`}
                  aria-current={current ? "location" : undefined}
                  data-active={current || undefined}
                  className="it-settings__rail-item"
                  onClick={(event) => {
                    event.preventDefault();
                    jump(item.id);
                  }}
                >
                  <Icon size={17} strokeWidth={2} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {mark && (
                    <span className="it-settings__rail-mark" data-tone={mark}>
                      <span className="sr-only">{mark === "error" ? ", needs a fix" : ", unsaved changes"}</span>
                    </span>
                  )}
                </a>
              );
            })}
          </nav>
          <p className="it-settings__personal">
            These rules apply to every account. Appearance and text size are personal: each person sets them in their own{" "}
            <Link to={getRoleSettingsPath("it")} className={linkButton}>
              Settings
            </Link>
            .
          </p>
        </aside>

        <div ref={contentRef} className="it-settings__content">
          <SettingGroup id="security">
            <SettingRow title="Sign-in lockout" description="Stops password guessing." appliesTo="Every account, including enterprises">
              <div className={sentence}>
                <span aria-hidden="true">Lock after</span>
                <Select
                  ariaLabel="Wrong passwords before an account locks"
                  value={String(draft.loginAttemptLimit)}
                  options={numberOptions(LOGIN_ATTEMPT_OPTIONS)}
                  onChange={(value) => set("loginAttemptLimit", Number(value))}
                  className="it-system__inline-select"
                />
                <span aria-hidden="true">wrong passwords, for</span>
                <Select
                  ariaLabel="Minutes an account stays locked"
                  value={String(draft.loginLockMinutes)}
                  options={numberOptions(LOGIN_LOCK_MINUTE_OPTIONS)}
                  onChange={(value) => set("loginLockMinutes", Number(value))}
                  className="it-system__inline-select"
                />
                <span aria-hidden="true">minutes</span>
              </div>
            </SettingRow>
            <SettingRow
              title="Automatic sign-out"
              description="Signs people out of the portal after a while without activity. A minute before, they are asked whether they are still there."
              appliesTo="Admin, IT and Staff on the web portal. The desktop app stays signed in so cameras keep counting."
            >
              <SegmentedControl
                className="it-system__pills"
                ariaLabel="Sign out after this long without activity"
                options={IDLE_SIGN_OUT_MINUTE_OPTIONS.map((minutes) => ({ value: String(minutes), label: idleSignOutLabel(minutes) }))}
                value={String(draft.idleSignOutMinutes)}
                onChange={(value) => set("idleSignOutMinutes", Number(value))}
              />
              <p className="it-settings__hint">
                {draft.idleSignOutMinutes === 0 ? "No one is signed out for being idle." : `People are signed out after ${idleSignOutLabel(draft.idleSignOutMinutes)} without activity.`}
              </p>
            </SettingRow>
          </SettingGroup>

          <SettingGroup id="monitoring">
            <SettingRow
              title="Camera not counting"
              description="When a camera that sends no data is flagged. Only during opening hours."
              appliesTo="Admin dashboard, IT Enterprises and camera alert pop-ups"
            >
              <div className={sentence}>
                <span aria-hidden="true">Flag a camera after</span>
                <Select
                  ariaLabel="Minutes without data before a camera is flagged"
                  value={String(draft.cameraWaitMinutes)}
                  options={numberOptions(CAMERA_WAIT_MINUTE_OPTIONS)}
                  onChange={(value) => set("cameraWaitMinutes", Number(value))}
                  className="it-system__inline-select"
                />
                <span aria-hidden="true">minutes without data</span>
              </div>
            </SettingRow>
            <SettingRow
              title="Busier than usual"
              description="When a place is marked busier than usual, against the same weekday and hour over the last five weeks."
              appliesTo="Admin dashboard map and Recent Activity"
            >
              <SegmentedControl
                className="it-system__pills"
                ariaLabel="Mark a place busier than usual at"
                options={BUSY_ALERT_PERCENT_OPTIONS.map((percent) => ({ value: String(percent), label: `${percent}% above usual` }))}
                value={String(draft.busyAlertPercent)}
                onChange={(value) => set("busyAlertPercent", Number(value))}
              />
            </SettingRow>
            <SettingRow title="Camera alert pop-ups" description="Who gets a pop-up when a camera stops counting while they are signed in." appliesTo="Admin and IT on the web portal">
              <SegmentedControl
                className="it-system__pills"
                ariaLabel="Who gets camera alert pop-ups"
                options={[
                  { value: "admin", label: "Admin only" },
                  { value: "admin-it", label: "Admin and IT" },
                ]}
                value={draft.cameraAlertRecipients}
                onChange={(value) => set("cameraAlertRecipients", value === "admin-it" ? "admin-it" : "admin")}
              />
            </SettingRow>
          </SettingGroup>

          <SettingGroup id="reports">
            <ReportDueDayRow draft={draft} now={now} dateFormat={dateFormat} onChange={(day) => set("reportDueDay", day)} />
          </SettingGroup>

          <SettingGroup id="data">
            <SettingRow
              title="Keep activity for"
              description="TANAW removes older activity automatically. Reports and visitor counts are never removed."
              appliesTo="Activity in IT System and Admin Recent Activity"
            >
              <SegmentedControl
                className="it-system__pills"
                ariaLabel="Keep activity for"
                options={RETENTION_DAY_OPTIONS.map((days) => ({ value: String(days), label: retentionLabel(days) }))}
                value={String(draft.retentionDays)}
                onChange={(value) => set("retentionDays", Number(value))}
              />
              <div className="it-settings__inline-action">
                <p className="it-settings__hint" role="status">
                  {props.cleanupLoading ? "Checking the last cleanup." : cleanupText(props.cleanup, dateFormat, timeFormat)}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="pointer-coarse:min-h-11"
                  leadingIcon={<Trash2 size={15} aria-hidden="true" />}
                  loading={props.isRemoving}
                  onClick={() => setConfirm("remove")}
                >
                  Remove older activity now
                </Button>
              </div>
            </SettingRow>
          </SettingGroup>

          <SettingGroup id="display">
            <SettingRow
              title="Date and time formats"
              description="How dates and times read across the portal and on exported reports."
              appliesTo="Every account on the web portal; the desktop app follows the time format"
            >
              <div className="it-settings__pair">
                <Select
                  label="Date"
                  value={draft.dateFormat}
                  options={dateFormatOptions(now).map((option) => [option.value, option.label] as const)}
                  onChange={(value) => set("dateFormat", value as SystemDateFormat)}
                />
                <Select
                  label="Time"
                  value={draft.timeFormat}
                  options={timeFormatOptions(now).map((option) => [option.value, option.label] as const)}
                  onChange={(value) => set("timeFormat", value as SystemTimeFormat)}
                />
              </div>
            </SettingRow>
            <SettingRow
              title="Time zone"
              description="Every time in TANAW, from sign-ins to report due dates, is Philippine time, so the City and every enterprise read the same clock."
              appliesTo="Every account and the desktop app"
            >
              <p className="it-settings__fixed">
                <Globe2 size={17} aria-hidden="true" />
                <span>
                  <strong>Philippine Standard Time</strong> (UTC+08:00, Asia/Manila)
                </span>
              </p>
              <p className="it-settings__hint">Fixed for the City of San Pedro. It cannot be changed.</p>
            </SettingRow>
          </SettingGroup>

          <SettingGroup id="maintenance">
            <MaintenanceRow draft={draft} now={now} errors={shownErrors} onChange={(patch) => onDraftChange({ ...draft, ...patch })} />
          </SettingGroup>

          {/* Room under the last setting for the save bar, so it never covers a setting. */}
          <div aria-hidden="true" style={{ height: barHeight }} />
        </div>
      </div>

      {visible &&
        createPortal(
          <SaveBar anchor={contentRef} onHeight={setBarHeight}>
            <footer className="it-settings__footer" data-status={status}>
              <p className="it-settings__footer-status" role="status">
                {status === "saving" ? (
                  <>
                    <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    Saving settings...
                  </>
                ) : status === "dirty" ? (
                  <>
                    <span className="it-settings__footer-dot" aria-hidden="true" />
                    {unsavedChangesText(changed)}
                  </>
                ) : (
                  <>
                    <Check size={16} className="shrink-0 text-(--tanaw-accent-ink)" aria-hidden="true" />
                    {lastChangedText(updatedAt, updatedBy, dateFormat)}
                  </>
                )}
              </p>
              <div className="it-settings__footer-actions">
                {dirty && (
                  <Button type="button" variant="ghost" onClick={discard} disabled={isSaving}>
                    Discard
                  </Button>
                )}
                <Button type="submit" form={formId} variant="primary" disabled={!dirty} loading={isSaving}>
                  Save settings
                </Button>
              </div>
            </footer>
          </SaveBar>,
          document.body,
        )}

      {confirm === "lockout" && (
        <ConfirmDialog
          title="Change the sign-in lockout?"
          icon={<ShieldCheck size={20} />}
          confirmLabel="Save settings"
          busy={isSaving}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            onSave();
          }}
        >
          This applies to every account, including enterprises: an account will lock after {draft.loginAttemptLimit} wrong passwords, for {draft.loginLockMinutes} minutes.
        </ConfirmDialog>
      )}
      {confirm === "remove" && (
        <ConfirmDialog
          title="Remove older activity now?"
          tone="danger"
          confirmLabel="Remove older activity"
          busy={props.isRemoving}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            props.onRemoveOld();
          }}
        >
          Activity older than {retentionLabel(saved.retentionDays)} is removed for good. This cannot be undone. The removal is recorded in Activity.
          {saved.retentionDays !== draft.retentionDays && <> Save settings first to use {retentionLabel(draft.retentionDays)} instead.</>}
        </ConfirmDialog>
      )}
    </form>
  );
}

/**
 * The save bar, fixed to the foot of the window whatever the scroll. Its band spans the page area
 * (not the sidebar or a scrollbar) and its contents line up with the settings column; it reports
 * its height so the page keeps that much room under the last setting.
 */
function SaveBar({ anchor, onHeight, children }: { anchor: RefObject<HTMLElement | null>; onHeight: (height: number) => void; children: ReactNode }) {
  const barRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<{ left: number; width: number; padLeft: number; padRight: number } | null>(null);

  useLayoutEffect(() => {
    const content = anchor.current;
    const bar = barRef.current;
    if (!content || !bar) return undefined;
    const page = content.closest<HTMLElement>("[data-page-scroller]");
    const measure = () => {
      const box = content.getBoundingClientRect();
      // The page area's own width leaves out its scrollbar, so the bar never covers it.
      const left = Math.max(0, page?.getBoundingClientRect().left ?? 0);
      const width = page?.clientWidth ?? document.documentElement.clientWidth;
      setFrame({ left, width, padLeft: Math.max(0, box.left - left), padRight: Math.max(0, left + width - box.right) });
    };
    measure();
    const observer = new ResizeObserver(() => {
      measure();
      onHeight(bar.getBoundingClientRect().height);
    });
    observer.observe(content);
    observer.observe(bar);
    if (page) observer.observe(page);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      onHeight(0);
    };
  }, [anchor, onHeight]);

  return (
    <div ref={barRef} className="it-settings__bar" style={frame ? { left: frame.left, width: frame.width, paddingLeft: frame.padLeft, paddingRight: frame.padRight } : { visibility: "hidden" }}>
      {children}
    </div>
  );
}

/** The section nearest the top of the window, for the list; it follows the page as it scrolls. */
function useActiveSection(ready: boolean, initial: SettingsCategoryId) {
  const [active, setActive] = useState<SettingsCategoryId>(initial);
  useEffect(() => {
    if (!ready || typeof IntersectionObserver === "undefined") return undefined;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = SETTINGS_CATEGORIES.find((item) => visible.has(sectionId(item.id)));
        if (first) setActive(first.id);
      },
      { rootMargin: "-12% 0px -62% 0px" },
    );
    for (const item of SETTINGS_CATEGORIES) {
      const element = document.getElementById(sectionId(item.id));
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [ready]);
  return [active, setActive] as const;
}

/** A section of the page: its name and what it covers on one line, then its settings. */
function SettingGroup({ id, children }: { id: SettingsCategoryId; children: ReactNode }) {
  const category = SETTINGS_CATEGORIES.find((item) => item.id === id) ?? SETTINGS_CATEGORIES[0];
  const Icon = CATEGORY_ICONS[id];
  const titleId = `${sectionId(id)}-title`;
  return (
    <section id={sectionId(id)} aria-labelledby={titleId} className="it-settings__group">
      <header className="it-settings__group-head">
        <span className="it-settings__group-icon" aria-hidden="true">
          <Icon size={17} strokeWidth={2} />
        </span>
        <h2 id={titleId} className="it-settings__group-title">
          {category.label}
        </h2>
        <p className="it-settings__group-description">{category.description}</p>
      </header>
      {children}
    </section>
  );
}

function ReportDueDayRow({ draft, now, dateFormat, onChange }: { draft: SystemSettingsForm; now: Date; dateFormat: SystemDateFormat; onChange: (day: number) => void }) {
  // Last month's reports with the chosen due day, as an example under the setting.
  const exampleMonth = MONTH_NAMES[(now.getMonth() + 11) % 12];
  const exampleYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const exampleDue = formatPhilippineDate(reportDueDate(exampleMonth, exampleYear, draft.reportDueDay), dateFormat);
  return (
    <SettingRow
      title="Report due day"
      description="Each month's report is due on this day of the following month, in Philippine time. After it, a report not yet sent shows as Missing."
      appliesTo="Enterprises in the desktop app, Staff report review and Admin Enterprise Reports"
    >
      <div className={sentence}>
        <span aria-hidden="true">Due on the</span>
        <Select
          ariaLabel="Day of the following month reports are due"
          value={String(draft.reportDueDay)}
          options={REPORT_DUE_DAY_OPTIONS.map((day) => [String(day), ordinalDay(day)] as const)}
          onChange={(value) => onChange(Number(value))}
          className="it-system__inline-select"
        />
        <span aria-hidden="true">of the following month</span>
      </div>
      <p className="it-settings__hint">
        {exampleMonth} {exampleYear} reports are due {exampleDue}.
      </p>
    </SettingRow>
  );
}

type MaintenancePatch = Partial<Pick<SystemSettingsForm, "maintenanceEnabled" | "maintenanceMessage" | "maintenanceStartsAt" | "maintenanceEndsAt">>;

function MaintenanceRow({ draft, now, errors, onChange }: { draft: SystemSettingsForm; now: Date; errors: ReturnType<typeof settingsFormErrors>; onChange: (patch: MaintenancePatch) => void }) {
  const preview = draft.maintenanceMessage.trim()
    ? {
        message: draft.maintenanceMessage.trim(),
        startsAt: draft.maintenanceStartsAt ? new Date(philippineInputToIso(draft.maintenanceStartsAt)) : null,
        endsAt: draft.maintenanceEndsAt ? new Date(philippineInputToIso(draft.maintenanceEndsAt)) : null,
      }
    : null;
  return (
    <SettingRow
      title="Maintenance notice"
      description="Tells everyone ahead of planned work. It shows under the top bar, on the sign-in pages and in the desktop app, and hides itself when the end time passes."
      appliesTo="Every account, the sign-in pages and the desktop app"
    >
      <div className="it-settings__maintenance">
        <Switch
          checked={draft.maintenanceEnabled}
          onChange={(checked) => onChange({ maintenanceEnabled: checked })}
          label="Show the maintenance notice"
          description={draft.maintenanceEnabled ? "On after you save." : "Off. Write it now and turn it on when ready."}
        />
        {/* The message beside its start and end, so the notice reads as one compact block. */}
        <div className="it-settings__pair it-settings__pair--notice">
          <Field label="Message" htmlFor="maintenance-message" error={errors.maintenanceMessage} hint={`${draft.maintenanceMessage.trim().length} of ${MAINTENANCE_MESSAGE_MAX_LENGTH} characters`}>
            <Textarea
              id="maintenance-message"
              rows={5}
              maxLength={MAINTENANCE_MESSAGE_MAX_LENGTH + 20}
              value={draft.maintenanceMessage}
              invalid={Boolean(errors.maintenanceMessage)}
              placeholder="TANAW will be unavailable while it is updated. Save your work before it starts."
              onChange={(event) => onChange({ maintenanceMessage: event.target.value })}
            />
          </Field>
          <div className="grid content-start gap-4">
            <Field label="Starts (optional)" htmlFor="maintenance-starts" error={errors.maintenanceStartsAt} hint="Philippine time. Leave empty for now.">
              <Input
                id="maintenance-starts"
                type="datetime-local"
                value={draft.maintenanceStartsAt}
                invalid={Boolean(errors.maintenanceStartsAt)}
                onChange={(event) => onChange({ maintenanceStartsAt: event.target.value })}
              />
            </Field>
            <Field label="Ends (optional)" htmlFor="maintenance-ends" error={errors.maintenanceEndsAt} hint="The notice hides itself after this.">
              <Input
                id="maintenance-ends"
                type="datetime-local"
                value={draft.maintenanceEndsAt}
                invalid={Boolean(errors.maintenanceEndsAt)}
                onChange={(event) => onChange({ maintenanceEndsAt: event.target.value })}
              />
            </Field>
          </div>
        </div>
        {preview && (
          <div className="it-settings__preview">
            <p className="it-settings__preview-label">Preview</p>
            <MaintenanceBanner notice={preview} now={now} dateFormat={draft.dateFormat} timeFormat={draft.timeFormat} variant="inline" />
          </div>
        )}
      </div>
    </SettingRow>
  );
}

function SettingRow({ title, description, appliesTo, children }: { title: string; description: string; appliesTo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="it-settings__row">
      <div className="it-settings__row-text">
        <h3 id={id} className="it-settings__title">
          {title}
        </h3>
        <p className="it-settings__description">{description}</p>
        <p className="it-settings__applies">
          <span>Applies to</span> {appliesTo}
        </p>
      </div>
      <div className="it-settings__row-control">{children}</div>
    </section>
  );
}

function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1.5 block text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text)">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-(length:--tanaw-fs-caption,0.8125rem) font-medium text-(--tanaw-error)" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-(length:--tanaw-fs-caption,0.8125rem) text-(--tanaw-text-muted)">{hint}</p>
      )}
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div role="status" aria-label="Loading the settings" aria-busy="true" className="it-settings">
      <div className="it-settings__layout">
        <div className="it-settings__aside">
          <div className="it-settings__rail">
            {SETTINGS_CATEGORIES.map((item) => (
              <span key={item.id} className="it-settings__rail-item">
                <Skeleton className="size-4.5 shrink-0" />
                <Skeleton className="h-3.5 w-32" />
              </span>
            ))}
          </div>
        </div>
        <div className="it-settings__content">
          {[0, 1].map((group) => (
            <div key={group} className="it-settings__group">
              <div className="it-settings__group-head">
                <Skeleton className="h-5 w-40" />
              </div>
              {[0, 1].map((row) => (
                <div key={row} className="it-settings__row">
                  <div className="grid gap-2.5">
                    <Skeleton className="h-4.5 w-40" />
                    <Skeleton className="h-3.5 w-4/5" />
                  </div>
                  <Skeleton className="rounded-tanaw-md h-10 w-full max-w-sm" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

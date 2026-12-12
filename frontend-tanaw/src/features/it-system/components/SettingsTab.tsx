import { CalendarClock, Cctv, Database, FileClock, Globe2, ShieldCheck, Trash2, Wrench, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { getRoleSettingsPath } from "@/app/routers/roleRoutes";
import { MaintenanceBanner } from "@/features/system-notice";
import { useSettingsDraft } from "@/shared/ui-kit/lib/settingsDraft";
import { useSkeletonReveal } from "@/shared/ui-kit/lib/skeleton";
import { Alert, Button, ConfirmDialog, DatePicker, SegmentedControl, Select, Skeleton, Switch, Textarea, UnsavedChangesBar, splitDateTime } from "@/shared/ui-kit";
import type { SystemDateFormat, SystemTimeFormat } from "@/shared/utils/dateTime";
import { ordinalDay, philippineInputToIso } from "@/shared/utils/systemSettings";
import {
  activeSection,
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
  reportDueDayExample,
  RETENTION_DAY_OPTIONS,
  retentionLabel,
  SETTINGS_CATEGORIES,
  settingsFormErrors,
  timeFormatOptions,
  unsavedChangesText,
  type ActivityCleanup,
  type ScrollspyView,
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
  /** Whether the Settings tab is on show: Save settings sits in the tabs row only then. */
  visible: boolean;
  /** The right end of the System tabs row, where Save settings appears while there are changes. */
  actionsSlot: HTMLElement | null;
};

const sectionId = (id: SettingsCategoryId) => `settings-${id}`;

/** The settings column: the content Save settings floats over, which Firefox's glass mirrors. */
const SETTINGS_CONTENT_ID = "it-settings-content";

function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function scrollToSection(id: SettingsCategoryId) {
  document.getElementById(sectionId(id))?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}

/**
 * The rules every account follows, on one page: the sections run top to bottom, a list on the left
 * jumps between them and follows the one in view. While anything is unsaved, Save settings waits at
 * the right end of the tabs row and saves every change at once.
 */
export function SettingsTab(props: SettingsTabProps) {
  const { saved, draft, onDraftChange, onDiscard, onSave, isSaving, isLoading, isError, onReload, updatedAt, updatedBy, now, dateFormat, timeFormat, section, onSectionChange, visible, actionsSlot } = props;
  const formId = useId();
  const [confirm, setConfirm] = useState<"lockout" | "remove" | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const changed = saved && draft ? changedCategories(saved, draft) : [];
  const dirty = changed.length > 0;
  const draftMarker = useSettingsDraft(dirty);
  const ready = !isLoading && !isError && Boolean(saved && draft);
  const [active, followSection] = useActiveSection(ready && visible, section ?? "security");
  const railRef = useRef<HTMLElement>(null);
  useChipInView(railRef, active);
  // The settings fade up in place of the skeleton when it was on screen long enough to be seen.
  const formRef = useRef<HTMLFormElement>(null);
  useSkeletonReveal(formRef, isLoading);

  // A link that names a section opens Settings there.
  const openedAt = useRef<SettingsCategoryId | null>(null);
  useEffect(() => {
    if (!ready || !section || openedAt.current === section) return;
    openedAt.current = section;
    followSection(section);
    requestAnimationFrame(() => document.getElementById(sectionId(section))?.scrollIntoView({ block: "start" }));
  }, [ready, section, followSection]);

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
    followSection(id);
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
    <form ref={formRef} id={formId} onSubmit={submit} data-settings-draft={draftMarker} className="it-settings" aria-label="System settings" noValidate>
      <div className="it-settings__layout">
        <aside className="it-settings__aside">
          {/* Phones: the chips stay under the topbar while the sections scroll (itSystem.css). */}
          <div className="it-settings__rail-bar">
            <nav ref={railRef} className="it-settings__rail" aria-label="Settings sections">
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
          </div>
          <p className="it-settings__last-changed">{lastChangedText(updatedAt, updatedBy, dateFormat)}</p>
          <p className="it-settings__personal">
            These rules apply to every account. Appearance and text size are personal: each person sets them in their own{" "}
            <Link to={getRoleSettingsPath("it")} className={linkButton}>
              Settings
            </Link>
            .
          </p>
        </aside>

        <div id={SETTINGS_CONTENT_ID} className="it-settings__content">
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

        </div>
      </div>

      {visible &&
        actionsSlot &&
        createPortal(
          <UnsavedChangesBar
            status={status}
            message={unsavedChangesText(changed) ?? ""}
            savingMessage="Saving settings..."
            savedMessage="Settings saved."
            saveLabel="Save settings"
            formId={formId}
            onDiscard={discard}
            mirrorSourceId={SETTINGS_CONTENT_ID}
          />,
          actionsSlot,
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

/** How long the page must rest after a jump before the next scroll counts as the person's own. */
const JUMP_SETTLE_MS = 160;

/** A section chosen in the list: it stays current until the page has settled and is scrolled again. */
type JumpHold = { settled: boolean; timer: number };

function armJumpHold(hold: JumpHold) {
  window.clearTimeout(hold.timer);
  hold.timer = window.setTimeout(() => {
    hold.settled = true;
  }, JUMP_SETTLE_MS);
}

const pixels = (value: string) => {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : 0;
};

/** The area the settings are read in: the page area on wide windows, the window at 920px and below. */
function settingsScrollView(pageScroller: HTMLElement | null): ScrollspyView {
  if (pageScroller) {
    const style = getComputedStyle(pageScroller);
    if ((style.overflowY === "auto" || style.overflowY === "scroll") && pageScroller.scrollHeight > pageScroller.clientHeight + 1) {
      const top = pageScroller.getBoundingClientRect().top;
      return {
        // Below Save settings too while it floats (its scroll padding, UnsavedChangesBar.css).
        top: top + pixels(style.scrollPaddingTop),
        bottom: top + pageScroller.clientHeight,
        scrolled: pageScroller.scrollTop,
        remaining: pageScroller.scrollHeight - pageScroller.clientHeight - pageScroller.scrollTop,
      };
    }
  }
  const root = document.documentElement;
  const rootStyle = getComputedStyle(root);
  const topbar = (Number.parseFloat(rootStyle.getPropertyValue("--tanaw-topbar-height")) || 4.25) * (Number.parseFloat(rootStyle.fontSize) || 16);
  return {
    top: Math.max(topbar, pixels(rootStyle.scrollPaddingTop)),
    bottom: window.innerHeight,
    scrolled: window.scrollY,
    remaining: root.scrollHeight - window.innerHeight - window.scrollY,
  };
}

/** A section's top and height in viewport pixels; no top while it has no layout. */
function sectionBox(id: SettingsCategoryId) {
  const element = document.getElementById(sectionId(id));
  if (!element || element.getClientRects().length === 0) return { id, top: null, height: 0 };
  const rect = element.getBoundingClientRect();
  return { id, top: rect.top, height: rect.height };
}

/**
 * Where the section list is a row of chips that scrolls sideways (phones and narrow windows), the
 * current section's chip is brought into the row's view as the page scrolls, so the highlight is
 * never off to one side. Only the row moves; the page is left where it is.
 */
function useChipInView(railRef: { current: HTMLElement | null }, active: SettingsCategoryId) {
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || rail.scrollWidth <= rail.clientWidth + 1) return;
    const chip = rail.querySelector<HTMLElement>("[data-active]");
    if (!chip) return;
    const inset = Number.parseFloat(getComputedStyle(rail).scrollPaddingInlineStart) || 0;
    const start = chip.getBoundingClientRect().left - rail.getBoundingClientRect().left + rail.scrollLeft;
    const end = start + chip.offsetWidth;
    if (start - inset >= rail.scrollLeft && end + inset <= rail.scrollLeft + rail.clientWidth) return;
    const left = Math.max(0, start - inset);
    if (typeof rail.scrollTo === "function") rail.scrollTo({ left, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    else rail.scrollLeft = left;
  }, [railRef, active]);
}

/**
 * The section in view, for the list: it follows the page as it scrolls (settingsScrollspy.ts).
 * A section chosen in the list, or named by a link, is current at once and stays current while the
 * page glides to it and until the person scrolls again, so the sections passed on the way never
 * flash in the list and a short last section is not overruled at the bottom of the page.
 */
function useActiveSection(enabled: boolean, initial: SettingsCategoryId) {
  const [active, setActive] = useState<SettingsCategoryId>(initial);
  const hold = useRef<JumpHold | null>(null);

  const follow = useCallback((id: SettingsCategoryId) => {
    setActive(id);
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = { settled: false, timer: 0 };
    armJumpHold(hold.current);
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const pageScroller = document.querySelector<HTMLElement>("[data-page-scroller]");
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (hold.current) return;
      const next = activeSection(
        SETTINGS_CATEGORIES.map((item) => sectionBox(item.id)),
        settingsScrollView(pageScroller),
      );
      if (next) setActive(next);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const release = () => {
      if (hold.current) window.clearTimeout(hold.current.timer);
      hold.current = null;
      schedule();
    };
    const onScroll = () => {
      // The glide to a chosen section: wait for it to come to rest.
      if (hold.current && !hold.current.settled) armJumpHold(hold.current);
      else release();
    };
    // A wheel turn or a swipe takes over from a glide at once.
    const onUserScroll = () => {
      if (hold.current) release();
    };
    const targets: (Window | HTMLElement)[] = pageScroller ? [window, pageScroller] : [window];
    for (const target of targets) target.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onUserScroll, { passive: true });
    window.addEventListener("touchmove", onUserScroll, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      for (const target of targets) target.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onUserScroll);
      window.removeEventListener("touchmove", onUserScroll);
      window.removeEventListener("resize", schedule);
    };
  }, [enabled]);

  return [active, follow] as const;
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
      <p className="it-settings__hint">{reportDueDayExample(now, draft.reportDueDay, dateFormat)}</p>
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
              rows={3}
              maxLength={MAINTENANCE_MESSAGE_MAX_LENGTH + 20}
              value={draft.maintenanceMessage}
              invalid={Boolean(errors.maintenanceMessage)}
              placeholder="TANAW will be unavailable while it is updated. Save your work before it starts."
              onChange={(event) => onChange({ maintenanceMessage: event.target.value })}
            />
          </Field>
          <div className="grid content-start gap-4">
            <Field label="Starts (optional)" htmlFor="maintenance-starts" error={errors.maintenanceStartsAt} hint="Philippine time. Leave empty for now.">
              <DatePicker
                id="maintenance-starts"
                withTime
                clearable
                ariaLabel="Choose when the maintenance notice starts"
                placeholder="Now"
                value={draft.maintenanceStartsAt}
                dateFormat={draft.dateFormat}
                timeFormat={draft.timeFormat}
                invalid={Boolean(errors.maintenanceStartsAt)}
                onChange={(value) => onChange({ maintenanceStartsAt: value })}
              />
            </Field>
            <Field label="Ends (optional)" htmlFor="maintenance-ends" error={errors.maintenanceEndsAt} hint="The notice hides itself after this.">
              <DatePicker
                id="maintenance-ends"
                withTime
                clearable
                align="right"
                ariaLabel="Choose when the maintenance notice ends"
                placeholder="No end time"
                value={draft.maintenanceEndsAt}
                min={splitDateTime(draft.maintenanceStartsAt).day || undefined}
                dateFormat={draft.dateFormat}
                timeFormat={draft.timeFormat}
                invalid={Boolean(errors.maintenanceEndsAt)}
                onChange={(value) => onChange({ maintenanceEndsAt: value })}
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

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast/headless";
import { useSearchParams } from "react-router-dom";
import { retryEmailDelivery } from "@/features/email-deliveries/services/emailDeliveryService";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { getSystemSettings, systemSettingsQueryKey, updateSystemSettings } from "@/shared/services/systemSettingsService";
import { PortalPageHeader, Tabs } from "@/shared/ui-kit";
import { getApiErrorMessage } from "@/shared/utils/apiErrors";
import { ActivityTab } from "../components/ActivityTab";
import { EmailLogTab } from "../components/EmailLogTab";
import { LiquidGlassFilter } from "../components/LiquidGlass";
import { GLASS_MIRROR_SOURCE_ID, useGlassMirror, useLiquidGlass } from "../components/liquidGlassMap";
import { SettingsTab } from "../components/SettingsTab";
import {
  changedCategories,
  changedSettingsPayload,
  emailKindLabel,
  failedEmailCount,
  parseSettingsSection,
  parseSystemTab,
  SETTINGS_SECTION_PARAM,
  settingsFormFromValues,
  SYSTEM_ACTIVITY_PARAM,
  SYSTEM_TAB_PARAM,
  SYSTEM_TABS,
  systemTabQueries,
  type EmailLogEntry,
  type SettingsCategoryId,
  type SystemSettingsForm,
  type SystemTab,
} from "../model";
import { activityCleanupQueryKey, emailLogQueryKey, getActivityCleanup, listEmailLog, listSystemActivity, removeExpiredActivity, systemActivityQueryKey } from "../services";
import "../itSystem.css";

const TAB_PREFIX = "it-system";

const EMPTY: never[] = [];

/**
 * IT's System page: Activity (every record with its technical detail), the Email log (the last
 * seven days of email) and Settings (the rules every account follows). The tab is kept in
 * `?tab=`, and the open Activity row in `?activity=`.
 */
export function ITSystemPage() {
  const queryClient = useQueryClient();
  const { dateFormat, timeFormat } = useSystemDisplayPreferences();
  const [now] = useState(() => new Date());
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseSystemTab(searchParams.get(SYSTEM_TAB_PARAM));
  const expandedId = searchParams.get(SYSTEM_ACTIVITY_PARAM);
  // The settings section a link names (`?section=`), which Settings scrolls to when it opens.
  const sectionParam = searchParams.get(SETTINGS_SECTION_PARAM);
  const section = sectionParam ? parseSettingsSection(sectionParam) : null;

  // Each tab loads its own list when it opens; the Email log also feeds the tab bar's count of emails
  // not delivered, and Settings are the app-wide settings every page shares.
  const load = systemTabQueries(tab);
  const activityQuery = useQuery({ queryKey: systemActivityQueryKey, queryFn: listSystemActivity, enabled: load.activity });
  const emailQuery = useQuery({ queryKey: emailLogQueryKey, queryFn: listEmailLog, enabled: load.emailLog });
  const settingsQuery = useQuery({ queryKey: systemSettingsQueryKey, queryFn: getSystemSettings });
  const cleanupQuery = useQuery({ queryKey: activityCleanupQueryKey, queryFn: getActivityCleanup, enabled: load.cleanup });

  const deliveries = emailQuery.data ?? EMPTY;
  const failedCount = failedEmailCount(deliveries);

  // Settings: the saved values, and the edits on top of them (null while nothing is edited).
  const settingsValues = settingsQuery.data?.values;
  const saved = useMemo(() => (settingsValues ? settingsFormFromValues(settingsValues) : null), [settingsValues]);
  const [edits, setEdits] = useState<SystemSettingsForm | null>(null);
  const draft = edits ?? saved;
  const settingsDirty = Boolean(saved && draft && changedCategories(saved, draft).length > 0);
  // The right end of the tabs row, where Settings puts Save settings while there are changes.
  // Save settings and Discard: one element at the right end of the tabs row that stays in reach
  // under the topbar as the page scrolls (it is "stuck" once the row passes under it).
  const [settingsActions, setSettingsActions] = useState<HTMLDivElement | null>(null);
  const [tabsRow, setTabsRow] = useState<HTMLDivElement | null>(null);
  const actionsStuck = useStuckPast(tabsRow);
  // The floating strip's glass bends what is behind it (liquidGlassMap.ts): through its backdrop in
  // Chromium-based browsers, through a live mirror of the settings in Firefox.
  const glass = useLiquidGlass(settingsActions);
  const glassMirror = useRef<HTMLSpanElement>(null);
  useGlassMirror(glassMirror, glass?.mode === "mirror" && actionsStuck);

  const changeTab = (value: string) =>
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set(SYSTEM_TAB_PARAM, parseSystemTab(value));
      if (value !== "activity") next.delete(SYSTEM_ACTIVITY_PARAM);
      if (value !== "settings") next.delete(SETTINGS_SECTION_PARAM);
      return next;
    });

  const changeSection = (value: SettingsCategoryId) =>
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set(SETTINGS_SECTION_PARAM, value);
        return next;
      },
      { replace: true },
    );

  const expandActivity = (id: string | null) =>
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (id) next.set(SYSTEM_ACTIVITY_PARAM, id);
        else next.delete(SYSTEM_ACTIVITY_PARAM);
        return next;
      },
      { replace: true },
    );

  const retryMutation = useMutation({
    mutationFn: (delivery: EmailLogEntry) => retryEmailDelivery(delivery.id),
    onSuccess: async (_, delivery) => {
      toast.success(`Trying again. TANAW is sending the ${emailKindLabel(delivery.purpose).toLowerCase()} to ${delivery.recipient} again.`);
      await queryClient.invalidateQueries({ queryKey: ["email-deliveries"] });
    },
    onError: (error) => toast.error(getApiErrorMessage(error, "The email could not be sent again.")),
  });

  const saveMutation = useMutation({
    mutationFn: (values: ReturnType<typeof changedSettingsPayload>) => updateSystemSettings(values),
    onSuccess: async (updated) => {
      queryClient.setQueryData(systemSettingsQueryKey, updated);
      setEdits(null);
      toast.success("Settings saved. Every account uses the new settings now.");
      // The change is recorded in Activity, and the retention period feeds the cleanup line.
      await queryClient.invalidateQueries({ queryKey: systemActivityQueryKey });
    },
    onError: (error) => toast.error(getApiErrorMessage(error, "The settings could not be saved.")),
  });

  const removeMutation = useMutation({
    mutationFn: removeExpiredActivity,
    onSuccess: async ({ deletedCount }) => {
      toast.success(
        deletedCount
          ? `Removed ${deletedCount.toLocaleString("en-US")} older ${deletedCount === 1 ? "entry" : "entries"}. The cleanup is recorded in Activity.`
          : "Nothing to remove. The cleanup is recorded in Activity.",
      );
      // Refreshes Activity and, under the same key, the last cleanup line.
      await queryClient.invalidateQueries({ queryKey: systemActivityQueryKey });
    },
    onError: (error) => toast.error(getApiErrorMessage(error, "Older activity could not be removed.")),
  });

  const saveSettings = () => {
    if (!saved || !draft) return;
    const values = changedSettingsPayload(saved, draft);
    if (Object.keys(values).length) saveMutation.mutate(values);
  };

  const tabs = SYSTEM_TABS.map((item) => ({
    value: item.value,
    label:
      item.value === "email" && failedCount > 0 ? (
        <>
          {item.label}
          <span
            aria-hidden="true"
            className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--tanaw-danger) px-1.5 text-(length:--tanaw-fs-caption,0.8125rem) font-bold text-(--tanaw-on-action) tabular-nums"
          >
            {failedCount}
          </span>
          <span className="sr-only">, {failedCount} not delivered</span>
        </>
      ) : item.value === "settings" && settingsDirty ? (
        // A quiet gold dot keeps unsaved settings in mind from the other tabs too.
        <>
          {item.label}
          <span aria-hidden="true" className="it-system__tab-dot" />
          <span className="sr-only">, unsaved changes</span>
        </>
      ) : (
        item.label
      ),
  }));

  const panel = (value: SystemTab) => ({
    id: `${TAB_PREFIX}-panel-${value}`,
    role: "tabpanel",
    "aria-labelledby": `${TAB_PREFIX}-tab-${value}`,
    hidden: tab !== value,
    className: "it-system__panel pt-5",
  });

  return (
    <div className="it-system pb-14">
      <PortalPageHeader title="System" description="What happened in TANAW, which emails went out, and the rules every account follows." />

      {/* Save settings sits over the right end of the tabs row and takes no room, so the tabs never
          move. It is one sticky element: as the page scrolls it stays just under the topbar, and its
          frosted surface fades in only while it floats over the settings. */}
      <div className="it-system__pinned" data-stuck={actionsStuck || undefined}>
        {glass?.mode === "mirror" && (
          <span
            ref={glassMirror}
            aria-hidden="true"
            className="it-system__glass-mirror"
            style={{ width: glass.width, height: glass.height, backgroundImage: `-moz-element(#${GLASS_MIRROR_SOURCE_ID})` }}
          />
        )}
        <div ref={setSettingsActions} className="it-system__pinned-actions" data-refraction={glass?.mode} />
        {glass && <LiquidGlassFilter glass={glass} />}
      </div>
      <div ref={setTabsRow} className="it-system__tabs-row">
        <Tabs items={tabs} value={tab} onChange={changeTab} ariaLabel="System sections" idPrefix={TAB_PREFIX} />
      </div>

      <div {...panel("activity")}>
        <ActivityTab
          logs={activityQuery.data ?? EMPTY}
          isLoading={activityQuery.isPending}
          isError={activityQuery.isError}
          onRetry={() => void activityQuery.refetch()}
          expandedId={expandedId}
          onExpand={expandActivity}
          now={now}
          dateFormat={dateFormat}
          timeFormat={timeFormat}
        />
      </div>

      <div {...panel("email")}>
        <EmailLogTab
          deliveries={deliveries}
          isLoading={emailQuery.isPending}
          isError={emailQuery.isError}
          onRefresh={() => void emailQuery.refetch()}
          retryingId={retryMutation.isPending ? (retryMutation.variables?.id ?? null) : null}
          onRetry={(delivery) => retryMutation.mutate(delivery)}
          now={now}
          dateFormat={dateFormat}
          timeFormat={timeFormat}
        />
      </div>

      <div {...panel("settings")}>
        <SettingsTab
          saved={saved}
          draft={draft}
          onDraftChange={setEdits}
          onDiscard={() => setEdits(null)}
          onSave={saveSettings}
          isSaving={saveMutation.isPending}
          isLoading={settingsQuery.isPending}
          isError={settingsQuery.isError}
          onReload={() => void settingsQuery.refetch()}
          updatedAt={settingsQuery.data?.updatedAt ?? null}
          updatedBy={settingsQuery.data?.updatedBy ?? null}
          cleanup={cleanupQuery.data ?? null}
          cleanupLoading={cleanupQuery.isPending}
          onRemoveOld={() => removeMutation.mutate()}
          isRemoving={removeMutation.isPending}
          now={now}
          dateFormat={dateFormat}
          timeFormat={timeFormat}
          section={section}
          onSectionChange={changeSection}
          visible={tab === "settings"}
          actionsSlot={settingsActions}
        />
      </div>
    </div>
  );
}

/**
 * True once the top of `element` has scrolled up past the line where the sticky actions hold (just
 * under the topbar, whichever element scrolls: the page area, or the window on narrow screens), and
 * false again as soon as it comes back below it.
 */
function useStuckPast(element: HTMLElement | null) {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!element || typeof IntersectionObserver === "undefined") return undefined;
    const topbar = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tanaw-topbar-height")) || 4.25;
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const line = entry.rootBounds?.top ?? 0;
        setStuck(entry.boundingClientRect.top < line - 0.5);
      },
      // The hold line: the topbar plus the 0.875rem the actions keep below it (itSystem.css).
      { rootMargin: `-${Math.round((topbar + 0.875) * rem)}px 0px 0px 0px`, threshold: [0, 1] },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return stuck;
}

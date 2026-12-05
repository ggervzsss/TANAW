import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadAccountPreferences, updateAccountPreferences } from "../services/accountService";
import { getSystemSettings } from "../services/systemSettingsService";
import { resolveSystemDateFormat, resolveSystemTimeFormat } from "../utils/dateTime";
import { resolveCameraAlertRecipients, resolveIdleSignOutMinutes, resolveReportDueDay } from "../utils/systemSettings";
import { setReportDueDay } from "../utils/reportDueDay";
import {
  defaultDisplayPreferences,
  normalizeDisplayPreferences,
  sameDisplayPreferences,
  systemSettingsQueryKey,
  SystemDisplayPreferencesContext,
  textSizeScale,
  type DisplayPreferences,
  type PreferenceSaveStatus,
} from "./systemDisplayPreferences";

const EMPTY_VALUES = {};

export function SystemDisplayPreferencesProvider({ authenticated, accountId, children }: { authenticated: boolean; accountId?: string; children: ReactNode }) {
  const settingsQuery = useQuery({
    queryKey: systemSettingsQueryKey,
    queryFn: getSystemSettings,
    enabled: authenticated,
    staleTime: 60_000,
  });
  const [localState, setLocalState] = useState<{ accountId?: string; preferences: DisplayPreferences; status: PreferenceSaveStatus } | null>(null);
  const [loadRevision, setLoadRevision] = useState(0);
  const confirmedRef = useRef<DisplayPreferences>(defaultDisplayPreferences);
  const desiredRef = useRef<DisplayPreferences>(defaultDisplayPreferences);
  const failedDesiredRef = useRef<DisplayPreferences | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const activeAccountIdRef = useRef(accountId);
  const interactionVersionRef = useRef(0);
  const timeFormat = resolveSystemTimeFormat(settingsQuery.data?.values["display.timeFormat"]);
  const dateFormat = resolveSystemDateFormat(settingsQuery.data?.values["display.dateFormat"]);
  const settingsValues = settingsQuery.data?.values ?? EMPTY_VALUES;
  const reportDueDay = resolveReportDueDay(settingsValues);
  const idleSignOutMinutes = resolveIdleSignOutMinutes(settingsValues);
  const cameraAlertRecipients = resolveCameraAlertRecipients(settingsValues);
  // Report statuses are worked out in plain functions far from React; they read the due day here.
  setReportDueDay(reportDueDay);
  const activeLocalState = localState?.accountId === accountId ? localState : null;
  const displayPreferences = activeLocalState?.preferences ?? defaultDisplayPreferences;
  const saveStatus = activeLocalState?.status ?? "idle";

  useEffect(() => {
    activeAccountIdRef.current = accountId;
    confirmedRef.current = defaultDisplayPreferences;
    desiredRef.current = defaultDisplayPreferences;
    failedDesiredRef.current = null;
    interactionVersionRef.current = 0;
    if (!authenticated || !accountId) return undefined;
    let disposed = false;
    const interactionVersion = interactionVersionRef.current;
    void loadAccountPreferences()
      .then((preferences) => {
        if (disposed || activeAccountIdRef.current !== accountId || interactionVersionRef.current !== interactionVersion) return;
        const display = normalizeDisplayPreferences(preferences);
        confirmedRef.current = display;
        desiredRef.current = display;
        setLocalState({ accountId, preferences: display, status: "idle" });
      })
      .catch(() => {
        if (!disposed && activeAccountIdRef.current === accountId && interactionVersionRef.current === interactionVersion) {
          setLocalState({ accountId, preferences: defaultDisplayPreferences, status: "error" });
        }
      });
    return () => {
      disposed = true;
    };
  }, [accountId, authenticated, loadRevision]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.textSize = displayPreferences.textSize;
    root.style.setProperty("--tanaw-text-scale", String(textSizeScale(displayPreferences.textSize)));
  }, [displayPreferences]);

  const persist = useCallback((snapshot: DisplayPreferences, targetAccountId?: string) => {
    saveChainRef.current = saveChainRef.current.then(async () => {
      if (!targetAccountId || activeAccountIdRef.current !== targetAccountId) return;
      setLocalState({ accountId: targetAccountId, preferences: snapshot, status: "saving" });
      try {
        const saved = await updateAccountPreferences(snapshot);
        if (activeAccountIdRef.current !== targetAccountId) return;
        const confirmed = normalizeDisplayPreferences(saved);
        confirmedRef.current = confirmed;
        failedDesiredRef.current = null;
        if (sameDisplayPreferences(desiredRef.current, snapshot)) {
          desiredRef.current = confirmed;
          setLocalState({ accountId: targetAccountId, preferences: confirmed, status: "saved" });
        }
      } catch {
        if (sameDisplayPreferences(desiredRef.current, snapshot)) {
          failedDesiredRef.current = snapshot;
          desiredRef.current = confirmedRef.current;
          setLocalState({ accountId: targetAccountId, preferences: confirmedRef.current, status: "error" });
        }
      }
    });
  }, []);

  const updateDisplayPreferences = useCallback(
    (patch: Partial<DisplayPreferences>) => {
      const next = { ...desiredRef.current, ...patch };
      interactionVersionRef.current += 1;
      desiredRef.current = next;
      setLocalState({ accountId, preferences: next, status: "saving" });
      persist(next, accountId);
    },
    [accountId, persist],
  );

  const resetDisplayPreferences = useCallback(() => updateDisplayPreferences(defaultDisplayPreferences), [updateDisplayPreferences]);
  const retryDisplayPreferencesSave = useCallback(() => {
    const retry = failedDesiredRef.current;
    if (!retry) {
      setLocalState({ accountId, preferences: defaultDisplayPreferences, status: "idle" });
      setLoadRevision((current) => current + 1);
      return;
    }
    desiredRef.current = retry;
    setLocalState({ accountId, preferences: retry, status: "saving" });
    persist(retry, accountId);
  }, [accountId, persist]);

  // The provider re-renders with every navigation; the value changes only with the settings, so the
  // components reading it (every formatted date and time) re-render only then.
  const value = useMemo(
    () => ({ timeFormat, dateFormat, reportDueDay, idleSignOutMinutes, cameraAlertRecipients, settingsValues, displayPreferences, saveStatus, updateDisplayPreferences, resetDisplayPreferences, retryDisplayPreferencesSave }),
    [timeFormat, dateFormat, reportDueDay, idleSignOutMinutes, cameraAlertRecipients, settingsValues, displayPreferences, saveStatus, updateDisplayPreferences, resetDisplayPreferences, retryDisplayPreferencesSave],
  );

  return <SystemDisplayPreferencesContext.Provider value={value}>{children}</SystemDisplayPreferencesContext.Provider>;
}

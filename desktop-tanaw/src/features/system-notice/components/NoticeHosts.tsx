import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence } from "motion/react";
import { useContext, useEffect, useState } from "react";
import { staffApi } from "../../../lib/axios";
import { SystemDisplayPreferencesContext } from "../../preferences/system-display-preferences";
import { getSystemSettings, systemSettingsQueryKey } from "../../preferences/system-settings-service";
import { settleMaintenanceDialogRequest, useMaintenanceDialogRequest } from "../model/maintenance-dialog-request";
import { maintenanceNoticeKey, noticeFromPublicPayload, resolveMaintenanceNotice, type MaintenanceNotice } from "../model/maintenance-notice";
import { MaintenanceBanner } from "./MaintenanceBanner";
import { MaintenanceNoticeDialog } from "./MaintenanceNoticeDialog";

const DISMISSED_KEY = "tanaw:maintenance-dismissed";

function readDismissed() {
  try {
    return window.sessionStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

function useHalfMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * The notice under the top bar while the City's IT has it on and it is not over. Hiding it lasts
 * until the app restarts or IT changes the notice. The dialog shown when the app opens
 * (ShellMaintenanceDialog) is separate: closing it leaves this notice in place.
 */
export function ShellMaintenanceBanner() {
  const { settingsValues, timeFormat } = useContext(SystemDisplayPreferencesContext);
  const now = useHalfMinuteClock();
  const [dismissed, setDismissed] = useState(readDismissed);
  const notice = resolveMaintenanceNotice(settingsValues, now);
  if (!notice) return null;
  const key = maintenanceNoticeKey(notice);
  if (dismissed === key) return null;
  const dismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISSED_KEY, key);
    } catch {
      // Storage may be blocked; the notice stays hidden until the window reloads.
    }
    setDismissed(key);
  };
  return <MaintenanceBanner notice={notice} now={now} timeFormat={timeFormat} onDismiss={dismiss} />;
}

/**
 * Opens the maintenance dialog once when the app opens with a restored session, and once after each
 * sign-in, when the City's IT has a notice on that is not over. It reads the system settings afresh
 * (the same query the notice under the top bar reads, so both show the same notice). Moving between
 * pages keeps this host mounted, so the dialog does not come back until the next launch or sign-in.
 */
export function ShellMaintenanceDialog() {
  const queryClient = useQueryClient();
  const requested = useMaintenanceDialogRequest((state) => state.requested);
  const { timeFormat } = useContext(SystemDisplayPreferencesContext);
  const now = useHalfMinuteClock();
  const [notice, setNotice] = useState<MaintenanceNotice | null>(null);

  useEffect(() => {
    if (!requested) return undefined;
    let current = true;
    void queryClient
      .fetchQuery({ queryKey: systemSettingsQueryKey, queryFn: getSystemSettings, staleTime: 0 })
      .then((settings) => {
        if (current) setNotice(resolveMaintenanceNotice(settings.values, new Date()));
      })
      .catch(() => undefined)
      .finally(() => {
        if (current) settleMaintenanceDialogRequest();
      });
    return () => {
      current = false;
    };
  }, [queryClient, requested]);

  // A notice whose end passes while the dialog is open is over, so the dialog goes with it.
  const open = notice !== null && (!notice.endsAt || notice.endsAt.getTime() > now.getTime());
  return (
    <AnimatePresence>{open && <MaintenanceNoticeDialog key="maintenance-notice" notice={notice} now={now} timeFormat={timeFormat} onClose={() => setNotice(null)} />}</AnimatePresence>
  );
}

type PublicNotice = { message?: string | null; startsAt?: string | null; endsAt?: string | null };

/** The notice on the sign-in card, read before anyone signs in. */
export function SignInMaintenanceNotice() {
  const [now] = useState(() => new Date());
  const query = useQuery({
    queryKey: ["system-notice", "public"],
    queryFn: async () => (await staffApi.get<PublicNotice>("/auth/system-notice")).data,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const notice = noticeFromPublicPayload(query.data, now);
  if (!notice) return null;
  return (
    <div className="mb-5">
      <MaintenanceBanner notice={notice} now={now} timeFormat="12-hour" variant="inline" />
    </div>
  );
}

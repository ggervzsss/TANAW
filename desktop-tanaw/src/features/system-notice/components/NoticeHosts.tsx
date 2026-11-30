import { useQuery } from "@tanstack/react-query";
import { useContext, useEffect, useState } from "react";
import { staffApi } from "../../../lib/axios";
import { SystemDisplayPreferencesContext } from "../../preferences/system-display-preferences";
import { maintenanceNoticeKey, noticeFromPublicPayload, resolveMaintenanceNotice } from "../model/maintenance-notice";
import { MaintenanceBanner } from "./MaintenanceBanner";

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
 * until the app restarts or IT changes the notice.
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

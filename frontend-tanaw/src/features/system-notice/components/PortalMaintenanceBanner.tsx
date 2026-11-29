import { useEffect, useState } from "react";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { resolveMaintenanceNotice } from "@/shared/utils/systemSettings";
import { maintenanceNoticeKey } from "../model/maintenanceNotice";
import { MaintenanceBanner } from "./MaintenanceBanner";

const DISMISSED_KEY = "tanaw:maintenance-dismissed";

function readDismissed() {
  try {
    return window.sessionStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

/** A clock that moves once a minute, so a notice appears and ends on time. */
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * The maintenance notice under the portal's top bar, for every role, while IT has it on and it is
 * not over. Hiding it lasts for this browser session, until IT changes the notice.
 */
export function PortalMaintenanceBanner() {
  const { settingsValues, dateFormat, timeFormat } = useSystemDisplayPreferences();
  const now = useMinuteClock();
  const [dismissed, setDismissed] = useState(readDismissed);
  const notice = resolveMaintenanceNotice(settingsValues, now);
  if (!notice) return null;
  const key = maintenanceNoticeKey(notice);
  if (dismissed === key) return null;
  const dismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISSED_KEY, key);
    } catch {
      // Storage may be blocked; the notice stays hidden until the page reloads.
    }
    setDismissed(key);
  };
  return <MaintenanceBanner notice={notice} now={now} dateFormat={dateFormat} timeFormat={timeFormat} onDismiss={dismiss} />;
}

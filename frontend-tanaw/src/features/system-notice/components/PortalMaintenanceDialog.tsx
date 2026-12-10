import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence } from "motion/react";
import { useEffect, useState } from "react";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { getSystemSettings, systemSettingsQueryKey } from "@/shared/services/systemSettingsService";
import { resolveMaintenanceNotice, type MaintenanceNotice } from "@/shared/utils/systemSettings";
import { useMinuteClock } from "../hooks/useMinuteClock";
import { settleMaintenanceDialogRequest, useMaintenanceDialogRequest } from "../model/maintenanceDialogRequest";
import { MaintenanceNoticeDialog } from "./MaintenanceNoticeDialog";

/**
 * Opens the maintenance dialog once after a successful sign-in, for every role, when IT has a notice
 * on that is not over. It reads the system settings afresh (the same query the top-bar notice reads,
 * so both show the same notice) rather than trust a copy from before sign-in. Moving between pages
 * keeps this host mounted, so the dialog never comes back until the next sign-in; closing it leaves
 * the notice under the top bar.
 */
export function PortalMaintenanceDialog() {
  const queryClient = useQueryClient();
  const requested = useMaintenanceDialogRequest((state) => state.requested);
  const { dateFormat, timeFormat } = useSystemDisplayPreferences();
  const now = useMinuteClock();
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
    <AnimatePresence>
      {open && <MaintenanceNoticeDialog key="maintenance-notice" notice={notice} now={now} dateFormat={dateFormat} timeFormat={timeFormat} onClose={() => setNotice(null)} />}
    </AnimatePresence>
  );
}

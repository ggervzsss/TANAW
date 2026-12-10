import { create } from "zustand";

/*
 * Whether the maintenance dialog should open. A successful sign-in asks for it; the portal answers
 * once it has read the current notice, opening the dialog only if a notice is on. The request lives
 * in memory alone, so moving between pages, a reload, a new tab or a restored session never asks
 * again: only the next sign-in does.
 */

type MaintenanceDialogRequest = { requested: boolean };

export const useMaintenanceDialogRequest = create<MaintenanceDialogRequest>()(() => ({ requested: false }));

/** Called on a successful sign-in, before the portal opens. */
export function requestMaintenanceDialog() {
  useMaintenanceDialogRequest.setState({ requested: true });
}

/** Called by the portal once it has answered the request, whether or not the dialog opened. */
export function settleMaintenanceDialogRequest() {
  useMaintenanceDialogRequest.setState({ requested: false });
}

import { create } from "zustand";

/*
 * Whether the maintenance dialog should open. Each launch of the app asks for it once, when the saved
 * session is restored, and so does every sign-in; the app shell answers once it has read the current
 * notice, opening the dialog only if a notice is on. The launch is remembered in session storage,
 * which lives as long as the window, so reloading the window does not count as a new launch.
 */

const LAUNCH_ASKED_KEY = "tanaw:maintenance-dialog-launch";

type MaintenanceDialogRequest = { requested: boolean };

export const useMaintenanceDialogRequest = create<MaintenanceDialogRequest>()(() => ({ requested: false }));

function rememberLaunch() {
  try {
    window.sessionStorage.setItem(LAUNCH_ASKED_KEY, "1");
  } catch {
    // Storage may be blocked; the window then asks again after a reload, which is harmless.
  }
}

function launchAlreadyAsked() {
  try {
    return window.sessionStorage.getItem(LAUNCH_ASKED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Called on a successful sign-in, before the app shell opens. */
export function requestMaintenanceDialog() {
  rememberLaunch();
  useMaintenanceDialogRequest.setState({ requested: true });
}

/** Called when the saved session is restored as the app starts: once per launch, not per reload. */
export function requestMaintenanceDialogOnLaunch() {
  if (launchAlreadyAsked()) return;
  requestMaintenanceDialog();
}

/** Called by the app shell once it has answered the request, whether or not the dialog opened. */
export function settleMaintenanceDialogRequest() {
  useMaintenanceDialogRequest.setState({ requested: false });
}

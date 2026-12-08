import { useState } from "react";
import { devicePerformanceLabel, readDevicePerformanceProfile, useDevicePerformanceProfile, type DevicePerformanceProfile } from "../model/device-performance";
import { applyDevicePerformanceProfile, DEFAULT_ML_SERVICE_BASE_URL, getMlServiceStatus } from "../services/ml-service";
import { notifyError, notifyInfo, notifySuccess, notifyWarning } from "../../toasts/services/toast-service";

export type PerformanceApplyState = { kind: "idle" } | { kind: "applying" } | { kind: "done"; message: string } | { kind: "error"; message: string };

/**
 * This computer's performance profile and how to change it: the new profile is stored, running
 * cameras restart with it, and a toast says how it went. Developer Settings and Camera Setup share it.
 */
export function useDevicePerformanceChoice() {
  const profile = useDevicePerformanceProfile();
  const [applyState, setApplyState] = useState<PerformanceApplyState>({ kind: "idle" });

  const chooseProfile = async (next: DevicePerformanceProfile) => {
    if (next === profile || applyState.kind === "applying") return false;
    setApplyState({ kind: "applying" });
    const label = devicePerformanceLabel(next);
    try {
      const status = await getMlServiceStatus();
      const restarted = await applyDevicePerformanceProfile(status.baseUrl || DEFAULT_ML_SERVICE_BASE_URL, next);
      setApplyState({
        kind: "done",
        message:
          restarted === 0
            ? `Using ${label}. Cameras use it when they start.`
            : `Using ${label}. Restarting ${restarted === 1 ? "1 running camera" : `${restarted} running cameras`} with it.`,
      });
      if (restarted > 0) notifyInfo(`${label} selected. The camera service is restarting running cameras.`, "performance-profile");
      else notifySuccess(`Performance profile applied. Using ${label}.`, "performance-profile");
      return true;
    } catch {
      const selected = readDevicePerformanceProfile() === next;
      const message = selected
        ? `${label} selected. Running cameras could not restart. Restart them from Camera Setup to apply the change.`
        : "Performance profile could not be changed. Check the camera service and try again.";
      setApplyState({ kind: "error", message });
      if (selected) notifyWarning(message, "performance-profile");
      else notifyError(message, "performance-profile");
      return false;
    }
  };

  return { profile, applyState, chooseProfile, resetApplyState: () => setApplyState({ kind: "idle" }) };
}

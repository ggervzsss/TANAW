import { useState } from "react";
import { Button, Dialog } from "../../../ui-kit";
import { devicePerformanceLabel } from "../model/device-performance";
import { useDevicePerformanceChoice } from "../hooks/useDevicePerformanceChoice";
import { PerformanceProfileChoices } from "./PerformanceProfileChoices";

/**
 * This computer's performance profile, shown where its speed/accuracy trade-off is visible. Change
 * opens the profiles in a small dialog, so the choice is made without leaving Camera Setup.
 */
export function PerformanceStatus({ effectiveProfile, analyticsFps }: { effectiveProfile: string | null; analyticsFps: number | null }) {
  const choice = useDevicePerformanceChoice();
  const [open, setOpen] = useState(false);
  const running = devicePerformanceLabel(effectiveProfile);
  const chosen = devicePerformanceLabel(choice.profile);
  const name = choice.profile === "auto" ? (running ? `Auto, using ${running}` : "Auto") : chosen;
  const applying = choice.applyState.kind === "applying";
  const close = () => {
    setOpen(false);
    choice.resetApplyState();
  };
  return (
    <>
      <p className="camera-performance-status">
        <span>
          Performance: <span className="camera-performance-name">{name}</span>
          {analyticsFps ? ` (${analyticsFps.toFixed(1)} AI FPS)` : null}
        </span>
        <button type="button" className="camera-performance-change" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          Change
        </button>
      </p>
      {open && (
        <Dialog
          title="Performance profile"
          description="How hard this computer works on every camera. Changing it restarts running cameras."
          size="sm"
          onClose={close}
          dismissible={!applying}
          initialFocus='input[name="performance-profile"]:checked'
          footer={
            <Button variant="secondary" disabled={applying} onClick={close}>
              Done
            </Button>
          }
        >
          <PerformanceProfileChoices {...choice} className="grid gap-1" />
        </Dialog>
      )}
    </>
  );
}

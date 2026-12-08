import { Code2, Gauge } from "lucide-react";
import { SettingsGroup } from "../../ui-kit/patterns/GeneralSettings";
import { DesignSwitch } from "../../components/DesignSwitch";
import { PerformanceProfileChoices } from "../camera/components/PerformanceProfileChoices";
import { useDevicePerformanceChoice } from "../camera/hooks/useDevicePerformanceChoice";
import { updateDeveloperSettings, useDeveloperSettings } from "./developer-settings";

export function DeveloperSettingsView() {
  const settings = useDeveloperSettings();
  const choice = useDevicePerformanceChoice();

  return (
    <div>
      <SettingsGroup icon={<Gauge size={17} aria-hidden="true" />} title="Performance profile" description="How hard this computer works on every camera. Changing it restarts running cameras.">
        <PerformanceProfileChoices {...choice} className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3" />
      </SettingsGroup>

      <SettingsGroup icon={<Code2 size={17} aria-hidden="true" />} title="Camera preview" description="Normally each detected person shows only a plain box.">
        <div>
          <DesignSwitch
            label="Detection details"
            description="Show each person's tracker number, tracking state (for example Entry or Exit) and detection confidence."
            checked={settings.detectionLabels}
            onChange={(detectionLabels) => updateDeveloperSettings({ detectionLabels })}
          />
        </div>
      </SettingsGroup>
    </div>
  );
}

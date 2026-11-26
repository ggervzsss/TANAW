import { Activity, AlertTriangle, LogIn, LogOut, Users, type LucideIcon } from "lucide-react";
import { Card, Tooltip } from "../../../ui-kit";
import type { Camera } from "../../../types/enterprise";
import type { MlAreaState, MlCounts, MlHealth } from "../services/ml-service";
import { CameraMetricsLineField } from "./CameraMetricsLineField";

type CameraLiveMetricsProps = {
  activeCam: Camera;
  runtimeReady: boolean;
  area?: MlAreaState | null;
  counts: MlCounts;
  health: MlHealth | null;
};

export function CameraLiveMetrics({ activeCam, runtimeReady, area, counts, health }: CameraLiveMetricsProps) {
  const openSpace = activeCam.analysisMode === "open_space";
  const occupancy = openSpace
    ? (runtimeReady && area?.available ? area.presence : null)
    : (runtimeReady ? counts.occupancy : null);
  const entry = runtimeReady && !openSpace ? counts.entry : null;
  const exit = runtimeReady && !openSpace ? counts.exit : null;
  const identificationAvailable = runtimeReady && openSpace && area?.unique_visitors_available;
  const visitors = openSpace
    ? (identificationAvailable ? area.unique_visitors : null)
    : (runtimeReady ? (health?.estimated_unique_count ?? health?.confirmed_unique_count) : null);
  const pendingUniqueEntries = runtimeReady ? (health?.pending_unique_entries ?? 0) : 0;
  const lowProcessingRate = runtimeReady && health?.low_processing_rate === true;
  const analysedPerSecond = health?.analytics_fps;
  const ambienceTone = getAmbienceTone({ occupancy, entry, exit, visitors }, counts, activeCam.status, runtimeReady);

  return (
    <Card as="section" className="camera-live-metrics" aria-labelledby="camera-metrics-heading">
      <header className="camera-metrics-heading">
        <Activity size={19} aria-hidden="true" />
        <h4 id="camera-metrics-heading">Live Metrics</h4>
      </header>
      {openSpace ? (
        <>
          <div className="camera-metrics-grid" data-mode="open-space">
            <Metric icon={Users} label="Live Occupancy" value={occupancy} detail="People in this zone"
              unavailable="Live observations unavailable" tone="occupancy" tooltip="People currently observed inside this camera’s monitored zone." />
            <Metric icon={Users} label="Unique Visitors" value={visitors} detail="Estimated today in this zone"
              unavailable="Identification unavailable" tone="visitors"
              tooltip="Estimated distinct visitors observed in this zone today, counted as Reports count them. Repeat matches count once, a person who could not be identified counts once, and uncertain identities are excluded." />
          </div>
          {!activeCam.openSpace && <p className="camera-metrics-note">Zone setup required. Draw a monitored area in Settings to count visitors in this zone.</p>}
        </>
      ) : (
        <>
          <div className="camera-metrics-grid">
            <Metric icon={Users} label="Establishment Occupancy" value={occupancy} detail="People inside"
              tone="occupancy" wide tooltip="People inside, counted across all Entry / Exit cameras. The Dashboard also adds people in Open Space areas." />
            <Metric icon={LogIn} label="Entry" value={entry} detail="Today at this camera" tone="neutral"
              tooltip="Visitors counted today after crossing this camera’s configured entry line." />
            <Metric icon={LogOut} label="Exit" value={exit} detail="Today at this camera" tone="neutral"
              tooltip="Visitors counted today after crossing this camera’s configured exit line." />
            <Metric icon={Users} label="Estimated Visitors" value={visitors} detail="Today at this camera"
              tone="visitors" wide tooltip="Confirmed and degraded unique estimates attributed to this camera today. Provisional identities are excluded." />
          </div>
          {pendingUniqueEntries > 0 && (
            <p className="camera-metrics-note">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{pendingUniqueEntries} provisional {pendingUniqueEntries === 1 ? "identity is" : "identities are"} excluded from the visitor estimate pending a stronger match.</span>
            </p>
          )}
        </>
      )}
      {lowProcessingRate && (
        <p className="camera-metrics-note" role="status" data-testid="low-processing-rate">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>
            This computer is checking this camera {formatRate(analysedPerSecond)}. People who pass quickly may be missed.
            Choose a lighter performance profile in Developer Settings, or run fewer cameras at once.
          </span>
        </p>
      )}
      <CameraMetricsLineField tone={ambienceTone} />
    </Card>
  );
}

type MetricValue = number | null | undefined;

function getAmbienceTone(
  { occupancy, entry, exit, visitors }: { occupancy: MetricValue; entry: MetricValue; exit: MetricValue; visitors: MetricValue },
  counts: MlCounts,
  cameraStatus: Camera["status"],
  runtimeReady: boolean,
) {
  if (!runtimeReady) return "muted";
  const warningStates: readonly string[] = ["degraded", "reconnecting", "failed", "error", "offline"];
  if (counts.error || warningStates.includes(counts.status) || warningStates.includes(cameraStatus)) return "attention";
  if (!isMetricNumber(occupancy) || occupancy < 0 || ["starting", "connecting"].includes(counts.status)) return "muted";
  if (!counts.running) return "calm";

  // Totals provide context while current occupancy drives the visual.
  const crossings = Math.min(2, (activityCount(entry) + activityCount(exit)) / 40);
  const visitorContext = Math.min(1, activityCount(visitors) / 30);
  const activity = occupancy + crossings + visitorContext;
  if (activity >= 15) return "high";
  return activity >= 5 ? "moderate" : "calm";
}

function activityCount(value: MetricValue) {
  return isMetricNumber(value) ? Math.max(0, value) : 0;
}

function isMetricNumber(value: MetricValue): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

type MetricProps = {
  detail?: string;
  icon: LucideIcon;
  label: string;
  tone: "neutral" | "occupancy" | "visitors";
  tooltip: string;
  unavailable?: string;
  value: MetricValue;
  wide?: boolean;
};

function Metric({ detail, icon: Icon, label, tone, tooltip, unavailable = "Unavailable", value, wide }: MetricProps) {
  const available = isMetricNumber(value);
  return (
    <div className="camera-metric" data-tone={tone} data-wide={wide || undefined}>
      <div className="camera-metric-label">
        <h5>{label}</h5>
        <Tooltip ariaLabel={`About ${label.toLowerCase()}`} content={tooltip}>
          <Icon size={16} aria-hidden="true" />
        </Tooltip>
      </div>
      <div className="camera-metric-value" aria-hidden={!available}>{available ? value.toLocaleString("en-PH") : "—"}</div>
      {(detail || !available) && <p>{available ? detail : unavailable}</p>}
    </div>
  );
}

function formatRate(framesPerSecond: number | null | undefined) {
  if (typeof framesPerSecond !== "number" || !Number.isFinite(framesPerSecond) || framesPerSecond <= 0) return "only a few times a second";
  if (framesPerSecond < 1) return `about once every ${Math.round(1 / framesPerSecond)} seconds`;
  const times = Math.max(1, Math.round(framesPerSecond));
  return times === 1 ? "about once a second" : `about ${times} times a second`;
}

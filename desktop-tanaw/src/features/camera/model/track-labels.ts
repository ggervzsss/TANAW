import type { DeveloperSettings } from "../../preferences/developer-settings";
import type { MlDetectionTrack } from "../services/ml-service.types";

type TrackLabelContext = {
  analysisMode: "entrance_exit" | "open_space";
  /** Open Space: whether the person has an active visit in the monitored area. */
  inMonitoredArea: boolean;
  developer: DeveloperSettings;
};

/** Optional tracking details shown on a detection box. */
export function trackLabelLines(track: MlDetectionTrack, { analysisMode, inMonitoredArea, developer }: TrackLabelContext): string[] {
  if (!developer.detectionLabels) return [];
  const id = track.track_id > 0 ? `#${track.track_id}${track.source_track_id !== track.track_id ? ` (src ${track.source_track_id})` : ""}` : "Unconfirmed";
  const state = analysisMode === "open_space" ? (inMonitoredArea ? "In monitored area" : "Observing") : track.direction === "entry" ? "Entry" : track.direction === "exit" ? "Exit" : "Tracking";
  return [`${id} · ${state} · ${Math.round(track.confidence * 100)}%`];
}

import type { Camera } from "../types/enterprise";
import { getTripwireAnchors, getTripwireSampledPoints, normalizeTripwireLine } from "../features/camera/utils/tripwire-path";

export type CameraPerformanceOverrides = { processing_profile?: string; reid_mode?: string };

export function buildCameraStartPayload(camera: Camera, performance: CameraPerformanceOverrides) {
  const config = camera.config;
  const tripwires = config?.tripwires;
  return {
    auto_reconnect: true,
    analysis_mode: camera.analysisMode ?? "entrance_exit",
    open_space: camera.analysisMode === "open_space" ? (camera.openSpace ?? null) : null,
    preview_only: camera.analysisMode === "open_space" && !camera.openSpace,
    camera_name: camera.name,
    camera_zone: camera.zone,
    camera_id: camera.id,
    camera_host: camera.cameraHost || null,
    counting_confidence: camera.confidence,
    entry_line: tripwires ? toMlTripwireLine(tripwires.entry) : undefined,
    event_cooldown_seconds: 3.6,
    exit_line: tripwires ? toMlTripwireLine(tripwires.exit) : undefined,
    paired_line_max_gap_seconds: 18,
    // Detector and appearance models follow this computer's performance profile.
    ...performance,
    runtime_backend: "auto",
    tracker_profile: "auto",
    pending_reid_wait_seconds: 2,
    reverse_direction: config?.reverse,
    roi: config?.roi ? toMlRoi(config.roi) : undefined,
    stream_fps: 24,
    stream_url: camera.rtsp,
    camera_brand: camera.cameraBrand ?? "tapo",
    tracking_confidence: camera.trackingConfidence ?? 0.15,
    track_ttl_seconds: 9,
    tripwire_position: config?.tripwire === undefined ? undefined : config.tripwire / 100,
    unique_counting_mode: camera.uniqueCountingMode ?? "estimated_reid",
  };
}

export function toMlTripwireLine(line: Camera["config"]["tripwires"]["entry"]) {
  const normalized = normalizeTripwireLine(line);
  const anchors = getTripwireAnchors(normalized).map(toMlTripwirePoint);
  const sampledPoints = getTripwireSampledPoints(normalized).map(toMlTripwirePoint);

  return {
    start: toMlTripwirePoint(normalized.start),
    end: toMlTripwirePoint(normalized.end),
    points: anchors,
    curve: normalized.curve ?? "smooth",
    sampled_points: sampledPoints,
  };
}

function toMlTripwirePoint(point: Camera["config"]["tripwires"]["entry"]["start"]) {
  return { x: point.x / 100, y: point.y / 100 };
}

export function toMlRoi(roi: Camera["config"]["roi"]) {
  return {
    top: roi.top / 100,
    left: roi.left / 100,
    width: roi.width / 100,
    height: roi.height / 100,
  };
}

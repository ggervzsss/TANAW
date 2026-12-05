/** Live counts reach the portal at most this often while the server answers quickly. */
export const TELEMETRY_LIVE_MIN_INTERVAL_MS = 1_000;
/** A slow server is given room: the next live check-in waits four times the last one's duration, up to this. */
export const TELEMETRY_LIVE_MAX_INTERVAL_MS = 10_000;
/** After failed check-ins the wait doubles from two seconds up to this; the half-minute reconcile carries on. */
export const TELEMETRY_RETRY_MAX_INTERVAL_MS = 30_000;

export type LiveTelemetryPace = {
  /** How long the last completed check-in took, local reads and upload together. */
  lastDurationMs: number;
  /** Check-ins that failed in a row since the last success. */
  consecutiveFailures: number;
};

/**
 * The least time between two live check-ins. A busy entrance changes the counts every second or
 * two; with a quick server that is still once a second, as before. When the server slows down
 * under load, or the connection is gone, each desktop backs off on its own instead of adding a
 * request every second to a queue that is already behind or to a network that is not there.
 */
export function liveTelemetryIntervalMs({ lastDurationMs, consecutiveFailures }: LiveTelemetryPace) {
  if (consecutiveFailures > 0) return Math.min(TELEMETRY_RETRY_MAX_INTERVAL_MS, TELEMETRY_LIVE_MIN_INTERVAL_MS * 2 ** consecutiveFailures);
  return Math.min(TELEMETRY_LIVE_MAX_INTERVAL_MS, Math.max(TELEMETRY_LIVE_MIN_INTERVAL_MS, 4 * lastDurationMs));
}

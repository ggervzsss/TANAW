import { describe, expect, it } from "vitest";
import {
  TELEMETRY_LIVE_MAX_INTERVAL_MS,
  TELEMETRY_LIVE_MIN_INTERVAL_MS,
  TELEMETRY_RETRY_MAX_INTERVAL_MS,
  liveTelemetryIntervalMs,
} from "../../../../../../src/features/sync/services/live-telemetry-pacing";

describe("live telemetry pacing", () => {
  it("checks in once a second while the server answers quickly", () => {
    expect(liveTelemetryIntervalMs({ lastDurationMs: 0, consecutiveFailures: 0 })).toBe(TELEMETRY_LIVE_MIN_INTERVAL_MS);
    expect(liveTelemetryIntervalMs({ lastDurationMs: 180, consecutiveFailures: 0 })).toBe(1_000);
    expect(liveTelemetryIntervalMs({ lastDurationMs: 250, consecutiveFailures: 0 })).toBe(1_000);
  });

  it("gives a slow server room, up to ten seconds", () => {
    expect(liveTelemetryIntervalMs({ lastDurationMs: 600, consecutiveFailures: 0 })).toBe(2_400);
    expect(liveTelemetryIntervalMs({ lastDurationMs: 9_000, consecutiveFailures: 0 })).toBe(TELEMETRY_LIVE_MAX_INTERVAL_MS);
  });

  it("backs off after failures, up to half a minute", () => {
    expect([1, 2, 3, 4, 5, 6].map((consecutiveFailures) => liveTelemetryIntervalMs({ lastDurationMs: 100, consecutiveFailures }))).toEqual([
      2_000, 4_000, 8_000, 16_000, 30_000, TELEMETRY_RETRY_MAX_INTERVAL_MS,
    ]);
  });
});

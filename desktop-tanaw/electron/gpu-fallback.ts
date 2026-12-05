import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** GPU process crashes in one session after which later launches start without hardware acceleration. */
export const GPU_CRASHES_BEFORE_FALLBACK = 2;
/** Hardware acceleration is tried again this long after the fallback began, or after an update. */
export const GPU_FALLBACK_RETRY_MS = 7 * 24 * 60 * 60_000;

/** Exit reasons of a GPU process that mean the driver failed, not a normal or deliberate stop. */
const GPU_FAILURE_REASONS = new Set(["crashed", "abnormal-exit", "launch-failed", "integrity-failure", "oom"]);

export type GpuFallbackRecord = { appVersion: string; recordedAt: number };

type ChildProcessGone = { type: string; reason: string };

export function readGpuFallbackRecord(file: string): GpuFallbackRecord | null {
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof value !== "object" || value === null) return null;
    const { appVersion, recordedAt } = value as Record<string, unknown>;
    return typeof appVersion === "string" && typeof recordedAt === "number" ? { appVersion, recordedAt } : null;
  } catch {
    return null;
  }
}

/**
 * Whether this launch should render without the GPU: only when the same version's GPU process
 * crashed repeatedly within the retry period. An update or a week later, the GPU is tried again.
 */
export function shouldStartWithoutGpu(record: GpuFallbackRecord | null, appVersion: string, now: number) {
  return record !== null && record.appVersion === appVersion && now >= record.recordedAt && now - record.recordedAt < GPU_FALLBACK_RETRY_MS;
}

/**
 * Counts GPU process failures in this session. Chromium already falls back to software rendering
 * after repeated crashes within a session; recording it lets the next launches skip the crashes
 * (and the blank or flickering windows a failing driver shows) on an older or unstable computer.
 */
export function createGpuCrashMonitor({ file, appVersion, now = Date.now }: { file: string; appVersion: string; now?: () => number }) {
  let failures = 0;
  let recorded = false;
  return {
    childProcessGone(details: ChildProcessGone) {
      if (details.type !== "GPU" || !GPU_FAILURE_REASONS.has(details.reason)) return false;
      failures += 1;
      console.warn(`[tanaw] GPU process stopped (${details.reason}); ${failures} failure(s) this session.`);
      if (recorded || failures < GPU_CRASHES_BEFORE_FALLBACK) return false;
      recorded = true;
      try {
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, JSON.stringify({ appVersion, recordedAt: now() } satisfies GpuFallbackRecord));
        console.warn("[tanaw] Later launches start without hardware acceleration until the next update or for a week.");
      } catch (error) {
        console.error("[tanaw] The GPU fallback could not be recorded.", error);
      }
      return true;
    },
  };
}

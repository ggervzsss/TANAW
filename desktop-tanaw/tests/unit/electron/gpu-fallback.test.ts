import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GPU_CRASHES_BEFORE_FALLBACK, GPU_FALLBACK_RETRY_MS, createGpuCrashMonitor, readGpuFallbackRecord, shouldStartWithoutGpu } from "../../../electron/gpu-fallback";

describe("GPU fallback", () => {
  let directory: string;
  let file: string;

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), "tanaw-gpu-"));
    file = path.join(directory, "profile", "gpu-fallback.json");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(directory, { recursive: true, force: true });
  });

  it("records repeated GPU process failures so the next launch starts without the GPU", () => {
    const monitor = createGpuCrashMonitor({ file, appVersion: "1.2.0", now: () => 1_000 });

    expect(monitor.childProcessGone({ type: "GPU", reason: "crashed" })).toBe(false);
    expect(readGpuFallbackRecord(file)).toBeNull();
    expect(monitor.childProcessGone({ type: "GPU", reason: "launch-failed" })).toBe(true);

    expect(GPU_CRASHES_BEFORE_FALLBACK).toBe(2);
    expect(readGpuFallbackRecord(file)).toEqual({ appVersion: "1.2.0", recordedAt: 1_000 });
    expect(shouldStartWithoutGpu(readGpuFallbackRecord(file), "1.2.0", 2_000)).toBe(true);
  });

  it("ignores normal exits, deliberate kills and other processes", () => {
    const monitor = createGpuCrashMonitor({ file, appVersion: "1.2.0" });

    for (const details of [
      { type: "GPU", reason: "clean-exit" },
      { type: "GPU", reason: "killed" },
      { type: "Utility", reason: "crashed" },
      { type: "Utility", reason: "crashed" },
    ]) {
      expect(monitor.childProcessGone(details)).toBe(false);
    }
    expect(readGpuFallbackRecord(file)).toBeNull();
  });

  it("tries the GPU again after an update or once the retry period has passed", () => {
    const record = { appVersion: "1.2.0", recordedAt: 10_000 };

    expect(shouldStartWithoutGpu(record, "1.3.0", 10_001)).toBe(false);
    expect(shouldStartWithoutGpu(record, "1.2.0", 10_000 + GPU_FALLBACK_RETRY_MS - 1)).toBe(true);
    expect(shouldStartWithoutGpu(record, "1.2.0", 10_000 + GPU_FALLBACK_RETRY_MS)).toBe(false);
    // A clock set back before the record does not keep the fallback forever.
    expect(shouldStartWithoutGpu(record, "1.2.0", 9_000)).toBe(false);
    expect(shouldStartWithoutGpu(null, "1.2.0", 10_001)).toBe(false);
  });

  it("treats a missing or damaged record as no fallback", () => {
    expect(readGpuFallbackRecord(path.join(directory, "missing.json"))).toBeNull();
    const damaged = path.join(directory, "damaged.json");
    for (const contents of ["not json", "null", JSON.stringify({ appVersion: 3, recordedAt: "soon" })]) {
      writeFileSync(damaged, contents);
      expect(readGpuFallbackRecord(damaged)).toBeNull();
    }
  });
});

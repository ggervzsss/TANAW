import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ execFile: vi.fn() }));
vi.mock("electron", () => ({ app: { isPackaged: true, getVersion: () => "test", getPath: () => "test-profile" } }));
vi.mock("node:fs", () => ({ existsSync: () => true, statSync: () => ({ mtime: new Date(0) }) }));
vi.mock("node:child_process", () => ({ spawn: vi.fn(), execFile: mocks.execFile }));
// The usual port is free here, whatever this computer has reserved; ml-service-port-fallback.test.ts covers a blocked one.
vi.mock("../../../electron/ml-service-port", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../electron/ml-service-port")>()),
  isLoopbackPortAvailable: async () => true,
}));
vi.mock("../../../electron/ml-service-diagnostics", () => ({
  createMlDiagnosticLog: () => ({ file: "test-profile/logs/ml-service.log", write: vi.fn() }),
  createMlDiagnosticOutput: () => ({ push: vi.fn(), flush: vi.fn() }),
}));

describe("the status of a service the app attached to", () => {
  const originalResourcesPath = Object.getOwnPropertyDescriptor(process, "resourcesPath");

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubEnv("APP_ROOT", "test-app");
    vi.stubEnv("TANAW_ML_SERVICE_PORT", undefined);
    Object.defineProperty(process, "resourcesPath", { configurable: true, value: "test-resources" });
    mocks.execFile.mockReset();
    mocks.execFile.mockImplementation((_command: string, _args: string[], _options: unknown, callback: (error: Error | null, result: { stdout: string; stderr: string }) => void) =>
      callback(null, { stdout: "4321\n", stderr: "" }),
    );
    // A healthy, compatible service is already listening, so the app attaches instead of starting one.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) =>
        new Response(
          JSON.stringify(
            String(url).endsWith("/health")
              ? { api_contract_version: 8, live_stream_frames_only: true, tripwire_hot_update: true, max_configured_cameras: 6, max_concurrent_cameras: 2 }
              : { cameras: [], pending_camera_ids: [], enterprise_occupancy: 0 },
          ),
        ),
      ),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    if (originalResourcesPath) Object.defineProperty(process, "resourcesPath", originalResourcesPath);
    else Reflect.deleteProperty(process, "resourcesPath");
  });

  it("looks up the service's process id once a minute, not on every status read", async () => {
    const service = await import("../../../electron/services/ml-service-supervisor");
    await service.startMlService();

    const reads = await Promise.all([service.getMlServiceStatusPayload(), service.getMlServiceStatusPayload()]);
    await service.getMlServiceStatusPayload();
    expect(reads.map((status) => status.pid)).toEqual([4321, 4321]);
    expect(mocks.execFile).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + service.ATTACHED_SERVICE_PID_TTL_MS);
    expect((await service.getMlServiceStatusPayload()).pid).toBe(4321);
    expect(mocks.execFile).toHaveBeenCalledTimes(2);

    await service.shutdownMlService();
  });
});

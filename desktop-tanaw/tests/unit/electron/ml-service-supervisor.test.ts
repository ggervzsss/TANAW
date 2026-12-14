import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), write: vi.fn() }));
vi.mock("electron", () => ({ app: { isPackaged: true, getVersion: () => "test", getPath: () => "test-profile" } }));
vi.mock("node:fs", () => ({ existsSync: () => true, statSync: () => ({ mtime: new Date(0) }) }));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn, execFile: vi.fn() }));
// The usual port is free here, whatever this computer has reserved; ml-service-port-fallback.test.ts covers a blocked one.
vi.mock("../../../electron/ml-service-port", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../electron/ml-service-port")>()),
  isLoopbackPortAvailable: async () => true,
}));
vi.mock("../../../electron/ml-service-diagnostics", () => ({
  createMlDiagnosticLog: () => ({ file: "test-profile/logs/ml-service.log", write: mocks.write }),
  createMlDiagnosticOutput: () => ({ push: vi.fn(), flush: vi.fn() }),
}));

describe("ML service startup recovery", () => {
  const originalResourcesPath = Object.getOwnPropertyDescriptor(process, "resourcesPath");
  let service: typeof import("../../../electron/services/ml-service-supervisor");

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubEnv("APP_ROOT", "test-app");
    vi.stubEnv("TANAW_ML_SERVICE_PORT", undefined);
    Object.defineProperty(process, "resourcesPath", { configurable: true, value: "test-resources" });
    mocks.spawn.mockReset();
    mocks.write.mockReset();
    service = await import("../../../electron/services/ml-service-supervisor");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    if (originalResourcesPath) Object.defineProperty(process, "resourcesPath", originalResourcesPath);
    else Reflect.deleteProperty(process, "resourcesPath");
  });

  function setup(readyAt: number) {
    const start = Date.now();
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 1234 });
    mocks.spawn.mockReturnValue(child);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        if (Date.now() - start < readyAt) throw new Error("not listening yet");
        return new Response(
          JSON.stringify(
            String(url).endsWith("/health")
              ? { api_contract_version: 8, live_stream_frames_only: true, tripwire_hot_update: true, max_configured_cameras: 6, max_concurrent_cameras: 2 }
              : { cameras: [], pending_camera_ids: [], enterprise_occupancy: 0 },
          ),
        );
      }),
    );
    return { child, service };
  }

  async function advanceStartupClock(elapsedMs: number) {
    // Let the first probe set its deadline, then exercise the next poll at
    // the requested time without replaying hundreds of timer callbacks.
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.spawn).toHaveBeenCalledOnce();
    vi.setSystemTime(Date.now() + elapsedMs);
    await vi.advanceTimersByTimeAsync(200);
  }

  it("allows a cold launch taking longer than twenty seconds", async () => {
    const { service } = setup(35_000);
    const starting = service.startMlService();
    await advanceStartupClock(35_000);
    await starting;
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ running: true, error: null });
    expect(mocks.write).toHaveBeenCalledWith("ML service is ready.");
    expect(mocks.spawn).toHaveBeenCalledWith(expect.stringContaining("test-resources"), [], expect.objectContaining({
      env: expect.objectContaining({ PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", TANAW_ML_SERVICE_PORT: "8766" }),
    }));
  });

  it("waits for the packaged runtime before binding an enterprise on early sign-in", async () => {
    const { service } = setup(4000);
    const starting = service.startMlService();
    const binding = service.proxyMlServiceJsonRequest({
      url: "http://127.0.0.1:8766/context/enterprise",
      method: "POST",
      body: '{"enterprise_id":"test"}',
    });
    const bindingRequests = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/context/enterprise"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(bindingRequests()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(4000);
    await starting;
    expect(await binding).toMatchObject({ ok: true });
    expect(bindingRequests()).toHaveLength(1);
  });

  it("recovers automatically when the service becomes healthy after the startup deadline", async () => {
    const { service } = setup(95_000);
    const starting = service.startMlService();
    await advanceStartupClock(91_000);
    await starting;
    expect((await service.getMlServiceStatusPayload()).error).toContain("did not expose");
    await vi.advanceTimersByTimeAsync(5000);
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ running: true, error: null });
  });

  it("preserves the actual native crash code instead of replacing it with a startup timeout", async () => {
    const { child, service } = setup(999_000);
    const starting = service.startMlService();
    await vi.advanceTimersByTimeAsync(1000);
    child.emit("exit", 3221225781, null);
    await vi.advanceTimersByTimeAsync(1000);
    await starting;
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ running: false, error: expect.stringContaining("0xc0000135") });
  });

  it("blocks an old stream before any placeholder bytes reach the renderer", async () => {
    const { service } = setup(0);
    const request = new Request("tanaw-ml://service/camera/1/stream?overlay=0");
    const legacy = new Response("legacy JPEG payload");
    vi.mocked(fetch).mockResolvedValueOnce(legacy);
    expect((await service.proxyMlServiceStream(request)).status).toBe(502);
    expect(legacy.bodyUsed).toBe(true);

    vi.mocked(fetch).mockResolvedValueOnce(new Response("camera JPEG payload", { headers: { "X-TANAW-Stream-Frames": "live-only" } }));
    expect(await (await service.proxyMlServiceStream(request)).text()).toBe("camera JPEG payload");
  });
});

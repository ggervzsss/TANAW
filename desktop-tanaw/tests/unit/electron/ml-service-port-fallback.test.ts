import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  spawn: vi.fn(),
  execFile: vi.fn(),
  write: vi.fn(),
  isAvailable: vi.fn<(port: number) => Promise<boolean>>(),
  findFree: vi.fn<() => Promise<number>>(),
}));
vi.mock("electron", () => ({ app: { isPackaged: true, getVersion: () => "test", getPath: () => "test-profile" } }));
vi.mock("node:fs", () => ({ existsSync: () => true, statSync: () => ({ mtime: new Date(0) }) }));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn, execFile: mocks.execFile }));
vi.mock("../../../electron/ml-service-diagnostics", () => ({
  createMlDiagnosticLog: () => ({ file: "test-profile/logs/ml-service.log", write: mocks.write }),
  // Pass the service's output through line by line, so the supervisor sees its bind error.
  createMlDiagnosticOutput: (write: (message: string) => void) => ({
    push: (chunk: unknown) => String(chunk).split(/\r?\n/).filter(Boolean).forEach(write),
    flush: () => undefined,
  }),
}));
vi.mock("../../../electron/ml-service-port", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../electron/ml-service-port")>()),
  isLoopbackPortAvailable: mocks.isAvailable,
  findFreeLoopbackPort: mocks.findFree,
}));

const USUAL_PORT = 8766;
const BIND_ERROR = "ERROR:    [Errno 13] error while attempting to bind on address ('127.0.0.1', PORT): [winerror 10013] an attempt was made to access a socket in a way forbidden by its access permissions";
const HEALTH = { api_contract_version: 8, live_stream_frames_only: true, tripwire_hot_update: true, max_configured_cameras: 6, max_concurrent_cameras: 2 };

type FakeService = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; pid: number; port: number; kill: () => void };

describe("ML service port fallback", () => {
  const originalResourcesPath = Object.getOwnPropertyDescriptor(process, "resourcesPath");
  let service: typeof import("../../../electron/services/ml-service-supervisor");
  /** Ports Windows refuses: the usual one is in a reserved block until a test frees it. */
  let blocked: Set<number>;
  /** Free ports the system would hand out, in order. */
  let freePorts: number[];
  let listening: FakeService | null;
  let launched: FakeService[];

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubEnv("APP_ROOT", "test-app");
    vi.stubEnv("TANAW_ML_SERVICE_PORT", undefined);
    Object.defineProperty(process, "resourcesPath", { configurable: true, value: "test-resources" });
    blocked = new Set([USUAL_PORT]);
    freePorts = [50_123, 50_124, 50_125, 50_126, 50_127];
    listening = null;
    launched = [];
    mocks.write.mockReset();
    mocks.isAvailable.mockReset().mockImplementation(async (port) => !blocked.has(port) && listening?.port !== port);
    mocks.findFree.mockReset().mockImplementation(async () => freePorts.shift() ?? 0);
    mocks.execFile.mockReset().mockImplementation((_command: string, _args: string[], _options: unknown, callback: (error: Error | null, result: { stdout: string; stderr: string }) => void) => {
      // taskkill and the listener lookup: the stopped service lets go of its port.
      if (_command === "taskkill.exe") listening = null;
      callback(null, { stdout: "", stderr: "" });
    });
    mocks.spawn.mockReset().mockImplementation((_command: string, _args: string[], options: { env: Record<string, string> }) => launchFakeService(Number(options.env.TANAW_ML_SERVICE_PORT)));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        const target = new URL(String(url));
        if (!listening || Number(target.port) !== listening.port) throw new Error("connection refused");
        return new Response(JSON.stringify(target.pathname === "/health" ? HEALTH : { cameras: [], pending_camera_ids: [], enterprise_occupancy: 0 }));
      }),
    );
    service = await import("../../../electron/services/ml-service-supervisor");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    if (originalResourcesPath) Object.defineProperty(process, "resourcesPath", originalResourcesPath);
    else Reflect.deleteProperty(process, "resourcesPath");
  });

  /** A service that listens on its port, or prints uvicorn's bind error and exits when the port is refused. */
  function launchFakeService(port: number) {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 4000 + launched.length, port, kill: () => undefined }) as FakeService;
    child.kill = () => {
      if (listening === child) listening = null;
      child.emit("exit", 0, null);
    };
    launched.push(child);
    setTimeout(() => {
      if (blocked.has(port) || (listening && listening.port === port)) {
        child.stderr.emit("data", `${BIND_ERROR.replace("PORT", String(port))}\n`);
        child.emit("exit", 1, null);
        child.emit("close");
      } else {
        listening = child;
      }
    }, 50);
    return child;
  }

  async function settle(ms = 5_000) {
    await vi.advanceTimersByTimeAsync(ms);
  }

  const launchedPorts = () => launched.map((child) => child.port);

  it("starts on the usual port when it is free", async () => {
    blocked.clear();
    const starting = service.startMlService();
    await settle();
    await starting;

    expect(launchedPorts()).toEqual([USUAL_PORT]);
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ baseUrl: "http://127.0.0.1:8766", running: true, error: null });
    expect(mocks.findFree).not.toHaveBeenCalled();
  });

  it("starts on a free port when Windows has reserved the usual one, and reports that address", async () => {
    const starting = service.startMlService();
    await settle();
    await starting;

    expect(launchedPorts()).toEqual([50_123]);
    expect(mocks.spawn).toHaveBeenCalledWith(expect.any(String), [], expect.objectContaining({
      env: expect.objectContaining({ TANAW_ML_SERVICE_HOST: "127.0.0.1", TANAW_ML_SERVICE_PORT: "50123", TANAW_ML_SERVICE_TOKEN: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    }));
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ baseUrl: "http://127.0.0.1:50123", running: true, error: null });
    expect(mocks.write).toHaveBeenCalledWith("Port 8766 is not available on this computer. Starting the ML service on free port 50123.");
  });

  it("tries another free port when the chosen one is taken before the service opens it", async () => {
    // Another program grabs 50123 in the moment between the check and the service's bind.
    blocked.add(50_123);
    const statusErrors: (string | null)[] = [];
    service.setMlServiceStatusChangeListener(() => statusErrors.push(service.getMlServiceSnapshot().error));
    const starting = service.startMlService();
    await settle();
    await starting;

    expect(launchedPorts()).toEqual([50_123, 50_124]);
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ baseUrl: "http://127.0.0.1:50124", running: true, error: null });
    expect(mocks.write).toHaveBeenCalledWith("Port 50123 was taken before the ML service could open it. Trying free port 50124.");
    // The retried bind never reached the screens as a crash, and no crash restart is pending.
    expect(statusErrors.every((error) => error === null)).toBe(true);
    await settle(70_000);
    expect(launchedPorts()).toEqual([50_123, 50_124]);
  });

  it("reports an error after every attempt fails to open a port, then retries later", async () => {
    for (const port of freePorts) blocked.add(port);
    const starting = service.startMlService();
    await settle(1_500);
    await starting;

    expect(launched).toHaveLength(4);
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ running: false, error: expect.stringContaining("could not open a local port after 4 attempts") });

    // The usual crash-restart delay applies, and the retry starts from the usual port again.
    blocked.clear();
    await settle(2_500);
    expect(launchedPorts().at(-1)).toBe(USUAL_PORT);
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ baseUrl: "http://127.0.0.1:8766", running: true, error: null });
  });

  it("goes back to the usual port on Try again once it is free, without keeping the fallback", async () => {
    const starting = service.startMlService();
    await settle();
    await starting;
    expect((await service.getMlServiceStatusPayload()).baseUrl).toBe("http://127.0.0.1:50123");

    blocked.delete(USUAL_PORT);
    const restarting = service.restartMlService();
    await settle();
    await restarting;

    expect(launchedPorts()).toEqual([50_123, USUAL_PORT]);
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ baseUrl: "http://127.0.0.1:8766", running: true, error: null });
  });

  it("tries the usual port again when restarting after a crash", async () => {
    const starting = service.startMlService();
    await settle();
    await starting;

    blocked.delete(USUAL_PORT);
    const crashed = listening!;
    listening = null;
    crashed.emit("exit", 3221225477, null);
    await settle(5_000);

    expect(launchedPorts()).toEqual([50_123, USUAL_PORT]);
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ baseUrl: "http://127.0.0.1:8766", running: true, error: null });
  });

  it("sends a request for an earlier address to the service's current port", async () => {
    const starting = service.startMlService();
    await settle();
    await starting;

    // The renderer still holds the usual address from before the fallback.
    expect(await service.proxyMlServiceJsonRequest({ url: "http://127.0.0.1:8766/health", method: "GET" })).toMatchObject({ ok: true });
    expect(vi.mocked(fetch)).toHaveBeenLastCalledWith(new URL("http://127.0.0.1:50123/health"), expect.anything());
  });

  it("reopens the signed-in establishment on the new port after a restart moves the service", async () => {
    const starting = service.startMlService();
    await settle();
    await starting;
    const binding = { url: "http://127.0.0.1:8766/context/enterprise", method: "POST", body: '{"enterprise_id":"enterprise-1"}' };
    expect(await service.proxyMlServiceJsonRequest(binding)).toMatchObject({ ok: true });

    blocked.delete(USUAL_PORT);
    const restarting = service.restartMlService();
    await settle();
    await restarting;

    const bindings = vi.mocked(fetch).mock.calls.map(([url]) => String(url)).filter((url) => url.endsWith("/context/enterprise"));
    expect(bindings).toEqual(["http://127.0.0.1:50123/context/enterprise", "http://127.0.0.1:8766/context/enterprise"]);
  });

  it("falls back when another program answers on the usual port, and leaves that program alone", async () => {
    blocked.delete(USUAL_PORT);
    // An unrelated web server on 8766: reachable, not TANAW, and not started from this workspace.
    const foreign = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url) => (new URL(String(url)).port === "8766" ? new Response("not tanaw", { status: 404 }) : foreign(url)));
    mocks.isAvailable.mockImplementation(async (port) => port !== USUAL_PORT && !blocked.has(port));

    const starting = service.startMlService();
    await settle();
    await starting;

    expect(launchedPorts()).toEqual([50_123]);
    expect(mocks.execFile).not.toHaveBeenCalledWith("taskkill.exe", expect.anything(), expect.anything(), expect.anything());
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ baseUrl: "http://127.0.0.1:50123", running: true, error: null });
  });
});

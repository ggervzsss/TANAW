import { EventEmitter } from "node:events";
import path from "node:path";
import type { Camera } from "../../../src/types/enterprise";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  spawn: vi.fn(),
  execFile: vi.fn(),
  blockerStart: vi.fn(() => 7),
  blockerStop: vi.fn(),
  secure: new Map<string, unknown>(),
  credential: vi.fn(() => ({ username: "admin", password: "secret" })),
}));
vi.mock("electron", () => ({
  app: { isPackaged: true, getVersion: () => "test", getPath: () => "test-profile" },
  powerSaveBlocker: { start: mocks.blockerStart, stop: mocks.blockerStop },
}));
vi.mock("node:fs", () => ({
  existsSync: () => true,
  statSync: () => ({ mtime: new Date(0) }),
  unlinkSync: (file: string) => mocks.secure.delete(file),
}));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn, execFile: mocks.execFile }));
// The usual port is free here, whatever this computer has reserved; ml-service-port-fallback.test.ts covers a blocked one.
vi.mock("../../../electron/ml-service-port", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../electron/ml-service-port")>()),
  isLoopbackPortAvailable: async () => true,
}));
vi.mock("../../../electron/ml-service-diagnostics", () => ({
  createMlDiagnosticLog: () => ({ file: "test-profile/logs/ml-service.log", write: vi.fn() }),
  createMlDiagnosticOutput: () => ({ push: vi.fn(), flush: vi.fn() }),
}));
vi.mock("../../../electron/stores/secure-json-store", () => ({
  readSecureJson: (file: string) => mocks.secure.get(file) ?? null,
  writeSecureJson: (file: string, value: unknown) => mocks.secure.set(file, structuredClone(value)),
}));
vi.mock("../../../electron/stores/camera-credential-store", () => ({
  getCameraCredential: mocks.credential,
  normalizeCameraCredentialId: (value: unknown) => String(value),
}));

const SERVICE_URL = "http://127.0.0.1:8766";
// The store joins the profile path with node:path, so the separator follows the platform.
const INTENTS_PATH = path.join("test-profile", "camera-counting-intents.json");

type ServiceState = { counting: Set<number>; profiles: Camera[] };
type ServiceRequest = { path: string; method: string; body: Record<string, unknown>; child: EventEmitter };
type RecoveryService = typeof import("../../../electron/services/ml-service-supervisor");

function camera(id: number): Camera {
  const line = (x: number) => ({ start: { x, y: 12 }, end: { x, y: 88 } });
  return {
    id, name: `Camera ${id}`, status: "stopped", zone: "Door",
    rtsp: "rtsp://10.0.0.2/stream1", cameraHost: "10.0.0.2", cameraBrand: "tapo",
    confidence: 0.35, processingProfile: "auto",
    config: { tripwire: 50, tripwires: { entry: line(42), exit: line(58) }, roi: { top: 0, left: 0, width: 100, height: 100 }, reverse: false },
  };
}

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { promise, resolve };
}

function start(service: RecoveryService, cameraId = 1) {
  return service.requestCameraWithCredentials("scope", cameraId, "start", { stream_url: "rtsp://10.0.0.2/stream1", processing_profile: "balanced", reid_mode: "auto" });
}

function stop(service: RecoveryService, cameraId = 1) {
  return service.proxyMlServiceJsonRequest({ url: `${SERVICE_URL}/camera/${cameraId}/stop`, method: "POST" });
}

function bind(service: RecoveryService, enterpriseId: string, enterpriseName?: string) {
  return service.proxyMlServiceJsonRequest({ url: `${SERVICE_URL}/context/enterprise`, method: "POST", body: JSON.stringify({ enterprise_id: enterpriseId, enterprise_name: enterpriseName }) });
}

function replace(service: RecoveryService, cameras: Camera[]) {
  return service.proxyMlServiceJsonRequest({ url: `${SERVICE_URL}/cameras`, method: "PUT", body: JSON.stringify({ cameras }) });
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status });
}

describe("ML service recovery", () => {
  const originalResourcesPath = Object.getOwnPropertyDescriptor(process, "resourcesPath");
  let service: RecoveryService;
  let auth: typeof import("../../../electron/stores/auth-session-store");

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubEnv("APP_ROOT", "test-app");
    vi.stubEnv("TANAW_ML_SERVICE_PORT", undefined);
    Object.defineProperty(process, "resourcesPath", { configurable: true, value: "test-resources" });
    mocks.spawn.mockReset();
    mocks.execFile.mockReset();
    mocks.blockerStart.mockClear();
    mocks.blockerStop.mockClear();
    mocks.secure.clear();
    mocks.credential.mockReset().mockReturnValue({ username: "admin", password: "secret" });
    service = await import("../../../electron/services/ml-service-supervisor");
    auth = await import("../../../electron/stores/auth-session-store");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    if (originalResourcesPath) Object.defineProperty(process, "resourcesPath", originalResourcesPath);
    else Reflect.deleteProperty(process, "resourcesPath");
  });

  async function setup() {
    const children: EventEmitter[] = [];
    const requests: ServiceRequest[] = [];
    const intercept = vi.fn<(request: ServiceRequest) => Promise<Response> | Response | undefined>();
    const state: ServiceState = { counting: new Set(), profiles: [camera(1)] };
    let bound: string | null = null;
    // The service answers only while a process TANAW spawned is alive.
    let listening = false;
    mocks.spawn.mockImplementation(() => {
      const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 1000 + children.length, kill: vi.fn(() => child.emit("exit", null, "SIGTERM")) });
      child.on("exit", () => {
        listening = false;
        bound = null;
        state.counting.clear();
      });
      children.push(child);
      listening = true;
      return child;
    });
    // Windows stops the service with taskkill instead of child.kill(); end the matching process.
    mocks.execFile.mockImplementation((file: string, args: string[], _options: unknown, callback: (error: Error | null, result: { stdout: string; stderr: string }) => void) => {
      if (file === "taskkill.exe") {
        const pid = Number(args[args.indexOf("/PID") + 1]);
        children.find((child) => (child as EventEmitter & { pid: number }).pid === pid)?.emit("exit", 1, null);
      }
      callback(null, { stdout: "", stderr: "" });
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        if (!listening) throw new Error("not listening");
        const path = new URL(String(url)).pathname;
        const request = { path, method: init?.method ?? "GET", body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>, child: children[children.length - 1] };
        requests.push(request);
        const intercepted = intercept(request);
        if (intercepted) return intercepted;
        if (path === "/health") return json({ api_contract_version: 8, live_stream_frames_only: true, tripwire_hot_update: true, max_configured_cameras: 6, max_concurrent_cameras: 6 });
        if (path === "/context/enterprise") {
          bound = String(request.body.enterprise_id);
          return json({ enterprise_id: bound, changed: true });
        }
        if (path === "/cameras/runtime")
          return json({
            enterprise_id: bound ?? "",
            active_camera_count: state.counting.size,
            pending_camera_ids: [],
            enterprise_occupancy: 0,
            cameras: [...state.counting].map((id) => ({ camera_id: id, counts: { running: true } })),
          });
        if (path === "/cameras") {
          if (request.method === "PUT") {
            state.profiles = request.body.cameras as Camera[];
            const retained = new Set(state.profiles.map(({ id }) => id));
            for (const id of state.counting) if (!retained.has(id)) state.counting.delete(id);
          }
          return json(state.profiles);
        }
        if (path === "/cameras/stop") {
          state.counting.clear();
          return json({ stopped_count: 1 });
        }
        if (path === "/camera/start") {
          state.counting.add(Number(request.body.camera_id));
          return json({ accepted: true }, 202);
        }
        const stop = /^\/camera\/(\d+)\/stop$/.exec(path);
        if (stop) {
          state.counting.delete(Number(stop[1]));
          return json({ stopped: true });
        }
        return json({});
      }),
    );
    const starting = service.startMlService();
    await vi.advanceTimersByTimeAsync(500);
    await starting;
    auth.saveAuthSession({ token: "signed-in", user: { id: "operator", enterpriseId: "park" } });
    const binding = bind(service, "park");
    await vi.advanceTimersByTimeAsync(10);
    await binding;
    return {
      auth, children, service, state, intercept, requests, calls: () => requests.map(({ path }) => path),
      starts: () => requests.filter(({ path }) => path === "/camera/start"),
      binds: () => requests.filter(({ path }) => path === "/context/enterprise"),
    };
  }

  it("restarts a crashed service, reopens the establishment, and resumes counting", async () => {
    const { children, service, state, calls } = await setup();
    await service.requestCameraWithCredentials("scope", 1, "start", { stream_url: "rtsp://10.0.0.2/stream1" });
    expect(state.counting.has(1)).toBe(true);

    state.counting.clear(); // the crash took the camera worker with it
    children[0].emit("exit", 3221225477, null);
    expect((await service.getMlServiceStatusPayload()).running).toBe(false);
    await vi.advanceTimersByTimeAsync(2500);

    expect(mocks.spawn).toHaveBeenCalledTimes(2);
    expect(calls().filter((path) => path === "/context/enterprise")).toHaveLength(2);
    expect(state.counting.has(1)).toBe(true);
    expect(await service.getMlServiceStatusPayload()).toMatchObject({ running: true, error: null });
  });

  it("does not resume a camera the operator stopped", async () => {
    const { children, service, state, calls } = await setup();
    await service.requestCameraWithCredentials("scope", 1, "start", { stream_url: "rtsp://10.0.0.2/stream1" });
    await service.proxyMlServiceJsonRequest({ url: "http://127.0.0.1:8766/camera/1/stop", method: "POST" });
    children[0].emit("exit", 1, null);
    await vi.advanceTimersByTimeAsync(2500);
    expect(calls().filter((path) => path === "/camera/start")).toHaveLength(1);
    expect(state.counting.size).toBe(0);
  });

  it("retries a camera that should be counting but is not", async () => {
    const { service, state, calls } = await setup();
    await service.requestCameraWithCredentials("scope", 1, "start", { stream_url: "rtsp://10.0.0.2/stream1" });
    state.counting.clear(); // e.g. the camera was unreachable and its start failed
    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS);
    expect(calls().filter((path) => path === "/camera/start")).toHaveLength(2);
    expect(state.counting.has(1)).toBe(true);
  });

  it("forgets cameras removed from the camera list", async () => {
    const { service, state, calls } = await setup();
    await service.requestCameraWithCredentials("scope", 1, "start", { stream_url: "rtsp://10.0.0.2/stream1" });
    state.profiles = [];
    await replace(service, []);
    state.counting.clear();
    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS);
    expect(calls().filter((path) => path === "/camera/start")).toHaveLength(1);
  });

  it("keeps the computer awake only while a camera is counting", async () => {
    const { service } = await setup();
    await service.requestCameraWithCredentials("scope", 1, "start", { stream_url: "rtsp://10.0.0.2/stream1" });
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.blockerStart).toHaveBeenCalledWith("prevent-app-suspension");
    await service.proxyMlServiceJsonRequest({ url: "http://127.0.0.1:8766/camera/1/stop", method: "POST" });
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.blockerStop).toHaveBeenCalledWith(7);
  });

  it("rebinds the establishment after a manual restart", async () => {
    const { service, calls } = await setup();
    const restarting = service.restartMlService();
    await vi.advanceTimersByTimeAsync(5000);
    await restarting;
    expect(calls().filter((path) => path === "/context/enterprise")).toHaveLength(2);
  });

  it("lets Stop finish while a recovery profile read is still in flight", async () => {
    const { service, state, intercept, starts } = await setup();
    await start(service);
    state.counting.clear();
    const profiles = deferredResponse();
    intercept.mockImplementation(({ path }) => path === "/cameras" ? profiles.promise : undefined);

    const resume = service.resumeCounting();
    expect(intercept).toHaveBeenCalledWith(expect.objectContaining({ path: "/cameras" }));
    await stop(service);
    profiles.resolve(json(state.profiles));
    await resume;

    expect(starts()).toHaveLength(1);
    expect(state.counting.size).toBe(0);
    expect(mocks.secure.get(INTENTS_PATH)).toEqual({});
  });

  it("orders Stop after a resume already sent and leaves the intent cleared", async () => {
    const { service, state, intercept, calls, starts } = await setup();
    await start(service);
    state.counting.clear();
    const accepted = deferredResponse();
    intercept.mockImplementation(({ path }) => path === "/camera/start" ? accepted.promise : undefined);

    const resume = service.resumeCounting();
    await vi.advanceTimersByTimeAsync(0);
    expect(starts()).toHaveLength(2);
    const stopping = stop(service);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls()).not.toContain("/camera/1/stop");
    expect(mocks.secure.get(INTENTS_PATH)).toEqual({});

    state.counting.add(1);
    accepted.resolve(json({ accepted: true }, 202));
    await Promise.all([resume, stopping]);
    expect(state.counting.size).toBe(0);
    expect(mocks.secure.get(INTENTS_PATH)).toEqual({});
    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS);
    expect(starts()).toHaveLength(2);
  });

  it("sends a later manual Start after Stop and remembers the new operator intent", async () => {
    const { service, state, intercept, calls, starts } = await setup();
    await start(service);
    const stopped = deferredResponse();
    intercept.mockImplementation(({ path }) => path === "/camera/1/stop" ? stopped.promise : undefined);

    const stopping = stop(service);
    const starting = start(service);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls()).toContain("/camera/1/stop");
    expect(starts()).toHaveLength(1);

    state.counting.clear();
    stopped.resolve(json({ stopped: true }));
    await Promise.all([starting, stopping]);
    expect(state.counting.has(1)).toBe(true);
    expect(mocks.secure.get(INTENTS_PATH)).toMatchObject({ park: { "1": { scope: "scope" } } });
  });

  it("sends a later Stop after manual Start and discards the late intent write", async () => {
    const { service, state, intercept, calls, starts } = await setup();
    const accepted = deferredResponse();
    intercept.mockImplementation(({ path }) => path === "/camera/start" ? accepted.promise : undefined);
    const starting = start(service);
    await vi.advanceTimersByTimeAsync(0);
    expect(starts()).toHaveLength(1);

    const stopping = stop(service);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls()).not.toContain("/camera/1/stop");
    state.counting.add(1);
    accepted.resolve(json({ accepted: true }, 202));
    await Promise.all([starting, stopping]);

    expect(state.counting.size).toBe(0);
    expect(mocks.secure.has(INTENTS_PATH)).toBe(false);
    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS);
    expect(starts()).toHaveLength(1);
  });

  it("lets different camera lanes run independently and puts tray Stop All after both", async () => {
    const { service, state, intercept, calls, starts } = await setup();
    state.profiles.push(camera(2));
    const accepted = deferredResponse();
    intercept.mockImplementation(({ path, body }) => path === "/camera/start" && body.camera_id === 1 ? accepted.promise : undefined);

    const starting = start(service);
    await start(service, 2);
    const stopping = service.stopCameraProcessingFromTray();
    const startingLater = start(service, 2);
    await vi.advanceTimersByTimeAsync(0);
    expect(starts()).toHaveLength(2);
    expect(calls()).not.toContain("/cameras/stop");

    state.counting.add(1);
    accepted.resolve(json({ accepted: true }, 202));
    await Promise.all([starting, stopping, startingLater]);
    expect(calls().filter((path) => path === "/camera/start" || path === "/cameras/stop")).toEqual([
      "/camera/start", "/camera/start", "/cameras/stop", "/camera/start",
    ]);
    expect(state.counting).toEqual(new Set([2]));
    expect(mocks.secure.get(INTENTS_PATH)).toEqual({ park: { "2": { scope: "scope", overrides: { processing_profile: "balanced", reid_mode: "auto" } } } });
  });

  it("clears the service's remembered cameras when the tray stops them after sign-out", async () => {
    const { auth, service, state, starts } = await setup();
    await start(service);
    auth.clearAuthSession();
    await service.stopCameraProcessingFromTray();
    expect(state.counting.size).toBe(0);

    await bind(service, "park");
    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS);
    expect(starts()).toHaveLength(1);
  });

  it("orders deletion after an in-flight Start and prevents the late response from remembering it", async () => {
    const { service, state, intercept, requests } = await setup();
    const accepted = deferredResponse();
    intercept.mockImplementation(({ path }) => path === "/camera/start" ? accepted.promise : undefined);
    const starting = start(service);
    await vi.advanceTimersByTimeAsync(0);

    const deleting = replace(service, []);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests.some(({ method }) => method === "PUT")).toBe(false);
    state.counting.add(1);
    accepted.resolve(json({ accepted: true }, 202));
    await Promise.all([starting, deleting]);
    expect(state.counting.size).toBe(0);
    expect(mocks.secure.has(INTENTS_PATH)).toBe(false);
  });

  it("discards a profile read overtaken by a replacement and resumes from the new profile", async () => {
    const { service, state, intercept, starts } = await setup();
    await start(service);
    state.counting.clear();
    const profiles = deferredResponse();
    intercept.mockImplementation(({ path, method }) => path === "/cameras" && method === "GET" ? profiles.promise : undefined);
    const resume = service.resumeCounting();

    const replacement: Camera = { ...camera(1), name: "Lobby", rtsp: "rtsp://10.0.0.8/stream2", confidence: 0.44, trackingConfidence: 0.19 };
    await replace(service, [replacement]);
    profiles.resolve(json([]));
    await resume;
    expect(starts()).toHaveLength(1);

    intercept.mockReset();
    await service.resumeCounting();
    expect(starts()).toHaveLength(2);
    expect(starts()[1].body).toMatchObject({
      camera_name: "Lobby",
      stream_url: replacement.rtsp, counting_confidence: 0.44, tracking_confidence: 0.19,
      processing_profile: "balanced", reid_mode: "auto",
    });
  });

  it("reads legacy intents for credentials and performance without rewriting them on resume", async () => {
    const legacy = { park: { "1": { scope: "old-scope", payload: { processing_profile: "emergency", stream_url: "rtsp://obsolete/stream1", tripwire_position: 0.75 } } } };
    mocks.secure.set(INTENTS_PATH, legacy);
    const { service, starts } = await setup();
    await service.resumeCounting();

    expect(starts()).toHaveLength(1);
    expect(starts()[0].body).toMatchObject({ processing_profile: "emergency", stream_url: camera(1).rtsp, tripwire_position: 0.5 });
    expect(mocks.credential).toHaveBeenLastCalledWith("old-scope", "1");
    expect(mocks.secure.get(INTENTS_PATH)).toBe(legacy);
  });

  it("recovers the persisted tripwire edit after the service crashes before acknowledging the save", async () => {
    const { children, service, state, intercept, starts } = await setup();
    await start(service);
    const editResponse = deferredResponse();
    const edited = camera(1);
    const entry = { start: { x: 25, y: 22 }, end: { x: 25, y: 88 } };
    const exit = { start: { x: 75, y: 22 }, end: { x: 75, y: 88 } };
    edited.config = { tripwire: 55, tripwires: { entry, exit }, roi: { top: 20, left: 10, width: 80, height: 70 }, reverse: true };
    intercept.mockImplementation(({ path }) => {
      if (!path.endsWith("/counting-config")) return;
      state.profiles = [edited];
      return editResponse.promise;
    });

    await service.proxyMlServiceJsonRequest({ url: `${SERVICE_URL}/cameras/performance-profile`, method: "POST", body: JSON.stringify({ processing_profile: "high_accuracy", reid_mode: "quality" }) });
    const saving = service.proxyMlServiceJsonRequest({ url: `${SERVICE_URL}/camera/1/counting-config`, method: "PATCH", body: "{}" });
    await vi.advanceTimersByTimeAsync(0);
    mocks.credential.mockReturnValue({ username: "rotated", password: "updated" });
    children[0].emit("exit", 1, null);
    await vi.advanceTimersByTimeAsync(2500);

    expect(starts()).toHaveLength(2);
    expect(starts()[1].body).toMatchObject({
      entry_line: { start: { x: 0.25, y: 0.22 }, end: { x: 0.25, y: 0.88 } },
      exit_line: { start: { x: 0.75, y: 0.22 }, end: { x: 0.75, y: 0.88 } },
      roi: { top: 0.2, left: 0.1, width: 0.8, height: 0.7 }, reverse_direction: true, tripwire_position: 0.55,
      processing_profile: "high_accuracy", reid_mode: "quality", username: "rotated", password: "updated",
    });
    expect(mocks.credential).toHaveBeenLastCalledWith("scope", "1");
    editResponse.resolve(json({ persisted: true, worker_applied: true }));
    await saving;
  });

  it("retries a transient rebind after a crash and recovers without a renderer status poll", async () => {
    const { children, service, state, intercept, binds } = await setup();
    await start(service);
    let failed = false;
    intercept.mockImplementation(({ path }) => {
      if (path !== "/context/enterprise" || failed) return;
      failed = true;
      return json({ message: "Temporarily unavailable" }, 503);
    });
    children[0].emit("exit", 1, null);

    await vi.advanceTimersByTimeAsync(3999);
    expect(binds()).toHaveLength(2);
    expect(state.counting.size).toBe(0);
    await vi.advanceTimersByTimeAsync(10);
    expect(binds()).toHaveLength(3);
    expect(state.counting.has(1)).toBe(true);
  });

  it("keeps an in-flight Start and uses the refreshed enterprise name after a crash", async () => {
    const { children, service, state, intercept, binds, starts } = await setup();
    const accepted = deferredResponse();
    intercept.mockImplementation(({ path }) => path === "/camera/start" ? accepted.promise : undefined);
    const starting = start(service);
    await vi.advanceTimersByTimeAsync(0);
    expect(starts()).toHaveLength(1);

    const binding = bind(service, "park", "New park name");
    await vi.advanceTimersByTimeAsync(0);
    expect(binds()).toHaveLength(1);
    accepted.resolve(json({ accepted: true }, 202));
    expect(await starting).toEqual({ accepted: true });
    expect(await binding).toMatchObject({ ok: true });
    expect(mocks.secure.get(INTENTS_PATH)).toMatchObject({ park: { "1": { scope: "scope" } } });

    intercept.mockReset();
    children[0].emit("exit", 1, null);
    await vi.advanceTimersByTimeAsync(3000);
    expect(binds().map(({ body }) => body.enterprise_name)).toEqual([undefined, "New park name", "New park name"]);
    expect(starts()).toHaveLength(2);
    expect(state.counting.has(1)).toBe(true);
  });

  it("keeps crash recovery retrying when a same-enterprise refresh arrives during a retry and also fails", async () => {
    const { children, service, state, intercept, binds, starts } = await setup();
    await start(service);
    const retry = deferredResponse();
    let attempts = 0;
    intercept.mockImplementation(({ path }) => {
      if (path !== "/context/enterprise") return;
      attempts += 1;
      if (attempts === 2) return retry.promise;
      if (attempts <= 3) return json({}, 503);
    });
    children[0].emit("exit", 1, null);
    await vi.advanceTimersByTimeAsync(4500);
    expect(binds()).toHaveLength(3);

    const refreshing = bind(service, "park", "New park name");
    await vi.advanceTimersByTimeAsync(0);
    expect(binds()).toHaveLength(3);
    retry.resolve(json({}, 503));
    expect(await refreshing).toMatchObject({ ok: false, status: 503 });
    expect(binds()[3].body.enterprise_name).toBe("New park name");
    expect(starts()).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(5010);
    expect(binds()).toHaveLength(5);
    expect(starts()).toHaveLength(2);
    expect(state.counting.has(1)).toBe(true);
  });

  it("invalidates queued camera commands and late intent writes when the enterprise changes", async () => {
    const { service, intercept, binds, starts } = await setup();
    const accepted = deferredResponse();
    intercept.mockImplementation(({ path }) => path === "/camera/start" ? accepted.promise : undefined);
    const starting = start(service);
    await vi.advanceTimersByTimeAsync(0);
    expect(starts()).toHaveLength(1);
    const queued = expect(start(service)).rejects.toThrow("context changed");
    const binding = bind(service, "another-park");

    accepted.resolve(json({ accepted: true }, 202));
    await Promise.all([starting, queued]);
    expect(await binding).toMatchObject({ ok: true });
    expect(binds().map(({ body }) => body.enterprise_id)).toEqual(["park", "another-park"]);
    expect(starts()).toHaveLength(1);
    expect(mocks.secure.has(INTENTS_PATH)).toBe(false);
  });

  it("lets a repeated bind for the new enterprise join the one in flight instead of cancelling it", async () => {
    // React StrictMode mounts the shell twice in development, so a sign-in can bind twice.
    const { auth, service, binds } = await setup();
    auth.saveAuthSession({ token: "signed-in-again", user: { id: "lake-operator", enterpriseId: "lake" } });
    const first = bind(service, "lake");
    const second = bind(service, "lake");
    await vi.advanceTimersByTimeAsync(10);

    expect(await first).toMatchObject({ ok: true });
    expect(await second).toMatchObject({ ok: true });
    expect(binds().map(({ body }) => body.enterprise_id)).toEqual(["park", "lake", "lake"]);
    expect(await bind(service, "park")).toMatchObject({ ok: true });
  });

  it("resumes on the timer despite a stale error on a compatible, bound service", async () => {
    const { service, state, starts } = await setup();
    await start(service);
    state.counting.clear();
    service.recordMlServiceError(new Error("Earlier service request failed"));

    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS);
    expect(starts()).toHaveLength(2);
    expect(state.counting.has(1)).toBe(true);
  });

  it("uses bounded rebind backoff followed by the regular recovery interval", async () => {
    const { children, service, intercept, binds } = await setup();
    intercept.mockImplementation(({ path }) => path === "/context/enterprise" ? json({}, 503) : undefined);
    children[0].emit("exit", 1, null);

    for (const [index, delay] of [2000, 2000, 5000, 15_000, 30_000].entries()) {
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(binds()).toHaveLength(index + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(binds()).toHaveLength(index + 2);
    }
    await vi.advanceTimersByTimeAsync(5000);
    expect(binds()).toHaveLength(6);
    await vi.advanceTimersByTimeAsync(2000);
    expect(binds()).toHaveLength(7);
    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS - 2000);
    expect(binds()).toHaveLength(7);
    await vi.advanceTimersByTimeAsync(2000);
    expect(binds()).toHaveLength(8);
  });

  it("cancels the scheduled rebind when the operator signs out", async () => {
    const { auth, children, service, intercept, binds, starts } = await setup();
    await start(service);
    intercept.mockImplementation(({ path }) => path === "/context/enterprise" ? json({}, 503) : undefined);
    children[0].emit("exit", 1, null);
    await vi.advanceTimersByTimeAsync(2500);
    expect(binds()).toHaveLength(2);
    auth.clearAuthSession();

    intercept.mockReset();
    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS * 2);
    expect(binds()).toHaveLength(2);
    expect(starts()).toHaveLength(1);
  });

  it("fences an in-flight rebind when the signed-in account changes", async () => {
    const { auth, children, service, intercept, binds, starts } = await setup();
    await start(service);
    const retry = deferredResponse();
    let attempts = 0;
    intercept.mockImplementation(({ path }) => {
      if (path !== "/context/enterprise") return;
      attempts += 1;
      return attempts === 1 ? json({}, 503) : retry.promise;
    });
    children[0].emit("exit", 1, null);
    await vi.advanceTimersByTimeAsync(4500);
    expect(binds()).toHaveLength(3);

    auth.saveAuthSession({ token: "new", user: { id: "other-operator", enterpriseId: "new-park" } });
    intercept.mockReset();
    const binding = bind(service, "new-park");
    await vi.advanceTimersByTimeAsync(0);
    expect(binds()).toHaveLength(3);
    retry.resolve(json({ enterprise_id: "park", changed: true }));
    expect(await binding).toMatchObject({ ok: true });
    await vi.advanceTimersByTimeAsync(service.COUNTING_RESUME_INTERVAL_MS);
    expect(binds().map(({ body }) => body.enterprise_id)).toEqual(["park", "park", "park", "new-park"]);
    expect(starts()).toHaveLength(1);
  });

  it("ignores a retry response from a replaced process", async () => {
    const { children, service, intercept, binds, starts } = await setup();
    await start(service);
    const retry = deferredResponse();
    let attempts = 0;
    intercept.mockImplementation(({ path }) => {
      if (path !== "/context/enterprise") return;
      attempts += 1;
      return attempts === 1 ? json({}, 503) : retry.promise;
    });
    children[0].emit("exit", 1, null);
    await vi.advanceTimersByTimeAsync(4500);
    expect(binds()).toHaveLength(3);
    expect(binds()[2].child).toBe(children[1]);

    intercept.mockReset();
    const restarting = service.restartMlService();
    await vi.advanceTimersByTimeAsync(5000);
    await restarting;
    expect(binds()).toHaveLength(4);
    expect(binds()[3].child).toBe(children[2]);
    expect(starts()).toHaveLength(2);

    retry.resolve(json({}, 503));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(binds()).toHaveLength(4);
    expect(service.getMlServiceSnapshot()).toMatchObject({ running: true, error: null });
  });

});

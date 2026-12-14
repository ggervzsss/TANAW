import { app } from "electron";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { buildCameraStartPayload } from "../../src/shared/camera-start-request";
import type { Camera } from "../../src/types/enterprise";
import type { MlCameraStates } from "../../src/features/camera/services/ml-service.types";
import { getMlServiceCommand } from "../ml-service-command";
import { validateMlServiceRequest, type ValidatedMlServiceRequest } from "../ml-service-request-policy";
import { hasCompatibleCameraRuntime, hasCompatibleMlHealth } from "../ml-service-contract";
import { classifyMlServiceStderr } from "../ml-service-log";
import {
  chooseMlServicePort,
  findFreeLoopbackPort,
  isLoopbackPortAvailable,
  isPortBindFailure,
  ML_SERVICE_HOST,
  ML_SERVICE_PORT_ATTEMPTS,
  preferredMlServicePort,
} from "../ml-service-port";
import { createMlDiagnosticLog, createMlDiagnosticOutput } from "../ml-service-diagnostics";
import {
  buildWindowsListenerPidScript,
  buildWindowsProcessInfoScript,
  buildWindowsTerminateTreeArgs,
  isWorkspaceProcess,
  parseProcessInfo,
  shouldTerminateExternalService,
  waitForListenerRelease,
} from "../ml-service-process";
import { setAuthSessionIdentityChangeListener } from "../stores/auth-session-store";
import { getCameraCredential, normalizeCameraCredentialId } from "../stores/camera-credential-store";
import {
  forgetAllCounting,
  forgetCountingCamera,
  listCountingIntents,
  rememberCountingStart,
  updateCountingPerformance,
} from "../stores/camera-counting-intent-store";
import { resolveCameraRequestCredential } from "../camera-credential-validation";
import { CameraCommandQueue } from "./camera-command-queue";
import { SerializedOperationQueue } from "./serialized-operation-queue";
import { MlReportLiveEventStream } from "./ml-report-live-events";
import { createCountingPowerGuard } from "./counting-power-guard";

const desktopBuild = getDesktopBuildFingerprint();
const preferredPort = preferredMlServicePort(process.env["TANAW_ML_SERVICE_PORT"], app.isPackaged);
// The port of the current service. When Windows blocks the usual port the service runs on a free one
// instead; that port is never saved, and each start tries the usual port again.
let mlServicePort = preferredPort;
const mlServiceUrl = () => `http://${ML_SERVICE_HOST}:${mlServicePort}`;
const mlServiceAccessToken = randomBytes(32).toString("hex");
const ML_SERVICE_STARTUP_TIMEOUT_MS = 90_000;
const execFileAsync = promisify(execFile);
const lifecycleOperations = new SerializedOperationQueue();
const reportLiveEvents = new MlReportLiveEventStream({
  accessToken: mlServiceAccessToken,
  baseUrl: mlServiceUrl,
});

/** Waits before restarting a service that exited unexpectedly, growing with repeated crashes. */
export const ML_SERVICE_CRASH_RESTART_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000] as const;
/** A service that stayed up this long before crashing restarts from the shortest delay again. */
const ML_SERVICE_STABLE_RUN_MS = 5 * 60_000;
const ENTERPRISE_REBIND_DELAYS_MS = [2_000, 5_000, 15_000, 30_000] as const;
/** How often cameras that should be counting but are not (offline at start, failed) are retried. */
export const COUNTING_RESUME_INTERVAL_MS = 60_000;

let mlServiceProcess: ChildProcess | null = null;
let mlServiceError: string | null = null;
let mlServiceConnectedExternally = false;
let statusChangeListener: () => void = () => undefined;
type EnterpriseContext = { id: string | null; request: ValidatedMlServiceRequest };
// Keep the last successful binding across child exits, while tracking readiness for this child.
let lastEnterpriseContext: EnterpriseContext | null = null;
let boundEnterpriseContext: EnterpriseContext | null = null;
// The tray can still stop the service's cameras after the renderer signs out.
let serviceEnterpriseId: string | null = null;
let contextGeneration = 0;
// The enterprise the latest bind changed to. A repeated bind for it while the first is still in
// flight (React StrictMode mounts the shell twice in development) joins it instead of cancelling it.
let requestedEnterpriseId: string | null = null;
let cameraGenerations = new Map<string, number>();
let cameraCommands = new CameraCommandQueue();

type EnterpriseRebind = {
  context: EnterpriseContext;
  commands: CameraCommandQueue;
  attempts: number;
  running: boolean;
  timer: ReturnType<typeof setTimeout> | null;
};
let pendingRebind: EnterpriseRebind | null = null;
let crashRestartTimer: ReturnType<typeof setTimeout> | null = null;
let crashRestartAttempts = 0;
let mlServiceReadyAt = 0;
let shuttingDown = false;
let resumeTimer: ReturnType<typeof setInterval> | null = null;
let resuming: { scope: typeof cameraGenerations; operation: Promise<void> } | null = null;

setAuthSessionIdentityChangeListener(() => changeEnterpriseContext(null));

const countingPowerGuard = createCountingPowerGuard(async () => {
  if (!isMlServiceRunning()) return false;
  const response = await fetch(`${mlServiceUrl()}/cameras/runtime`, {
    cache: "no-store",
    headers: mlServiceHeaders(),
    signal: AbortSignal.timeout(2500),
  });
  if (!response.ok) return false;
  const runtime = (await response.json()) as { active_camera_count?: number; pending_camera_ids?: unknown[] };
  return (runtime.active_camera_count ?? 0) > 0 || (runtime.pending_camera_ids?.length ?? 0) > 0;
});

function notifyStatusChange() {
  statusChangeListener();
}

export function setMlServiceStatusChangeListener(listener: () => void) {
  statusChangeListener = listener;
}

function getMlServiceDir() {
  return path.join(app.isPackaged ? process.resourcesPath : process.env.APP_ROOT, "ml-service");
}

export function startMlService() {
  return lifecycleOperations.run(startMlServiceUnlocked);
}

async function startMlServiceUnlocked() {
  if (isMlServiceRunning()) {
    return;
  }

  const serviceDir = getMlServiceDir();
  if (!existsSync(serviceDir)) {
    mlServiceError = `ML service directory was not found at ${serviceDir}.`;
    return;
  }

  // A fallback port lasts only as long as its service: every start tries the usual port first.
  mlServicePort = preferredPort;
  const usualPort = await claimPreferredPort();
  if (usualPort === "attached" || usualPort === "blocked") return;

  const diagnostic = createMlDiagnosticLog(path.join(app.getPath("userData"), "logs"));
  for (let attempt = 0; attempt < ML_SERVICE_PORT_ATTEMPTS; attempt += 1) {
    const previousPort = mlServicePort;
    let choice: Awaited<ReturnType<typeof chooseMlServicePort>>;
    try {
      choice = await chooseMlServicePort({
        attempt,
        preferred: preferredPort,
        preferredUsable: usualPort === "free",
        isAvailable: isLoopbackPortAvailable,
        findFree: findFreeLoopbackPort,
      });
    } catch (error) {
      mlServiceError = `The local ML service could not find a free local port: ${error instanceof Error ? error.message : String(error)}`;
      diagnostic.write(mlServiceError);
      notifyStatusChange();
      return;
    }
    if (choice.fallback) {
      diagnostic.write(
        attempt === 0
          ? `Port ${previousPort} is not available on this computer. Starting the ML service on free port ${choice.port}.`
          : `Port ${previousPort} was taken before the ML service could open it. Trying free port ${choice.port}.`,
      );
    }
    mlServicePort = choice.port;
    if ((await launchMlService(serviceDir, diagnostic)) !== "port-unavailable") return;
  }

  mlServiceError = `The local ML service could not open a local port after ${ML_SERVICE_PORT_ATTEMPTS} attempts. Details: ${diagnostic.file}`;
  diagnostic.write(mlServiceError);
  notifyStatusChange();
  scheduleCrashRestart(diagnostic.write);
}

/**
 * Looks at whatever answers on the usual port before a launch: attaches to a compatible service,
 * clears a leftover TANAW service, and reports a port held by another program so the launch can
 * use a free one. "blocked" means a TANAW service that could not be stopped still holds it; a
 * second service would share its local database, so the start reports an error instead.
 */
async function claimPreferredPort(): Promise<"attached" | "blocked" | "free" | "occupied"> {
  const existingService = await probeMlServiceCompatibility();
  if (existingService.compatible) {
    replaceServiceScope();
    mlServiceConnectedExternally = true;
    mlServiceError = null;
    startRecoveryTimers();
    reportLiveEvents.reconnectAfterServiceRestart();
    notifyStatusChange();
    return "attached";
  }
  if (!existingService.reachable) return "free";

  const listenerPid = await findMlServiceListenerPid();
  if (!listenerPid || !(await isLocalMlServiceProcess(listenerPid))) {
    console.info(`[tanaw-ml] Port ${mlServicePort} is used by another program. The ML service will use a free port.`);
    return "occupied";
  }
  console.info(`[tanaw-ml] Replacing incompatible local ML service process ${listenerPid}.`);
  await terminateProcessId(listenerPid, 3000);
  if ((await findMlServiceListenerPid()) !== null) {
    mlServiceError = `The incompatible local ML service on port ${mlServicePort} could not be stopped.`;
    notifyStatusChange();
    return "blocked";
  }
  return "free";
}

/**
 * Starts one service process on mlServicePort and waits until it is ready. "port-unavailable"
 * means it exited because it could not open the port, and nothing has been reported yet: the
 * caller retries on another port. Any other exit during startup is reported as a crash.
 */
async function launchMlService(serviceDir: string, diagnostic: ReturnType<typeof createMlDiagnosticLog>): Promise<"started" | "failed" | "port-unavailable"> {
  const { command, args } = getMlServiceCommand({ isPackaged: app.isPackaged, serviceDir });
  diagnostic.write(`Starting ML service: desktop=${app.getVersion()} platform=${process.platform} arch=${process.arch} port=${mlServicePort} runtime=${command}`);
  mlServiceError = null;
  mlServiceConnectedExternally = false;

  const child = spawn(command, args, {
    cwd: serviceDir,
    env: {
      ...process.env,
      PYTHONUNBUFFERED: "1",
      PYTHONUTF8: "1",
      PYTHONIOENCODING: "utf-8",
      TANAW_APP_DATA_DIR: app.getPath("userData"),
      TANAW_ML_SERVICE_HOST: process.env["TANAW_ML_SERVICE_HOST"] ?? ML_SERVICE_HOST,
      TANAW_ML_MODEL_DIR: path.join(serviceDir, "models"),
      TANAW_ML_SERVICE_PORT: String(mlServicePort),
      TANAW_ML_SERVICE_TOKEN: mlServiceAccessToken,
      // The service stops itself when this process ends, so a crash, a killed test run or Ctrl+C on
      // npm run dev never leaves it holding the port and the local database.
      TANAW_PARENT_PID: String(process.pid),
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  replaceServiceScope();
  mlServiceProcess = child;
  startRecoveryTimers();
  notifyStatusChange();

  // Until the service is ready, its exit is reported by this launch rather than by the exit handler.
  const launch: { active: boolean; portUnavailable: boolean; exit: string | null } = { active: true, portUnavailable: false, exit: null };
  const watchForBindFailure = (message: string) => {
    if (launch.active && isPortBindFailure(message)) launch.portUnavailable = true;
  };
  const stdout = createMlDiagnosticOutput((message) => {
    watchForBindFailure(message);
    diagnostic.write(message);
    console.info(`[tanaw-ml] ${message}`);
  });
  const stderr = createMlDiagnosticOutput((message) => {
    watchForBindFailure(message);
    diagnostic.write(message);
    console[classifyMlServiceStderr(message)](`[tanaw-ml] ${message}`);
  });
  child.stdout?.on("data", stdout.push);
  child.stderr?.on("data", stderr.push);
  const outputClosed = new Promise<void>((resolve) => {
    child.on("close", () => {
      stdout.flush();
      stderr.flush();
      resolve();
    });
  });

  child.on("error", (error) => {
    if (mlServiceProcess !== child) {
      return;
    }

    mlServiceError = error.message;
    diagnostic.write(`ML service launch failed: ${error.message}`);
    replaceServiceScope();
    mlServiceProcess = null;
    mlServiceConnectedExternally = false;
    notifyStatusChange();
  });

  child.on("exit", (code, signal) => {
    if (mlServiceProcess !== child) {
      return;
    }

    const exit = code === null ? `signal ${signal ?? "unknown"}` : `code ${code} (0x${(code >>> 0).toString(16)})`;
    const message = `ML service exited with ${exit}. Details: ${diagnostic.file}`;
    diagnostic.write(message);
    replaceServiceScope();
    mlServiceProcess = null;
    mlServiceConnectedExternally = false;
    void countingPowerGuard.refresh();
    if (launch.active) {
      launch.exit = message;
      return;
    }
    mlServiceError = message;
    notifyStatusChange();
    // An intentional stop clears mlServiceProcess first, so reaching here means a crash.
    scheduleCrashRestart(diagnostic.write);
  });

  const ready = await waitForCompatibleMlService(ML_SERVICE_STARTUP_TIMEOUT_MS, () => mlServiceProcess === child);
  if (ready) {
    launch.active = false;
    diagnostic.write("ML service is ready.");
    mlServiceReadyAt = Date.now();
    reportLiveEvents.reconnectAfterServiceRestart();
    return "started";
  }
  if (mlServiceProcess === child) {
    launch.active = false;
    mlServiceError = "The local ML service started but did not expose the required camera runtime API.";
    diagnostic.write(mlServiceError);
    notifyStatusChange();
    return "started";
  }

  const startupExit = launch.exit;
  if (startupExit === null) {
    // The launch itself failed; the error handler has already reported it.
    launch.active = false;
    return "failed";
  }
  // The bind error can still be in the output pipes when the exit event arrives.
  if (!launch.portUnavailable) await Promise.race([outputClosed, new Promise((resolve) => setTimeout(resolve, 500))]);
  launch.active = false;
  if (launch.portUnavailable) return "port-unavailable";
  // A process launch/crash error is more useful than a generic timeout.
  mlServiceError = startupExit;
  notifyStatusChange();
  scheduleCrashRestart(diagnostic.write);
  return "failed";
}

function changeEnterpriseContext(enterpriseId: string | null) {
  contextGeneration += 1;
  requestedEnterpriseId = enterpriseId;
  lastEnterpriseContext = null;
  invalidateCameraScope();
  return contextGeneration;
}

function replaceServiceScope() {
  serviceEnterpriseId = null;
  cameraCommands = new CameraCommandQueue();
  invalidateCameraScope();
}

function invalidateCameraScope() {
  // The map identity fences every ticket from the former account or process.
  cameraGenerations = new Map();
  boundEnterpriseContext = null;
  cancelEnterpriseRebind();
}

function cancelEnterpriseRebind() {
  if (pendingRebind?.timer) clearTimeout(pendingRebind.timer);
  pendingRebind = null;
}

function advanceCameraGeneration(cameraId: string) {
  cameraGenerations.set(cameraId, (cameraGenerations.get(cameraId) ?? 0) + 1);
}

function startRecoveryTimers() {
  countingPowerGuard.start();
  resumeTimer ??= setInterval(() => {
    if (pendingRebind) void attemptEnterpriseRebind(pendingRebind);
    else void resumeCounting();
  }, COUNTING_RESUME_INTERVAL_MS);
}

/** Recover the cameras the operator left counting, using the saved profiles in this service. */
export function resumeCounting() {
  const scope = cameraGenerations;
  const enterpriseId = boundEnterpriseContext?.id;
  if (!enterpriseId || shuttingDown || !isMlServiceRunning()) return Promise.resolve();
  if (resuming?.scope === scope) return resuming.operation;

  const operation = resumeCountingNow(enterpriseId, scope).finally(() => {
    if (resuming?.operation === operation) resuming = null;
  });
  resuming = { scope, operation };
  return operation;
}

async function resumeCountingNow(enterpriseId: string, scope: typeof cameraGenerations) {
  const commands = cameraCommands;
  const candidates = listCountingIntents(enterpriseId)
    .map((intent) => ({ intent, stillIdle: commands.observeIdleCamera(intent.cameraId), generation: scope.get(intent.cameraId) }))
    .filter(({ stillIdle }) => stillIdle !== null);
  if (!candidates.length) return;

  try {
    const [runtime, profiles] = await Promise.all([getMlServiceJson("/cameras/runtime"), getMlServiceJson("/cameras")]);
    if (!hasCompatibleCameraRuntime(runtime) || !Array.isArray(profiles)) return;
    const states = runtime as MlCameraStates;
    if (states.enterprise_id !== enterpriseId) return;
    const configured = new Map((profiles as Camera[]).map((profile) => [String(profile.id), profile]));
    const counting = new Set([
      ...states.cameras.filter((camera) => camera.counts?.running).map((camera) => String(camera.camera_id)),
      ...states.pending_camera_ids.map(String),
    ]);
    for (const { intent, stillIdle, generation } of candidates) {
      if (scope !== cameraGenerations || shuttingDown) return;
      if (!stillIdle?.() || scope.get(intent.cameraId) !== generation) continue;
      const profile = configured.get(intent.cameraId);
      if (!profile) {
        advanceCameraGeneration(intent.cameraId);
        forgetCountingCamera(enterpriseId, intent.cameraId);
      } else if (!counting.has(intent.cameraId)) {
        try {
          await commands.run(intent.cameraId, async () => {
            if (scope !== cameraGenerations || scope.get(intent.cameraId) !== generation || shuttingDown) return;
            await sendCameraWithCredentials(intent.scope, intent.cameraId, "start", buildCameraStartPayload(profile, intent.overrides));
            if (scope === cameraGenerations && scope.get(intent.cameraId) === generation) void countingPowerGuard.refresh();
          });
        } catch (error) {
          console.warn(`[tanaw-ml] Camera ${intent.cameraId} could not resume counting; retrying later.`, error);
        }
      }
    }
  } catch (error) {
    console.warn("[tanaw-ml] Camera counting could not be resumed; retrying later.", error);
  }
}

async function getMlServiceJson(pathname: string): Promise<unknown> {
  const response = await fetch(`${mlServiceUrl()}${pathname}`, { cache: "no-store", headers: mlServiceHeaders(), signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`ML service request ${pathname} failed (${response.status}).`);
  return response.json() as Promise<unknown>;
}

function scheduleCrashRestart(log: (message: string) => void) {
  if (shuttingDown || crashRestartTimer) return;
  if (mlServiceReadyAt && Date.now() - mlServiceReadyAt >= ML_SERVICE_STABLE_RUN_MS) crashRestartAttempts = 0;
  const delay = ML_SERVICE_CRASH_RESTART_DELAYS_MS[Math.min(crashRestartAttempts, ML_SERVICE_CRASH_RESTART_DELAYS_MS.length - 1)];
  crashRestartAttempts += 1;
  log(`Restarting the ML service in ${Math.round(delay / 1000)} seconds.`);
  crashRestartTimer = setTimeout(() => {
    crashRestartTimer = null;
    void lifecycleOperations
      .run(async () => {
        if (shuttingDown || isMlServiceRunning()) return;
        await startMlServiceUnlocked();
        void rebindEnterpriseContext();
      })
      .catch((error: unknown) => recordMlServiceError(error));
  }, delay);
}

/** Bind a freshly started service to the signed-in enterprise again. */
async function rebindEnterpriseContext() {
  if (!lastEnterpriseContext || boundEnterpriseContext || !isMlServiceRunning() || shuttingDown) return;
  pendingRebind ??= { context: lastEnterpriseContext, commands: cameraCommands, attempts: 0, running: false, timer: null };
  await attemptEnterpriseRebind(pendingRebind);
}

async function attemptEnterpriseRebind(rebind: EnterpriseRebind) {
  if (pendingRebind !== rebind || rebind.running || rebind.timer) return;
  rebind.running = true;
  try {
    const { compatible } = await probeMlServiceCompatibility();
    if (pendingRebind !== rebind) return;
    if (compatible) {
      await rebind.commands.runForAll(async () => {
        if (pendingRebind !== rebind) return;
        const response = await sendMlServiceJsonRequest(rebind.context.request);
        if (pendingRebind !== rebind) return;
        if (response.ok) finishEnterpriseBind(rebind.context);
        else mlServiceError = `The restarted ML service could not reopen this establishment (${response.status}).`;
      });
    }
  } catch (error) {
    if (pendingRebind === rebind) {
      mlServiceError = error instanceof Error ? error.message : "The restarted ML service could not reopen this establishment.";
    }
  } finally {
    rebind.running = false;
  }

  if (pendingRebind !== rebind) return;
  const delay = ENTERPRISE_REBIND_DELAYS_MS[rebind.attempts];
  rebind.attempts += 1;
  if (delay !== undefined) {
    rebind.timer = setTimeout(() => {
      rebind.timer = null;
      void attemptEnterpriseRebind(rebind);
    }, delay);
  }
  notifyStatusChange();
}

function finishEnterpriseBind(context: EnterpriseContext) {
  lastEnterpriseContext = boundEnterpriseContext = context;
  serviceEnterpriseId = context.id;
  cancelEnterpriseRebind();
  mlServiceError = null;
  reportLiveEvents.reconnectAfterServiceRestart();
  notifyStatusChange();
  const scope = cameraGenerations;
  setTimeout(() => {
    if (scope === cameraGenerations) void resumeCounting();
  }, 0);
}

async function stopMlService(waitMs = 0) {
  replaceServiceScope();
  mlServiceConnectedExternally = false;
  if (!mlServiceProcess) {
    notifyStatusChange();
    return;
  }

  const serviceProcess = mlServiceProcess;
  mlServiceProcess = null;
  const servicePid = serviceProcess.pid;

  if (process.platform === "win32" && servicePid) {
    await terminateProcessId(servicePid, Math.max(waitMs, 1500));
  } else {
    serviceProcess.kill();

    if (waitMs > 0) {
      const exited = await waitForProcessExit(serviceProcess, waitMs);
      if (!exited) {
        serviceProcess.kill("SIGKILL");
        await waitForProcessExit(serviceProcess, 1500);
      }
    }
  }

  notifyStatusChange();
}

export function isMlServiceRunning() {
  return Boolean(mlServiceProcess) || mlServiceConnectedExternally;
}

export async function getMlServiceStatusPayload() {
  // A slow first launch can become healthy after the initial deadline. Clear
  // the startup error only after checking the actual authenticated API.
  const error = mlServiceError;
  const scope = cameraGenerations;
  if (error && !pendingRebind && isMlServiceRunning() && (await probeMlServiceCompatibility()).compatible && scope === cameraGenerations && error === mlServiceError && !pendingRebind) {
    mlServiceError = null;
    reportLiveEvents.reconnectAfterServiceRestart();
    notifyStatusChange();
  }
  return {
    baseUrl: mlServiceUrl(),
    desktopBuild,
    desktopVersion: app.getVersion(),
    error: mlServiceError,
    packaged: app.isPackaged,
    pid: mlServiceProcess?.pid ?? (mlServiceConnectedExternally ? await attachedMlServicePid() : null),
    running: isMlServiceRunning(),
  };
}

export async function proxyMlServiceJsonRequest(requestInput: unknown) {
  const request = validateMlServiceRequest(requestInput, mlServiceUrl());
  const { pathname } = request.url;
  if (request.method === "POST") {
    if (pathname === "/context/enterprise") return bindEnterpriseContext(request);
    if (pathname === "/cameras/stop") return requestStopAll(request);
    const stopped = /^\/camera\/(\d+)\/stop$/.exec(pathname);
    if (stopped) return requestCameraStop(String(Number(stopped[1])), request);
    if (pathname === "/camera/start") {
      const id = requestBody(request)?.camera_id;
      const cameraId = typeof id === "number" || typeof id === "string" ? Number(id) : Number.NaN;
      if (Number.isSafeInteger(cameraId) && cameraId > 0) return enqueueCameraRequest(request, String(cameraId));
    }
    if (pathname === "/cameras/performance-profile") {
      const settings = requestBody(request);
      return enqueueCameraRequest(request, null, (enterpriseId) => {
        if (settings) updateCountingPerformance(enterpriseId, settings);
      });
    }
  }
  if (request.method === "PUT" && pathname === "/cameras") return replaceCameraProfiles(request);
  const edited = /^\/camera\/(\d+)\/counting-config$/.exec(pathname);
  if (request.method === "PATCH" && edited) return enqueueCameraRequest(request, String(Number(edited[1])));
  return sendMlServiceJsonRequest(request);
}

function bindEnterpriseContext(request: ValidatedMlServiceRequest) {
  const id = requestBody(request)?.enterprise_id;
  const context = { id: typeof id === "string" ? id.trim() : null, request };
  const current = boundEnterpriseContext ?? lastEnterpriseContext;
  const sameEnterprise = context.id === current?.id || (!current && context.id !== null && context.id === requestedEnterpriseId);
  const generation = sameEnterprise ? contextGeneration : changeEnterpriseContext(context.id);
  // The first sign-in may arrive before the native service is ready.
  return lifecycleOperations.run(async () => {
    if (generation !== contextGeneration || shuttingDown) return serviceUnavailable();
    await startMlServiceUnlocked();
    const status = await getMlServiceStatusPayload();
    const commands = cameraCommands;
    if (!status.running || (status.error && !(sameEnterprise && pendingRebind && (await probeMlServiceCompatibility()).compatible))) {
      return serviceUnavailable(status.error ?? "The local ML service could not start.");
    }

    return commands.runForAll(async () => {
      const isCurrent = () => generation === contextGeneration && commands === cameraCommands;
      if (!isCurrent()) return serviceUnavailable();
      const response = await sendMlServiceJsonRequest(request);
      if (response.ok && isCurrent()) finishEnterpriseBind(context);
      return response;
    });
  });
}

function serviceUnavailable(message = "The local ML service context changed. Wait for it to reconnect and retry.") {
  return {
    body: JSON.stringify({ code: "service_unavailable", message }),
    ok: false,
    status: 503,
    statusText: "Service Unavailable",
  };
}

function requestCameraStop(cameraId: string, request: ValidatedMlServiceRequest) {
  advanceCameraGeneration(cameraId);
  const enterpriseId = lastEnterpriseContext?.id;
  if (enterpriseId) forgetCountingCamera(enterpriseId, cameraId);
  return enqueueCameraRequest(request, cameraId).finally(() => void countingPowerGuard.refresh());
}

function requestStopAll(request: ValidatedMlServiceRequest) {
  const enterpriseId = lastEnterpriseContext?.id ?? serviceEnterpriseId;
  for (const cameraId of cameraCommands.cameraIds()) advanceCameraGeneration(cameraId);
  if (enterpriseId) {
    for (const { cameraId } of listCountingIntents(enterpriseId)) advanceCameraGeneration(cameraId);
    forgetAllCounting(enterpriseId);
  }
  return enqueueCameraRequest(request, null, (boundId) => {
    // A bind ahead of this command may have changed which cameras Stop All reached.
    if (boundId !== enterpriseId) forgetAllCounting(boundId);
  }).finally(() => void countingPowerGuard.refresh());
}

function replaceCameraProfiles(request: ValidatedMlServiceRequest) {
  const scope = cameraGenerations;
  const requestedProfiles = requestBody(request)?.cameras;
  const enterpriseId = lastEnterpriseContext?.id;
  if (Array.isArray(requestedProfiles)) {
    const retained = new Set(requestedProfiles.map((profile) => String(profile?.id)));
    const known = new Set(cameraCommands.cameraIds());
    if (enterpriseId) for (const { cameraId } of listCountingIntents(enterpriseId)) known.add(cameraId);
    for (const cameraId of known) {
      if (!retained.has(cameraId)) advanceCameraGeneration(cameraId);
    }
  }
  const generations = new Map(scope);
  return enqueueCameraRequest(request, null, (enterpriseId, body) => {
    let profiles: unknown;
    try {
      profiles = JSON.parse(body);
    } catch {
      return;
    }
    if (!Array.isArray(profiles)) return;
    const retained = new Set(profiles.map((profile) => String(profile?.id)));
    for (const { cameraId } of listCountingIntents(enterpriseId)) {
      if (!retained.has(cameraId) && generations.get(cameraId) === scope.get(cameraId)) forgetCountingCamera(enterpriseId, cameraId);
    }
  });
}

function enqueueCameraRequest(request: ValidatedMlServiceRequest, cameraId: string | null, onSuccess?: (enterpriseId: string, body: string) => void) {
  const scope = cameraGenerations;
  const operation = async () => {
    const enterpriseId = boundEnterpriseContext?.id;
    if (scope !== cameraGenerations || !isMlServiceRunning() || (!enterpriseId && request.url.pathname !== "/cameras/stop")) {
      return serviceUnavailable();
    }
    const response = await sendMlServiceJsonRequest(request);
    if (response.ok && enterpriseId && scope === cameraGenerations) onSuccess?.(enterpriseId, response.body);
    return response;
  };
  return cameraId === null ? cameraCommands.runForAll(operation) : cameraCommands.run(cameraId, operation);
}

function requestBody(request: ValidatedMlServiceRequest) {
  try {
    const body: unknown = JSON.parse(request.body ?? "null");
    return isObjectRecord(body) ? body : null;
  } catch {
    return null;
  }
}

async function sendMlServiceJsonRequest({ body, method, timeoutMs, url }: ValidatedMlServiceRequest) {
  // Queued and replayed requests (the establishment binding after a restart) were validated
  // earlier, possibly while the service ran on another port: send them to the current one.
  const target = new URL(mlServiceUrl());
  target.pathname = url.pathname;
  target.search = url.search;
  const response = await fetch(target, {
    body,
    cache: "no-store",
    headers: mlServiceHeaders(body ? { "Content-Type": "application/json" } : undefined),
    method,
    signal: AbortSignal.timeout(timeoutMs),
  });
  return {
    body: await response.text(),
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
  };
}

export function subscribeToMlReportLiveEvents(sender: Parameters<MlReportLiveEventStream["subscribe"]>[0]) {
  reportLiveEvents.subscribe(sender);
}

export function unsubscribeFromMlReportLiveEvents(sender: Parameters<MlReportLiveEventStream["unsubscribe"]>[0]) {
  reportLiveEvents.unsubscribe(sender);
}

export async function proxyMlServiceStream(request: Request) {
  const source = new URL(request.url);
  const match = /^\/camera\/(\d+)\/stream$/.exec(source.pathname);
  if (!match) return new Response("Not found", { status: 404 });
  const upstream = new URL(`/camera/${match[1]}/stream`, mlServiceUrl());
  upstream.search = source.search;
  const response = await fetch(upstream, {
    cache: "no-store",
    headers: mlServiceHeaders(),
    signal: request.signal,
  });
  if (response.ok && response.headers.get("X-TANAW-Stream-Frames") !== "live-only") {
    await response.body?.cancel();
    return new Response("Incompatible camera stream. Update or restart the TANAW ML service.", { status: 502 });
  }
  return new Response(response.body, {
    headers: response.headers,
    status: response.status,
    statusText: response.statusText,
  });
}

function getDesktopBuildFingerprint() {
  try {
    return statSync(fileURLToPath(import.meta.url)).mtime.toISOString();
  } catch {
    return "unknown";
  }
}

async function probeMlServiceCompatibility(timeoutMs = 1200) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const healthResponse = await fetch(`${mlServiceUrl()}/health`, {
      cache: "no-store",
      headers: mlServiceHeaders(),
      method: "GET",
      signal: controller.signal,
    });
    if (!healthResponse.ok) return { compatible: false, reachable: true };
    const health = (await healthResponse.json()) as unknown;
    if (!hasCompatibleMlHealth(health)) {
      return { compatible: false, reachable: true };
    }

    const runtimeResponse = await fetch(`${mlServiceUrl()}/cameras/runtime`, {
      cache: "no-store",
      headers: mlServiceHeaders(),
      method: "GET",
      signal: controller.signal,
    });
    if (!runtimeResponse.ok) return { compatible: false, reachable: true };
    const runtime = (await runtimeResponse.json()) as unknown;
    const compatible = hasCompatibleCameraRuntime(runtime);
    return { compatible, reachable: true };
  } catch {
    return { compatible: false, reachable: false };
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForCompatibleMlService(timeoutMs: number, isCurrentProcess: () => boolean) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isCurrentProcess()) return false;
    if ((await probeMlServiceCompatibility()).compatible && isCurrentProcess()) {
      mlServiceError = null;
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

/** An operator's Stop Monitoring: stop every camera and cancel automatic recovery. */
export async function stopCameraProcessingFromTray() {
  await stopAllCameraProcessing(true);
}

/** Quitting uses the same barrier while preserving the intent for the next launch. */
async function stopAllCameraProcessing(operatorStop = false) {
  const scope = cameraGenerations;
  const request = { url: new URL("/cameras/stop", mlServiceUrl()), method: "POST", timeoutMs: 2500 };
  try {
    const response = await (operatorStop ? requestStopAll(request) : enqueueCameraRequest(request, null));
    if (scope === cameraGenerations && response.ok && !pendingRebind) mlServiceError = null;
  } catch (error) {
    if (scope === cameraGenerations) mlServiceError = error instanceof Error ? error.message : "Unable to stop camera processing.";
  } finally {
    if (scope === cameraGenerations) notifyStatusChange();
    if (!operatorStop) void countingPowerGuard.refresh();
  }
}

export async function requestCameraWithCredentials(scopeInput: unknown, cameraIdInput: unknown, operationInput: unknown, payloadInput: unknown) {
  const cameraId = normalizeCameraCredentialId(cameraIdInput);
  const operation = operationInput === "test" || operationInput === "start" ? operationInput : null;
  if (!operation || !isObjectRecord(payloadInput)) throw new Error("Unsupported secure camera request.");
  if (operation === "test") return sendCameraWithCredentials(scopeInput, cameraId, operation, payloadInput);

  const scope = cameraGenerations;
  const generation = scope.get(cameraId);
  return cameraCommands.run(cameraId, async () => {
    const enterpriseId = boundEnterpriseContext?.id;
    if (scope !== cameraGenerations || !enterpriseId || shuttingDown) throw new Error("The local ML service context changed. Wait for it to reconnect and retry.");
    const response = await sendCameraWithCredentials(scopeInput, cameraId, operation, payloadInput);
    if (scope === cameraGenerations && scope.get(cameraId) === generation) {
      rememberCountingStart(enterpriseId, String(scopeInput), cameraId, payloadInput);
      void countingPowerGuard.refresh();
    }
    return response;
  });
}

async function sendCameraWithCredentials(scopeInput: unknown, cameraId: string, operation: "test" | "start", payloadInput: Record<string, unknown>) {
  const stored = getCameraCredential(scopeInput, cameraId);
  // Test replacements in memory; starting a camera always uses saved credentials.
  const credentials = resolveCameraRequestCredential(operation, payloadInput, stored ?? undefined);
  if (!credentials?.username) {
    throw new Error("Enter the camera username.");
  }
  if (!credentials?.password) {
    throw new Error("Enter the camera password.");
  }

  const payload = { ...payloadInput, camera_id: Number(cameraId), username: credentials.username, password: credentials.password };
  const response = await fetch(`${mlServiceUrl()}/camera/${operation}`, {
    body: JSON.stringify(payload),
    headers: mlServiceHeaders({ "Content-Type": "application/json" }),
    method: "POST",
    // A connection test may try several stream addresses for the camera brand.
    signal: AbortSignal.timeout(operation === "start" ? 30_000 : 45_000),
  });
  if (!response.ok) {
    throw new Error(`Camera ${operation} request failed (${response.status}).`);
  }
  return response.json() as Promise<unknown>;
}

function mlServiceHeaders(initial?: Record<string, string>) {
  return { ...initial, "X-TANAW-ML-Token": mlServiceAccessToken };
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export async function restartMlService() {
  return lifecycleOperations.run(restartMlServiceUnlocked);
}

async function restartMlServiceUnlocked() {
  if (crashRestartTimer) clearTimeout(crashRestartTimer);
  crashRestartTimer = null;
  if (mlServiceConnectedExternally && !mlServiceProcess) {
    await stopExternalMlService(3000);
  } else {
    await stopMlService(3000);
  }

  await startMlServiceUnlocked();
  // Without this the new process knows no establishment: counting and reports stay closed.
  await rebindEnterpriseContext();
}

async function stopExternalMlService(waitMs = 0) {
  replaceServiceScope();
  mlServiceConnectedExternally = false;
  const pid = await findMlServiceListenerPid();

  if (!pid) {
    notifyStatusChange();
    return;
  }

  if (!(await isLocalMlServiceProcess(pid))) {
    mlServiceError = `A service is already listening on port ${mlServicePort}, but it was not started from this TANAW workspace.`;
    notifyStatusChange();
    return;
  }

  await terminateProcessId(pid, waitMs);
  notifyStatusChange();
}

/** How long the status payload reuses the attached service's process id before looking it up again. */
export const ATTACHED_SERVICE_PID_TTL_MS = 60_000;
let attachedPidLookup: { at: number; pid: Promise<number | null> } | null = null;

/**
 * The process id shown for a service this app attached to rather than started. Looking it up starts
 * PowerShell on Windows, and the renderer reads the status every few seconds, so the answer is shared
 * by concurrent reads and kept for a minute; it only labels diagnostics.
 */
function attachedMlServicePid() {
  const now = Date.now();
  if (!attachedPidLookup || now - attachedPidLookup.at >= ATTACHED_SERVICE_PID_TTL_MS) {
    attachedPidLookup = { at: now, pid: findMlServiceListenerPid() };
  }
  return attachedPidLookup.pid;
}

async function findMlServiceListenerPid() {
  try {
    if (process.platform === "win32") {
      const script = buildWindowsListenerPidScript(mlServicePort);
      const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 3000, windowsHide: true });
      return parseProcessId(stdout);
    }

    const { stdout } = await execFileAsync("lsof", ["-nP", `-iTCP:${mlServicePort}`, "-sTCP:LISTEN", "-t"], { timeout: 3000 });
    return parseProcessId(stdout);
  } catch {
    return null;
  }
}

function parseProcessId(output: string) {
  const pid = Number(output.trim().split(/\s+/)[0]);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function isLocalMlServiceProcess(pid: number) {
  return isWorkspaceProcess(pid, getMlServiceDir(), getProcessInfo);
}

async function getProcessInfo(pid: number) {
  try {
    if (process.platform === "win32") {
      const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", buildWindowsProcessInfoScript(pid)], { timeout: 3000, windowsHide: true });
      return parseProcessInfo(stdout, process.platform);
    }

    const { stdout } = await execFileAsync("ps", ["-p", String(pid), "-o", "ppid=,command="], { timeout: 3000 });
    return parseProcessInfo(stdout, process.platform);
  } catch {
    return null;
  }
}

async function terminateProcessId(pid: number, waitMs: number) {
  try {
    if (process.platform === "win32") {
      await execFileAsync("taskkill.exe", buildWindowsTerminateTreeArgs(pid), { timeout: Math.max(waitMs, 1500), windowsHide: true });
    } else {
      process.kill(pid);
    }
  } catch (error) {
    mlServiceError = error instanceof Error ? error.message : `Unable to stop ML service process ${pid}.`;
  }

  if (waitMs <= 0 || (await waitForMlServicePortRelease(waitMs))) {
    return;
  }

  try {
    if (process.platform === "win32") {
      const listenerPid = await findMlServiceListenerPid();
      if (listenerPid) {
        await execFileAsync("taskkill.exe", buildWindowsTerminateTreeArgs(listenerPid), { timeout: 1500, windowsHide: true });
      }
    } else {
      process.kill(pid, "SIGKILL");
    }
    await waitForMlServicePortRelease(1500);
  } catch (error) {
    mlServiceError = error instanceof Error ? error.message : `Unable to force stop ML service process ${pid}.`;
  }
}

async function waitForMlServicePortRelease(timeoutMs: number) {
  return waitForListenerRelease(findMlServiceListenerPid, timeoutMs);
}

function waitForProcessExit(process: ChildProcess, timeoutMs: number) {
  if (process.exitCode !== null || process.signalCode !== null) {
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    const timeout = setTimeout(() => {
      cleanup();
      resolve(false);
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timeout);
      process.off("exit", handleExit);
      process.off("error", handleError);
    };

    const handleExit = () => {
      cleanup();
      resolve(true);
    };

    const handleError = () => {
      cleanup();
      resolve(true);
    };

    process.once("exit", handleExit);
    process.once("error", handleError);
  });
}

export function getMlServiceSnapshot() {
  return { error: mlServiceError, running: isMlServiceRunning() };
}

export function recordMlServiceError(error: unknown) {
  mlServiceError = error instanceof Error ? error.message : String(error);
  notifyStatusChange();
}

export function shutdownMlService() {
  return lifecycleOperations.run(shutdownMlServiceUnlocked);
}

async function shutdownMlServiceUnlocked() {
  shuttingDown = true;
  cancelEnterpriseRebind();
  if (crashRestartTimer) clearTimeout(crashRestartTimer);
  crashRestartTimer = null;
  countingPowerGuard.dispose();
  if (resumeTimer) clearInterval(resumeTimer);
  resumeTimer = null;
  reportLiveEvents.dispose();
  if (isMlServiceRunning()) {
    // Quitting is not an operator's Stop: the cameras resume when TANAW starts again.
    await stopAllCameraProcessing();
  }
  if (shouldTerminateExternalService(mlServiceConnectedExternally, Boolean(mlServiceProcess))) {
    await stopExternalMlService(3000);
  } else {
    await stopMlService(3000);
  }
}

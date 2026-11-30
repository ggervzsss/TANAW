import type { AreaMetrics } from "../../open-space/types";
import type { EstablishmentHourly, EstablishmentLive, EstablishmentSummary } from "./establishment.types";
import type { EstablishmentReportPeriod } from "./establishment.types";
import type { Camera } from "../../../types/enterprise";
import { getMemoryCameraCredential } from "./camera-credentials";
import { devicePerformanceRuntime, readDevicePerformanceProfile, writeDevicePerformanceProfile, type DevicePerformanceProfile } from "../model/device-performance";
import { buildCameraStartPayload, toMlRoi, toMlTripwireLine } from "../../../shared/camera-start-request";
import { assertUniqueCameraIps, canonicalizeCameraIp } from "../utils/camera-ip-uniqueness";
import {
  MlServiceRequestError,
  type CameraTestResult,
  type LocalBackup,
  type LocalBackupPendingUpload,
  type LocalBackupPendingUploadRequest,
  type LocalBackupRestoreRequest,
  type LocalBackupRestoreResult,
  type LocalBackupRevisionRequest,
  type LocalBackupState,
  type LocalMetricsHistory,
  type LocalMetricsSummary,
  type LocalReportDraft,
  type LocalReportSubmission,
  type LocalReportSubmissionRecord,
  type LocalTelemetrySnapshot,
  type MlCameraStates,
  type MlCounts,
  type MlDetections,
  type MlEnterpriseContext,
  type MlHealth,
  type MlServiceErrorCode,
  type MlServiceStatus,
  type MlSession,
  type PendingLocalReportPage,
  type SamplePreparationRequest,
  type SamplePreparationResult,
  type TelemetryWatermark,
} from "./ml-service.types";

export * from "./ml-service.types";
export type { EstablishmentHourly, EstablishmentLive, EstablishmentSummary, DailyEstablishmentMetrics, HourlyEstablishmentActivity } from "./establishment.types";

export const DEFAULT_ML_SERVICE_BASE_URL = import.meta.env.VITE_ML_SERVICE_URL ?? "http://127.0.0.1:8765";

/** Camera settings or a report draft changed, so the server backup should be refreshed soon. */
export const LOCAL_DATA_CHANGED_EVENT = "tanaw:local-data-changed";

function notifyLocalDataChanged() {
  window.dispatchEvent(new Event(LOCAL_DATA_CHANGED_EVENT));
}

export const EMPTY_ML_COUNTS: MlCounts = {
  entry: 0,
  exit: 0,
  occupancy: 0,
  running: false,
  status: "stopped",
  started_at: null,
  error: null,
};

export const EMPTY_ML_DETECTIONS: MlDetections = {
  running: false,
  status: "stopped",
  error: null,
  frame_width: null,
  frame_height: null,
  tracks: [],
};

export async function getMlServiceStatus(): Promise<MlServiceStatus> {
  if (window.tanawMlService) {
    try {
      const status = await window.tanawMlService.getStatus();
      return status;
    } catch {
      return {
        baseUrl: DEFAULT_ML_SERVICE_BASE_URL,
        desktopBuild: "development",
        desktopVersion: "web",
        error: "Electron ML service bridge is unavailable.",
        packaged: false,
        pid: null,
        running: false,
      };
    }
  }

  return { baseUrl: DEFAULT_ML_SERVICE_BASE_URL, desktopBuild: "development", desktopVersion: "web", error: null, packaged: false, pid: null, running: false };
}

export async function restartMlService(): Promise<MlServiceStatus> {
  if (!window.tanawMlService) {
    return {
      baseUrl: DEFAULT_ML_SERVICE_BASE_URL,
      desktopBuild: "development",
      desktopVersion: "web",
      error: "Restart is only available inside Electron.",
      packaged: false,
      pid: null,
      running: false,
    };
  }

  const status = await window.tanawMlService.restart();
  return status;
}

export async function getMlHealth(baseUrl: string): Promise<MlHealth> {
  return requestJson<MlHealth>(`${baseUrl}/health`, { method: "GET" }, 2500);
}

export async function getMlSession(baseUrl: string): Promise<MlSession> {
  return requestJson<MlSession>(`${baseUrl}/session`, { method: "GET" }, 2500);
}

export async function getMlCameraStates(baseUrl: string): Promise<MlCameraStates> {
  return requestJson<MlCameraStates>(`${baseUrl}/cameras/runtime`, { method: "GET" }, 2500);
}

export async function getEstablishmentSummary(baseUrl: string, range: { start: string; end: string } | { period: string }): Promise<EstablishmentSummary> {
  const query = new URLSearchParams(range);
  return requestJson<EstablishmentSummary>(`${baseUrl}/metrics/establishment/summary?${query}`, { method: "GET" }, 10000);
}

/** Activity by local hour of day for midnight-bounded ranges of at most 31 days. */
export async function getEstablishmentHourly(baseUrl: string, range: { start: string; end: string }): Promise<EstablishmentHourly> {
  const query = new URLSearchParams(range);
  return requestJson<EstablishmentHourly>(`${baseUrl}/metrics/establishment/hourly?${query}`, { method: "GET" }, 10000);
}

export async function getEstablishmentLive(baseUrl: string): Promise<EstablishmentLive> {
  return requestJson<EstablishmentLive>(`${baseUrl}/metrics/establishment/live`, { method: "GET" }, 5000);
}

export async function getEstablishmentReportPeriods(baseUrl: string): Promise<EstablishmentReportPeriod[]> {
  return requestJson<EstablishmentReportPeriod[]>(`${baseUrl}/metrics/establishment/periods`, { method: "GET" }, 10000);
}

export async function setMlEnterpriseContext(baseUrl: string, enterpriseId: string, enterpriseName?: string | null): Promise<MlEnterpriseContext> {
  return requestJson<MlEnterpriseContext>(
    `${baseUrl}/context/enterprise`,
    {
      method: "POST",
      body: JSON.stringify({
        enterprise_id: enterpriseId,
        enterprise_name: enterpriseName || null,
      }),
    },
    10_000,
  );
}

/** Sets aside an establishment's local data that this version cannot open; refused for readable data. */
export async function resetUnreadableLocalData(baseUrl: string, enterpriseId: string): Promise<{ enterprise_id: string; set_aside_path: string }> {
  return requestJson<{ enterprise_id: string; set_aside_path: string }>(`${baseUrl}/context/enterprise/reset-local-data`, { method: "POST", body: JSON.stringify({ enterprise_id: enterpriseId }) }, 15_000);
}

export async function listLocalCameras(baseUrl: string): Promise<Camera[]> {
  return requestJson<Camera[]>(`${baseUrl}/cameras`, { method: "GET" }, 2500);
}

const cameraWriteQueues = new Map<string, Promise<unknown>>();

export async function replaceLocalCameras(baseUrl: string, cameras: Camera[]): Promise<Camera[]> {
  const canonicalCameras = cameras.map(canonicalizeCameraIp);
  assertUniqueCameraIps(canonicalCameras);

  const previousWrite = cameraWriteQueues.get(baseUrl) ?? Promise.resolve();
  const write = previousWrite
    .catch(() => undefined)
    .then(() =>
      requestJson<Camera[]>(
        `${baseUrl}/cameras`,
        {
          method: "PUT",
          body: JSON.stringify({ cameras: canonicalCameras }),
        },
        5000,
      ),
    );
  cameraWriteQueues.set(baseUrl, write);
  try {
    const saved = await write;
    notifyLocalDataChanged();
    return saved;
  } finally {
    if (cameraWriteQueues.get(baseUrl) === write) cameraWriteQueues.delete(baseUrl);
  }
}

export async function getLocalMetricsSummary(baseUrl: string, options: { includeSubmitted?: boolean } = {}): Promise<LocalMetricsSummary> {
  return requestJson<LocalMetricsSummary>(`${baseUrl}/metrics/summary${queryFromOptions(options)}`, { method: "GET" }, 2500);
}

export async function getLocalMetricsHistory(baseUrl: string, options: { includeSubmitted?: boolean } = {}): Promise<LocalMetricsHistory> {
  return requestJson<LocalMetricsHistory>(`${baseUrl}/metrics/history${queryFromOptions(options)}`, { method: "GET" }, 2500);
}

export async function recordLocalReportSubmission(
  baseUrl: string,
  payload: {
    metrics: { entries: number | null; exits: number | null; peakOccupancy: number | null; uniqueCount: number };
    requestId?: string;
    expectedSnapshotVersion?: string;
    notes: string;
    period: string;
    reportId: string;
    reportPayload: Record<string, unknown>;
  },
): Promise<LocalReportSubmission> {
  return requestJson<LocalReportSubmission>(
    `${baseUrl}/reports/local-submit`,
    {
      method: "POST",
      body: JSON.stringify({
        request_id: payload.requestId,
        expected_snapshot_version: payload.expectedSnapshotVersion,
        metrics: {
          entries: payload.metrics.entries,
          exits: payload.metrics.exits,
          peak_occupancy: payload.metrics.peakOccupancy,
          unique_count: payload.metrics.uniqueCount,
        },
        notes: payload.notes || null,
        payload: payload.reportPayload,
        period: payload.period,
        report_id: payload.reportId,
      }),
    },
    5000,
  );
}

export async function listLocalReportSubmissions(baseUrl: string, limit = 100): Promise<LocalReportSubmissionRecord[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  return requestJson<LocalReportSubmissionRecord[]>(`${baseUrl}/reports/local?${params.toString()}`, { method: "GET" }, 2500);
}

export async function listPendingLocalReportSubmissions(baseUrl: string, enterpriseId: string, limit: number, after: string | null): Promise<PendingLocalReportPage> {
  const query = new URLSearchParams({ enterprise_id: enterpriseId, limit: String(limit) });
  if (after !== null) query.set("after", after);
  return requestJson<PendingLocalReportPage>(`${baseUrl}/reports/local/pending?${query}`, { method: "GET" }, 2500);
}

function localReportSubmissionPath(reportId: string, submissionId: string) {
  return `/reports/local/${encodeURIComponent(reportId)}/submissions/${encodeURIComponent(submissionId)}`;
}

export async function getLocalReportSubmission(baseUrl: string, enterpriseId: string, reportId: string, submissionId: string): Promise<LocalReportSubmissionRecord | null> {
  const query = new URLSearchParams({ enterprise_id: enterpriseId });
  return requestJson<LocalReportSubmissionRecord | null>(`${baseUrl}${localReportSubmissionPath(reportId, submissionId)}?${query}`, { method: "GET" }, 2500);
}

export async function getLocalReportDraft(baseUrl: string, draftKey: string): Promise<LocalReportDraft | null> {
  return requestJson<LocalReportDraft | null>(`${baseUrl}/reports/drafts/${encodeURIComponent(draftKey)}`, { method: "GET" }, 2500);
}

export async function saveLocalReportDraft(baseUrl: string, draftKey: string, payload: { period: string; reportId: string | null; reportPayload: Record<string, unknown> }): Promise<LocalReportDraft> {
  const draft = await requestJson<LocalReportDraft>(
    `${baseUrl}/reports/drafts/${encodeURIComponent(draftKey)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        period: payload.period,
        report_id: payload.reportId,
        payload: payload.reportPayload,
      }),
    },
    2500,
  );
  notifyLocalDataChanged();
  return draft;
}

export async function deleteLocalReportDraft(baseUrl: string, draftKey: string): Promise<{ updated: number }> {
  const result = await requestJson<{ updated: number }>(`${baseUrl}/reports/drafts/${encodeURIComponent(draftKey)}`, { method: "DELETE" }, 2500);
  notifyLocalDataChanged();
  return result;
}

export async function markLocalReportSynced(baseUrl: string, enterpriseId: string, reportId: string, submissionId: string): Promise<{ updated: number }> {
  const query = new URLSearchParams({ enterprise_id: enterpriseId });
  return requestJson<{ updated: number }>(`${baseUrl}${localReportSubmissionPath(reportId, submissionId)}/synced?${query}`, { method: "POST" }, 2500);
}

/**
 * Marks a submission the backend refused, so the background upload stops retrying it. The
 * backend's reason, when it gave one, is kept so the person can see what to fix.
 */
export async function markLocalReportUploadRejected(baseUrl: string, enterpriseId: string, reportId: string, submissionId: string, reason?: string | null): Promise<{ updated: number }> {
  const query = new URLSearchParams({ enterprise_id: enterpriseId });
  return requestJson<{ updated: number }>(
    `${baseUrl}${localReportSubmissionPath(reportId, submissionId)}/upload-rejected?${query}`,
    { method: "POST", body: JSON.stringify({ reason: reason ?? null }) },
    2500,
  );
}

/**
 * Reopens a saved report TANAW refused, so the month can be fixed and sent again. The refused
 * report stays saved as history, and the month opens as a draft again. Nothing is sent until the
 * person sends the fixed report.
 */
export async function reopenLocalReportSubmission(baseUrl: string, reportId: string): Promise<LocalReportSubmissionRecord> {
  const record = await requestJson<LocalReportSubmissionRecord>(`${baseUrl}/reports/local/${encodeURIComponent(reportId)}/reopen`, { method: "POST" }, 5000);
  notifyLocalDataChanged();
  return record;
}

export async function purgeLocalReportRawEvents(baseUrl: string, enterpriseId: string, reportId: string): Promise<{ report_id: string; purged_events: number; raw_purged_at: string | null }> {
  const query = new URLSearchParams({ enterprise_id: enterpriseId });
  return requestJson<{ report_id: string; purged_events: number; raw_purged_at: string | null }>(`${baseUrl}/reports/local/${encodeURIComponent(reportId)}/purge-raw?${query}`, { method: "POST" }, 5000);
}

export async function getLocalTelemetrySnapshot(baseUrl: string, enterpriseId: string, start: string, end: string): Promise<LocalTelemetrySnapshot> {
  const query = new URLSearchParams({ enterprise_id: enterpriseId, start, end });
  return requestJson<LocalTelemetrySnapshot>(`${baseUrl}/metrics/telemetry-snapshot?${query}`, { method: "GET" }, 10_000);
}

export async function markLocalEventsSynced(baseUrl: string, watermark: TelemetryWatermark): Promise<{ updated: number }> {
  return requestJson<{ updated: number }>(`${baseUrl}/metrics/mark-synced`, { method: "POST", body: JSON.stringify(watermark) }, 2500);
}

/** Reads reporting aggregates and the doorway checkpoint from one ledger snapshot. */
export async function exportLocalBackup(baseUrl: string): Promise<LocalBackup> {
  return requestJson<LocalBackup>(`${baseUrl}/backup/local`, { method: "GET" }, 10_000);
}

export async function restoreLocalBackup(baseUrl: string, payload: LocalBackupRestoreRequest): Promise<LocalBackupRestoreResult> {
  return requestJson<LocalBackupRestoreResult>(`${baseUrl}/backup/local/ledger/restore`, { method: "POST", body: JSON.stringify(payload) }, 15_000);
}

export async function recordLocalBackupPendingUpload(baseUrl: string, payload: LocalBackupPendingUploadRequest): Promise<LocalBackupPendingUpload | null> {
  return requestJson<LocalBackupPendingUpload | null>(`${baseUrl}/backup/local/ledger/pending`, { method: "POST", body: JSON.stringify(payload) }, 10_000);
}

/** Records that local data is reconciled with a server backup revision; refused if the state moved on. */
export async function recordLocalBackupRevision(baseUrl: string, payload: LocalBackupRevisionRequest): Promise<LocalBackupState> {
  return requestJson<LocalBackupState>(`${baseUrl}/backup/local/ledger/revision`, { method: "POST", body: JSON.stringify(payload) }, 10_000);
}

export async function prepareLocalSampleCounts(baseUrl: string, payload: SamplePreparationRequest): Promise<SamplePreparationResult> {
  return requestJson<SamplePreparationResult>(
    `${baseUrl}/sample/prepare`,
    {
      method: "POST",
      body: JSON.stringify({
        enterprise_id: payload.enterpriseId,
        enterprise_name: payload.enterpriseName,
        entries: payload.entries,
        exits: payload.exits,
        unique_count: payload.uniqueCount,
        period: payload.period,
        report_id: payload.reportId,
      }),
    },
    15_000,
  );
}

export async function testCameraConnection(baseUrl: string, camera: Camera, credentialScope?: string, options: { draft?: boolean } = {}): Promise<CameraTestResult> {
  const credential = credentialScope ? getMemoryCameraCredential(credentialScope, camera.id) : undefined;
  const payload = {
    ...(options.draft ? { username: camera.username, password: camera.password } : {}),
    camera_id: camera.id,
    camera_name: camera.name,
    camera_host: camera.cameraHost || null,
    camera_brand: camera.cameraBrand ?? "tapo",
    stream_url: camera.rtsp,
  };
  if (credentialScope && window.tanawCameraCredentials) {
    return window.tanawCameraCredentials.request(camera.id, "test", payload) as Promise<CameraTestResult>;
  }
  return requestJson<CameraTestResult>(
    `${baseUrl}/camera/test`,
    {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        password: (options.draft ? camera.password || credential?.password : credential?.password ?? camera.password) ?? null,
        username: (options.draft ? camera.username : credential?.username ?? camera.username) ?? null,
      }),
    },
    // TANAW may try several stream addresses for the brand before one answers.
    45_000,
  );
}

export async function startCameraProcessing(baseUrl: string, camera: Camera, credentialScope?: string): Promise<{ message: string }> {
  const credential = credentialScope ? getMemoryCameraCredential(credentialScope, camera.id) : undefined;
  const payload = buildCameraStartPayload(camera, devicePerformanceRuntime(readDevicePerformanceProfile()));
  if (credentialScope && window.tanawCameraCredentials) {
    return window.tanawCameraCredentials.request(camera.id, "start", payload) as Promise<{ message: string }>;
  }
  return requestJson<{ message: string }>(
    `${baseUrl}/camera/start`,
    {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        password: credential?.password ?? camera.password ?? null,
        username: credential?.username ?? camera.username ?? null,
      }),
    },
    30_000,
  );
}

export async function updateCameraCountingConfig(
  baseUrl: string,
  camera: Camera,
  options: { requireActiveWorker: boolean },
): Promise<{
  camera_id: number;
  persisted: boolean;
  worker_applied: boolean;
  session_id: number | null;
  raw_frame_id: number | null;
  stream_frame_id: number | null;
}> {
  return requestJson(
    `${baseUrl}/camera/${camera.id}/counting-config`,
    {
      method: "PATCH",
      body: JSON.stringify({
        entry_line: toMlTripwireLine(camera.config.tripwires.entry),
        exit_line: toMlTripwireLine(camera.config.tripwires.exit),
        require_active_worker: options.requireActiveWorker,
        reverse_direction: camera.config.reverse,
        roi: toMlRoi(camera.config.roi),
        tripwire_position: camera.config.tripwire / 100,
      }),
    },
    5000,
  );
}

export async function stopCameraProcessing(baseUrl: string, cameraId: number): Promise<{ message: string }> {
  return requestJson<{ message: string }>(`${baseUrl}/camera/${cameraId}/stop`, { method: "POST" }, 5000);
}

/** Saves this computer's profile and restarts running cameras with it; returns how many restarted. */
export async function applyDevicePerformanceProfile(baseUrl: string, profile: DevicePerformanceProfile): Promise<number> {
  writeDevicePerformanceProfile(profile);
  const result = await requestJson<{ restarted_count: number }>(
    `${baseUrl}/cameras/performance-profile`,
    { method: "POST", body: JSON.stringify(devicePerformanceRuntime(profile)) },
    10000,
  );
  return result.restarted_count;
}

export function getStreamUrl(baseUrl: string, cameraId: number, version: number, overlay = true, generation?: number) {
  const params = new URLSearchParams({ overlay: overlay ? "1" : "0", v: String(version) });
  if (generation !== undefined) params.set("generation", String(generation));
  if (window.tanawMlService) return `tanaw-ml://service/camera/${cameraId}/stream?${params.toString()}`;
  return `${baseUrl}/camera/${cameraId}/stream?${params.toString()}`;
}

export function getMlCameraWebSocketUrl(baseUrl: string) {
  const url = new URL("/camera/ws", baseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

export function getPreviewStreamUrl(baseUrl: string, camera: Camera | undefined, version: number, isReady: boolean, generation?: number) {
  return camera && isReady ? getStreamUrl(baseUrl, camera.id, version, false, generation) : "";
}

function queryFromOptions(options: { includeSubmitted?: boolean }) {
  if (!options.includeSubmitted) return "";
  return "?include_submitted=true";
}

async function requestJson<T>(url: string, init: RequestInit, timeoutMs: number): Promise<T> {
  if (window.tanawMlService) {
    try {
      const response = await window.tanawMlService.request({
        body: typeof init.body === "string" ? init.body : undefined,
        method: init.method ?? "GET",
        timeoutMs,
        url,
      });
      if (!response.ok) {
        throw await getRequestError(new Response(response.body, { status: response.status, statusText: response.statusText }), url);
      }
      return JSON.parse(response.body) as T;
    } catch (error) {
      if (error instanceof MlServiceRequestError) throw error;
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      if (message.includes("timeout") || message.includes("timed out") || message.includes("aborted")) {
        throw new MlServiceRequestError("request_timeout", "The ML service did not respond in time.");
      }
      throw new MlServiceRequestError("service_unavailable", "The local ML service is unavailable.");
    }
  }
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: buildHeaders(init),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw await getRequestError(response, url);
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new MlServiceRequestError("request_timeout", "The ML service did not respond in time.");
    }

    if (error instanceof TypeError) {
      throw new MlServiceRequestError("service_unavailable", "The local ML service is unavailable.");
    }

    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function buildHeaders(init: RequestInit) {
  const headers = new Headers(init.headers);
  const hasJsonBody = typeof init.body === "string";

  if (hasJsonBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

async function getRequestError(response: Response, requestUrl: string) {
  let code: MlServiceErrorCode = response.status === 404 ? "camera_not_found" : "unknown";
  let message = `Request failed with status ${response.status}.`;
  try {
    const payload = (await response.json()) as {
      code?: string;
      message?: string;
      detail?: string | { code?: string; message?: string };
    };
    const detail = typeof payload.detail === "object" ? payload.detail : undefined;
    code = normalizeServiceErrorCode(payload.code ?? detail?.code, code);
    message = payload.message ?? detail?.message ?? (typeof payload.detail === "string" ? payload.detail : message);
  } catch {
    // Use the stable status-derived fallback below.
  }

  const pathname = new URL(requestUrl).pathname;
  if (response.status === 404 && pathname === "/cameras/runtime") {
    return new MlServiceRequestError("route_unavailable", "The camera runtime service is unavailable. Restart the local ML service.", response.status);
  }
  if (response.status === 404 && pathname.endsWith("/counting-config") && (message === "Not Found" || message === "Request failed with status 404.")) {
    return new MlServiceRequestError("route_unavailable", "The local ML service does not support live Tripwire updates.", response.status);
  }
  if (response.status === 404 && (message === "Not Found" || message === "Request failed with status 404.")) {
    message = "The requested camera runtime resource is unavailable.";
  }
  return new MlServiceRequestError(code, message, response.status);
}

function normalizeServiceErrorCode(value: string | undefined, fallback: MlServiceErrorCode): MlServiceErrorCode {
  const supported: MlServiceErrorCode[] = [
    "service_unavailable",
    "route_unavailable",
    "camera_not_found",
    "invalid_camera_configuration",
    "stream_unavailable",
    "pipeline_start_failed",
    "capacity_limit",
    "camera_configuration_limit",
    "camera_not_active",
    "tripwire_persistence_failed",
    "tripwire_worker_update_failed",
    "service_shutting_down",
    "local_database_reset_required",
    "request_timeout",
    "unknown",
  ];
  return supported.includes(value as MlServiceErrorCode) ? (value as MlServiceErrorCode) : fallback;
}

export function getOpenSpaceMetrics(baseUrl: string, cameraId: number, days: number, revisionId = "", offset = 0) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const query = new URLSearchParams({ camera_id: String(cameraId), start: start.toISOString(), end: end.toISOString(), limit: "20", offset: String(offset) });
  if (revisionId) query.set("revision_id", revisionId);
  return requestJson<AreaMetrics>(`${baseUrl}/metrics/open-space/summary?${query}`, {}, 10000);
}

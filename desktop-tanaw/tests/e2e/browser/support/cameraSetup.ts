// Shared camera workspace for camera-settings.spec.ts and camera-preview.spec.ts: two mocked Entry / Exit
// cameras, a fake ML bridge whose status, occupancy, stream and failures each test controls, and helpers.
import { expect, type Page } from "@playwright/test";
import { mlResponse, mockMlRequest } from "./preload";
import type { Camera } from "../../../../src/types/enterprise";

export const camera = (id: number): Camera => ({
  id,
  name: id === 1 ? "Tapo Camera" : "Dahua Camera",
  zone: "Park",
  cameraBrand: "tapo",
  cameraHost: `192.168.1.${id + 10}`,
  rtsp: `rtsp://192.168.1.${id + 10}/stream2`,
  username: "operator",
  status: "running",
  processingProfile: "auto",
  confidence: 0.35,
  trackingConfidence: 0.15,
  config: {
    tripwire: 50,
    reverse: false,
    roi: { left: 0, top: 0, width: 100, height: 100 },
    tripwires: { entry: { start: { x: 30, y: 10 }, end: { x: 30, y: 90 } }, exit: { start: { x: 70, y: 10 }, end: { x: 70, y: 90 } } },
  },
});
export async function setup(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let profiles = [camera(1), camera(2)];
  let status = "running";
  // The shared Entry / Exit balance; every camera reports it as its occupancy.
  let occupancy = 1;
  const exits = 11;
  // Frames analysed per second while the service reports a sustained low processing rate.
  let lowRate: number | null = null;
  let streamGeneration = 1;
  let failTest = false;
  let failWrite = false;
  let testHold: Promise<void> | null = null;
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  const user = { id: "camera-operator", email: "camera@example.test", role: "enterprise", name: "Camera Operator", enterpriseId: "camera-enterprise", enterpriseName: "Camera Workspace" };
  await page.route("**/auth/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith("/me") ? user : path.endsWith("system-settings") ? { values: {} } : { token: "camera-ui-test", user } });
  });
  await page.routeWebSocket("**/realtime/ws", (socket) =>
    socket.onMessage((message) => {
      if (typeof message === "string" && JSON.parse(message).type === "auth") socket.send(JSON.stringify({ type: "realtime.ready", heartbeat_seconds: 120 }));
    }),
  );
  await page.route("**/operational/**", (route) => route.fulfill({ json: [] }));
  await page.route(/\/camera-test-frame\.svg(?:\?|$)/, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#486456"/><path d="M0 300L180 90 640 280V360H0Z" fill="#708579"/><rect x="280" y="70" width="80" height="120" rx="10" fill="#c9d6cc"/></svg>',
    }),
  );
  await page.addInitScript(() => {
    const previewUrl = (value: string) => (value.startsWith("tanaw-ml://") ? new URL(`/camera-test-frame.svg${new URL(value).search}`, location.origin).href : value);
    const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      ...source,
      set(value: string) {
        source.set!.call(this, previewUrl(value));
      },
    });
    const original = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      return original.call(this, name, this instanceof HTMLImageElement && name === "src" ? previewUrl(value) : value);
    };
    const records: Record<string, { username: string; passwordConfigured: boolean }> = {
      "1": { username: "operator", passwordConfigured: true },
      "2": { username: "operator", passwordConfigured: true },
    };
    window.tanawCameraCredentials = {
      load: async () => records,
      save: async (id, value) => (records[id] = { username: value.username, passwordConfigured: !!value.password || !!records[id]?.passwordConfigured }),
      remove: async (id) => {
        delete records[id];
      },
      request: async (id, operation, payload) => {
        const response = await window.tanawMlService!.request({
          url: `http://127.0.0.1:8765/camera/${operation}`,
          method: "POST",
          body: JSON.stringify({ ...payload, camera_id: id }),
          timeoutMs: 5000,
        });
        if (!response.ok) throw new Error("Camera service unavailable");
        return JSON.parse(response.body);
      },
    };
  });
  await mockMlRequest(page, "*", async (request) => {
    const path = new URL(request.url).pathname;
    const body = JSON.parse(request.body || "{}");
    const reply = (value: unknown, code = 200) => mlResponse({ status: code, body: JSON.stringify(value) });
    const health = {
      status: "ok",
      running: status !== "stopped",
      model_ready: true,
      model_loading: false,
      raw_frame_id: 10,
      stream_generation: streamGeneration,
      raw_frame_stale_ms: 50,
      stream_frame_stale_ms: 50,
      analytics_fps: lowRate ?? 12,
      estimated_unique_count: status === "failed" ? null : 8,
      low_processing_rate: lowRate !== null,
      service_version: "test",
      api_contract_version: 8,
      reid_tasks_completed: 0,
      reid_tasks_failed: 0,
      reid_tasks_empty: 0,
      reid_evidence_degraded: false,
      quality_reid_tasks_completed: 0,
      quality_reid_tasks_failed: 0,
      quality_reid_tasks_empty: 0,
      quality_reid_evidence_degraded: false,
      max_configured_cameras: 4,
      max_concurrent_cameras: 4,
    };
    if (path === "/health") return reply(health);
    if (path === "/context/enterprise") return reply({ enterprise_id: user.enterpriseId, changed: false });
    if (path === "/cameras") {
      if (request.method === "PUT") {
        requests.push({ path, body });
        if (failWrite) return reply({ detail: "Camera storage unavailable" }, 503);
        profiles = body.cameras;
      }
      return reply(profiles);
    }
    if (path === "/cameras/runtime")
      return reply({
        enterprise_id: user.enterpriseId,
        pending_camera_ids: [],
        active_camera_count: 2,
        cameras: profiles.map((value) => ({
          camera_id: value.id,
          counts: { entry: occupancy + exits, exit: exits, occupancy, running: status !== "stopped" && status !== "failed", status, error: status === "failed" ? "Camera unreachable" : null },
          detections: { running: true, status, frame_width: 640, frame_height: 360, tracks: [{ track_id: 5, source_track_id: 5, confidence: 0.95, bbox: [280, 70, 360, 190], centroid: [320, 130] }] },
          health,
          session: {},
        })),
      });
    if (path === "/camera/test") {
      requests.push({ path, body });
      if (testHold) await testHold;
      return reply({ ok: !failTest, message: failTest ? "Camera unreachable" : "Verified" });
    }
    if (path === "/camera/start") {
      requests.push({ path, body });
      status = "running";
      return reply({ message: "Started" });
    }
    if (/^\/camera\/\d+\/stop$/.test(path)) {
      requests.push({ path, body });
      status = "stopped";
      return reply({ message: "Stopped" });
    }
    if (path.endsWith("/counting-config")) {
      requests.push({ path, body });
      return reply({ persisted: true, worker_applied: true });
    }
    if (path === "/reports/local" || path === "/reports/submissions") return reply([]);
    if (path === "/metrics/establishment/live")
      return reply({
        enterprise_id: user.enterpriseId,
        occupancy,
        partial_occupancy: occupancy,
        state: "estimated",
        contributions: [{ camera_ids: profiles.map((value) => value.id), occupancy, state: "estimated", basis: "entry_exit_balance" }],
        missing_camera_ids: [],
        movement_available: true,
        identification_available: true,
      });
    if (path === "/metrics/establishment/summary")
      return reply(establishmentSummary(user.enterpriseId, new URL(request.url).searchParams, occupancy + exits, exits));
    if (path === "/metrics/establishment/hourly")
      return reply({
        enterprise_id: user.enterpriseId,
        from_at: new URL(request.url).searchParams.get("start"),
        to_at: new URL(request.url).searchParams.get("end"),
        timezone: "Asia/Manila",
        days_requested: 1,
        days_retained: 1,
        state: "available",
        hours: Array.from({ length: 24 }, (_, hour) => ({
          hour,
          entries: hour === 9 ? 5 : hour === 14 ? occupancy + exits - 5 : 0,
          peak_occupancy: hour === 14 ? occupancy + 4 : hour === 9 ? 3 : null,
          covered_ms: hour >= 8 && hour <= 17 ? 3_600_000 : 0,
        })),
      });
    return reply({});
  });
  await page.goto("/#/login");
  await page.getByPlaceholder("Enter username or registered email").fill(user.email);
  await page.getByPlaceholder("Enter your password").fill("Camera UI test password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/enterprise\/dashboard/);
  await page.goto("/#/enterprise/cameras");
  await expect(page.getByRole("button", { name: "Edit configuration" })).toBeVisible();
  await expect(page.locator(".camera-preview-state")).toHaveClass(/is-hidden/);
  return {
    profiles: () => profiles,
    requests,
    setStatus: (next: string) => {
      status = next;
    },
    setOccupancy: (next: number) => {
      occupancy = next;
    },
    setLowRate: (framesPerSecond: number | null) => {
      lowRate = framesPerSecond;
    },
    advanceStream: () => ++streamGeneration,
    setFailTest: (value: boolean) => {
      failTest = value;
    },
    setFailWrite: (value: boolean) => {
      failWrite = value;
    },
    /** Keeps camera connection tests waiting until the promise settles. */
    holdTest: (until: Promise<void> | null) => {
      testHold = until;
    },
  };
}
/** Today's establishment figures: this camera pair's doorway counts, as the Dashboard reads them. */
function establishmentSummary(enterpriseId: string, query: URLSearchParams, entries: number, exits: number) {
  const from = query.get("start") ?? new Date().toISOString();
  const to = query.get("end") ?? new Date().toISOString();
  const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));
  const values = {
    unique_count: 8,
    confirmed_unique_count: 8,
    entries,
    exits,
    repeat_entry_count: entries - 8,
    unresolved_observations: 0,
    qualified_observations: entries,
    identification_state: "available",
    reconciliation_state: "estimated",
    movement_state: "available",
    peak_occupancy: 5,
    covered_ms: 36_000_000,
    coverage_ratio: 36_000_000 / (days * 86_400_000),
    counting_basis: "sum_of_daily_establishment_unique_visitors",
    policy_version: 1,
  };
  return {
    ...values,
    enterprise_id: enterpriseId,
    from_at: from,
    to_at: to,
    timezone: "Asia/Manila",
    snapshot_version: "camera-setup",
    days_available: 1,
    days_requested: days,
    source_breakdown: [],
    days: [
      {
        ...values,
        business_date: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10),
        finalized: false,
        sources: [1, 2],
        identification_coverage: 1,
        first_event_at: from,
        last_event_at: to,
        incompatible_identity_models: false,
      },
    ],
  };
}
export const settings = (page: Page) => page.getByRole("region", { name: "Camera Settings", exact: true });
export async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Edit configuration" }).click();
  await expect(settings(page)).toBeVisible();
}

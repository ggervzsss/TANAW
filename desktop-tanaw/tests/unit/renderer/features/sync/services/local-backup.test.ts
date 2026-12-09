import { AxiosError, type AxiosResponse } from "axios";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiDesktopBackup, ApiDesktopBackupUpload } from "../../../../../../src/contracts/api";
import { staffApi } from "../../../../../../src/lib/axios";
import { exportLocalBackup, getMlServiceStatus, recordLocalBackupPendingUpload, recordLocalBackupRevision, restoreLocalBackup, type LocalBackup, type LocalBackupLedgerRequest } from "../../../../../../src/features/camera/services/ml-service";
import { useAuthStore } from "../../../../../../src/features/login/stores/auth-store";
import {
  BackupSessionChangedError,
  backupFingerprint,
  captureBackupSession,
  createDesktopBackupRunner,
  reconcileDesktopBackup,
  toBackupUpload,
  toRestoreRequest,
  uploadDesktopBackup,
  type BackupSession,
} from "../../../../../../src/features/sync/services/local-backup";
import { restoredBackupMessage } from "../../../../../../src/features/sync/hooks/useDesktopCloudSync";

vi.mock("../../../../../../src/lib/axios", () => ({
  staffApi: { get: vi.fn(), put: vi.fn() },
}));

vi.mock("../../../../../../src/features/camera/services/ml-service", () => ({
  DEFAULT_ML_SERVICE_BASE_URL: "http://127.0.0.1:8765",
  LOCAL_DATA_CHANGED_EVENT: "tanaw:local-data-changed",
  exportLocalBackup: vi.fn(),
  getMlServiceStatus: vi.fn(),
  recordLocalBackupPendingUpload: vi.fn(),
  recordLocalBackupRevision: vi.fn(),
  restoreLocalBackup: vi.fn(),
}));

vi.mock("../../../../../../src/features/sync/services/cloud-sync", () => ({
  DESKTOP_REPORT_SYNC_EVENT: "tanaw:desktop-report-submitted",
  getDesktopDeviceId: (enterpriseId: string) => `desktop-for-${enterpriseId}`,
}));

const ENTERPRISE_ID = "park@example.test";
const OTHER_ENTERPRISE_ID = "museum@example.test";
const BASE_URL = "http://127.0.0.1:8765";
const LEDGER_ID = "0".repeat(32);
const DEVICE_ID = `desktop-for-${ENTERPRISE_ID}`;
const CAPTURED_AT = new Date("2026-11-16T04:00:00.000Z");
const DOORWAY_CHECKPOINT = { version: 1, business_date: "2026-11-16", balance: 7, through_at: "2026-11-16T11:00:00.123456+08:00" } as const;
const RESTORED = { restored: true, days: 1, drafts: 1, submissions: 1, cameras: 1, custom_cameras: 0 };

function signIn(token: string, enterpriseId: string) {
  useAuthStore.setState({ token, user: { enterpriseId, role: "enterprise" } as never });
}

function localBackup(overrides: Partial<LocalBackup> = {}): LocalBackup {
  return {
    enterprise_id: ENTERPRISE_ID,
    schema_version: 2,
    doorway_checkpoint: DOORWAY_CHECKPOINT,
    ledger_id: LEDGER_ID,
    pending_upload: null,
    state: { reconciled: true, server_revision: 3 },
    days: [{ business_date: "2026-11-16", finalized: false, metrics: { entries: 12, unique_count: 9 } }],
    drafts: [{ draft_key: "period:November 2026", period: "November 2026", report_id: null, payload: { origins: {} }, updated_at: "2026-11-16T03:00:00.000Z" }],
    submissions: [
      {
        report_id: "REP-OCT",
        submission_id: "SUB-OCT",
        period: "October 2026",
        submitted_at: "2026-11-02T03:00:00.000Z",
        entries: 120,
        exits: 108,
        peak_occupancy: 30,
        unique_count: 90,
        notes: null,
        submitted_by_name: "Ana Reyes",
        submitted_by_first_name: "Ana",
        submitted_by_last_name: "Reyes",
        submitted_by_position: "Front desk officer",
        verification: { declaration_version: "2026-12", declaration_accepted: true, signature: { kind: "drawn", width: 600, height: 180, strokes: [[[40, 120], [160, 60], [260, 130]]] } },
        payload: { status: "Submitted" },
        camera_breakdown: [{ camera_id: 1, camera_name: "Main entrance", entries: 120, exits: 108, peak_occupancy: 30, unique_count: 90 }],
      },
    ],
    cameras: [{ id: 1, name: "Main entrance", cameraHost: "192.168.1.21", rtsp: "rtsp://192.168.1.21/stream2", processingProfile: "auto", confidence: 0.35, config: {} }],
    ...overrides,
  };
}

function serverBackup(revision = 4, enterpriseId = ENTERPRISE_ID): ApiDesktopBackup {
  return { ...toBackupUpload(localBackup(), "desktop-1", CAPTURED_AT), enterpriseId, revision, receivedAt: "2026-11-16T04:00:01.000Z" };
}

function savedBackup(upload: ApiDesktopBackupUpload, revision: number): ApiDesktopBackup {
  return { ...structuredClone(upload), enterpriseId: ENTERPRISE_ID, revision, baseRevision: null, receivedAt: "2026-11-16T04:00:01.000Z" };
}

function mockLedger(initial = localBackup()) {
  let current = structuredClone(initial);
  const check = (request: LocalBackupLedgerRequest) => {
    expect(request).toMatchObject({
      enterprise_id: current.enterprise_id,
      ledger_id: current.ledger_id,
      expected_revision: current.state.server_revision,
      expected_pending_upload: current.pending_upload,
    });
  };

  vi.mocked(exportLocalBackup).mockImplementation(async () => structuredClone(current));
  vi.mocked(recordLocalBackupPendingUpload).mockImplementation(async (_baseUrl, request) => {
    check(request);
    current.pending_upload = structuredClone(request.pending_upload);
    return request.pending_upload;
  });
  vi.mocked(recordLocalBackupRevision).mockImplementation(async (_baseUrl, request) => {
    check(request);
    current.state = { reconciled: true, server_revision: request.server_revision };
    current.pending_upload = null;
    return current.state;
  });

  return {
    read: () => current,
    replace: (local: LocalBackup) => { current = structuredClone(local); },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function session(controller = new AbortController()): BackupSession {
  return captureBackupSession(controller.signal);
}

describe("desktop local backup", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    signIn("token-park", ENTERPRISE_ID);
    vi.mocked(getMlServiceStatus).mockResolvedValue({ baseUrl: BASE_URL, desktopBuild: "test", desktopVersion: "test", error: null, packaged: false, pid: 1, running: true });
    vi.mocked(recordLocalBackupPendingUpload).mockImplementation(async (_baseUrl, request) => request.pending_upload);
    vi.mocked(recordLocalBackupRevision).mockResolvedValue({ reconciled: true, server_revision: 4 });
    vi.mocked(staffApi.put).mockResolvedValue({ data: { revision: 4 } } as AxiosResponse);
  });

  it("maps local data to the server backup and back without changes", () => {
    const local = localBackup();
    const upload = toBackupUpload(local, "desktop-1", CAPTURED_AT);

    expect(upload).toMatchObject({
      schemaVersion: 2,
      doorwayCheckpoint: { version: 1, businessDate: "2026-11-16", balance: 7, throughAt: DOORWAY_CHECKPOINT.through_at },
      deviceId: "desktop-1",
      capturedAt: "2026-11-16T04:00:00.000Z",
      baseRevision: 3,
      days: [{ businessDate: "2026-11-16", finalized: false, metrics: { entries: 12, unique_count: 9 } }],
      drafts: [{ draftKey: "period:November 2026", period: "November 2026", reportId: null }],
      submissions: [
        {
          reportId: "REP-OCT",
          submissionId: "SUB-OCT",
          submittedByName: "Ana Reyes",
          submittedByFirstName: "Ana",
          submittedByLastName: "Reyes",
          submittedByPosition: "Front desk officer",
          verification: { declarationVersion: "2026-12", declarationAccepted: true, signature: { kind: "drawn", width: 600, height: 180, strokes: [[[40, 120], [160, 60], [260, 130]]] } },
          cameraBreakdown: [{ cameraId: 1, peakOccupancy: 30 }],
        },
      ],
    });
    expect(toRestoreRequest(serverBackup(), ENTERPRISE_ID, LEDGER_ID, 3)).toEqual({
      enterprise_id: ENTERPRISE_ID,
      ledger_id: LEDGER_ID,
      expected_revision: 3,
      server_revision: 4,
      schema_version: 2,
      doorway_checkpoint: DOORWAY_CHECKPOINT,
      days: local.days,
      drafts: local.drafts,
      submissions: local.submissions,
      cameras: local.cameras,
    });
  });

  it("fingerprints the backed-up content and its base, in any key order", () => {
    const first = toBackupUpload(localBackup(), "desktop-1", CAPTURED_AT);
    const reordered = toBackupUpload(localBackup({ cameras: [{ config: {}, confidence: 0.35, processingProfile: "auto", rtsp: "rtsp://192.168.1.21/stream2", cameraHost: "192.168.1.21", name: "Main entrance", id: 1 }] }), "desktop-2", new Date());

    expect(backupFingerprint(reordered)).toBe(backupFingerprint(first));
    expect(backupFingerprint(toBackupUpload(localBackup({ days: [] }), "desktop-1", CAPTURED_AT))).not.toBe(backupFingerprint(first));
    expect(backupFingerprint({ ...first, doorwayCheckpoint: null })).not.toBe(backupFingerprint(first));
    expect(backupFingerprint({ ...first, doorwayCheckpoint: { ...first.doorwayCheckpoint!, balance: 8 } })).not.toBe(backupFingerprint(first));
    expect(backupFingerprint({ ...first, doorwayCheckpoint: { ...first.doorwayCheckpoint!, throughAt: "2026-11-16T03:00:00.123457Z" } })).not.toBe(backupFingerprint(first));
    expect(backupFingerprint(toBackupUpload(localBackup({ state: { reconciled: true, server_revision: 4 } }), "desktop-1", CAPTURED_AT))).not.toBe(backupFingerprint(first));
  });

  it("uploads a balance-only backup from an empty reporting ledger", async () => {
    mockLedger(localBackup({ days: [], drafts: [], submissions: [], cameras: [], state: { reconciled: true, server_revision: null } }));
    vi.mocked(staffApi.put).mockResolvedValue({ data: { revision: 1 } } as AxiosResponse);
    await expect(uploadDesktopBackup(session(), null, CAPTURED_AT)).resolves.toMatchObject({ status: "uploaded" });
    expect(vi.mocked(staffApi.put).mock.calls[0][1]).toMatchObject({ days: [], doorwayCheckpoint: { balance: 7 } });
  });

  it("restores an existing format-1 backup without a checkpoint", () => {
    const legacy = { ...serverBackup(), schemaVersion: 1, doorwayCheckpoint: null } as const;
    expect(toRestoreRequest(legacy, ENTERPRISE_ID, LEDGER_ID, 3)).toMatchObject({
      schema_version: 1, doorway_checkpoint: null, days: localBackup().days,
    });
  });

  it("acknowledges a committed format-1 upload that timed out before the upgrade", async () => {
    const digest = createHash("sha256").update('{"cameras":[],"days":[],"drafts":[],"schemaVersion":1,"submissions":[]}').digest("hex");
    const ledger = mockLedger(localBackup({
      pending_upload: { device_id: DEVICE_ID, base_revision: 3, captured_at: CAPTURED_AT.toISOString(), digest },
    }));
    vi.mocked(staffApi.get).mockResolvedValue({ data: {
      ...serverBackup(), deviceId: DEVICE_ID, schemaVersion: 1, doorwayCheckpoint: null,
      cameras: [], days: [], drafts: [], submissions: [],
    } } as AxiosResponse);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(reconcileDesktopBackup(session())).resolves.toBeNull();
      expect(ledger.read()).toMatchObject({ pending_upload: null, state: { server_revision: 4 } });
      expect(restoreLocalBackup).not.toHaveBeenCalled();
      expect(warning).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });

  it("keeps its revision when the server returns an older copy", async () => {
    const ledger = mockLedger();
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(2) } as AxiosResponse);
    await expect(reconcileDesktopBackup(session())).rejects.toThrow(/older than the local backup revision/);
    expect(ledger.read().state.server_revision).toBe(3);
    expect(restoreLocalBackup).not.toHaveBeenCalled();
  });

  it("uploads changed data once with the session's own token, then records the new revision", async () => {
    const ledger = mockLedger();
    const pinned = session();

    const first = await uploadDesktopBackup(pinned, null, CAPTURED_AT);
    const repeated = await uploadDesktopBackup(pinned, first.fingerprint, new Date("2026-11-16T05:00:00.000Z"));

    expect(first.status).toBe("uploaded");
    expect(repeated).toEqual({ status: "unchanged", fingerprint: first.fingerprint });
    expect(staffApi.put).toHaveBeenCalledTimes(1);
    expect(staffApi.put).toHaveBeenCalledWith(
      "/operational/desktop/backup",
      toBackupUpload(localBackup(), `desktop-for-${ENTERPRISE_ID}`, CAPTURED_AT),
      expect.objectContaining({ headers: { Authorization: "Bearer token-park" }, signal: pinned.signal }),
    );
    const pending = vi.mocked(recordLocalBackupPendingUpload).mock.calls[0][1].pending_upload;
    expect(recordLocalBackupPendingUpload).toHaveBeenCalledBefore(vi.mocked(staffApi.put));
    expect(recordLocalBackupRevision).toHaveBeenCalledWith(BASE_URL, {
      enterprise_id: ENTERPRISE_ID, ledger_id: LEDGER_ID, expected_revision: 3, server_revision: 4, expected_pending_upload: pending,
    });
    expect(ledger.read().pending_upload).toBeNull();
  });

  it("does not upload while recovery is unresolved, even after local edits", async () => {
    // A fresh computer whose restore failed: the user saved a camera meanwhile.
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: false, server_revision: null }, days: [], drafts: [], submissions: [] }));

    await expect(uploadDesktopBackup(session(), null)).resolves.toEqual({ status: "recovery_pending", fingerprint: null });
    expect(staffApi.put).not.toHaveBeenCalled();
  });

  it("reports a conflict when the server holds a copy this computer has not merged", async () => {
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: true, server_revision: null } }));
    vi.mocked(staffApi.put).mockRejectedValue(new AxiosError("Conflict", "ERR_BAD_REQUEST", undefined, undefined, { status: 409 } as AxiosResponse));

    await expect(uploadDesktopBackup(session(), "previous")).resolves.toEqual({ status: "conflict", fingerprint: "previous" });
    expect(recordLocalBackupRevision).not.toHaveBeenCalled();
  });

  it("never uploads another establishment's local data", async () => {
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ enterprise_id: OTHER_ENTERPRISE_ID }));

    await expect(uploadDesktopBackup(session(), null)).rejects.toThrow(/different establishment/);
    expect(staffApi.put).not.toHaveBeenCalled();
  });

  it("refuses local data from an older service that has no backup ledger", async () => {
    const legacy: Partial<LocalBackup> = localBackup();
    delete legacy.ledger_id;
    delete legacy.pending_upload;
    vi.mocked(exportLocalBackup).mockResolvedValue(legacy as LocalBackup);
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(4) } as AxiosResponse);

    await expect(uploadDesktopBackup(session(), null)).rejects.toThrow(/out of date/);
    await expect(reconcileDesktopBackup(session())).rejects.toThrow(/out of date/);
    expect(recordLocalBackupPendingUpload).not.toHaveBeenCalled();
    expect(restoreLocalBackup).not.toHaveBeenCalled();
    expect(staffApi.put).not.toHaveBeenCalled();
  });

  it("cancels an upload when the account switches during the local export", async () => {
    const exported = deferred<LocalBackup>();
    vi.mocked(exportLocalBackup).mockReturnValue(exported.promise);

    const upload = uploadDesktopBackup(session(), null);
    await vi.waitFor(() => expect(exportLocalBackup).toHaveBeenCalled());
    signIn("token-museum", OTHER_ENTERPRISE_ID);
    exported.resolve(localBackup());

    await expect(upload).rejects.toBeInstanceOf(BackupSessionChangedError);
    expect(staffApi.put).not.toHaveBeenCalled();
  });

  it("does not record a revision for an upload that finished after the account switched", async () => {
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup());
    const saved = deferred<AxiosResponse>();
    vi.mocked(staffApi.put).mockReturnValue(saved.promise);

    const upload = uploadDesktopBackup(session(), null);
    await vi.waitFor(() => expect(staffApi.put).toHaveBeenCalled());
    // The request already carries the first account's token, whatever is signed in now.
    expect(vi.mocked(staffApi.put).mock.calls[0][2]).toMatchObject({ headers: { Authorization: "Bearer token-park" } });
    signIn("token-museum", OTHER_ENTERPRISE_ID);
    saved.resolve({ data: { revision: 4 } } as AxiosResponse);

    await expect(upload).rejects.toBeInstanceOf(BackupSessionChangedError);
    expect(recordLocalBackupRevision).not.toHaveBeenCalled();
  });

  it("cancels work once its session ends", async () => {
    const controller = new AbortController();
    const pinned = session(controller);
    const exported = deferred<LocalBackup>();
    vi.mocked(exportLocalBackup).mockReturnValue(exported.promise);

    const upload = uploadDesktopBackup(pinned, null);
    await vi.waitFor(() => expect(exportLocalBackup).toHaveBeenCalled());
    controller.abort();
    exported.resolve(localBackup());

    await expect(upload).rejects.toBeInstanceOf(BackupSessionChangedError);
    expect(staffApi.put).not.toHaveBeenCalled();
  });

  it("merges a server revision this computer has not seen, into local data it already has", async () => {
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: false, server_revision: null } }));
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(4) } as AxiosResponse);
    vi.mocked(restoreLocalBackup).mockResolvedValue(RESTORED);

    await expect(reconcileDesktopBackup(session())).resolves.toEqual(RESTORED);
    expect(staffApi.get).toHaveBeenCalledWith("/operational/desktop/backup", expect.objectContaining({ headers: { Authorization: "Bearer token-park" } }));
    expect(restoreLocalBackup).toHaveBeenCalledWith(BASE_URL, toRestoreRequest(serverBackup(4), ENTERPRISE_ID, LEDGER_ID, null));
  });

  it("skips a revision already merged here", async () => {
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: true, server_revision: 4 } }));
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(4) } as AxiosResponse);

    await expect(reconcileDesktopBackup(session())).resolves.toBeNull();
    expect(restoreLocalBackup).not.toHaveBeenCalled();
  });

  it("records that the server has no backup, and retries later when it cannot be reached", async () => {
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: false, server_revision: null } }));
    vi.mocked(staffApi.get).mockResolvedValue({ data: null } as AxiosResponse);

    await expect(reconcileDesktopBackup(session())).resolves.toBeNull();
    expect(recordLocalBackupRevision).toHaveBeenCalledWith(BASE_URL, {
      enterprise_id: ENTERPRISE_ID, ledger_id: LEDGER_ID, expected_revision: null, server_revision: null, expected_pending_upload: null,
    });

    vi.mocked(recordLocalBackupRevision).mockClear();
    vi.mocked(staffApi.get).mockRejectedValue(new AxiosError("Not Found", "ERR_BAD_REQUEST", undefined, undefined, { status: 404 } as AxiosResponse));
    await expect(reconcileDesktopBackup(session())).resolves.toBeNull();
    expect(recordLocalBackupRevision).toHaveBeenCalledOnce();

    vi.mocked(recordLocalBackupRevision).mockClear();
    vi.mocked(staffApi.get).mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"));
    await expect(reconcileDesktopBackup(session())).rejects.toThrow(/Network Error/);
    expect(recordLocalBackupRevision).not.toHaveBeenCalled();
    expect(restoreLocalBackup).not.toHaveBeenCalled();
  });

  it("cancels a restore when the account switches while the server backup downloads", async () => {
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: false, server_revision: null } }));
    const downloaded = deferred<AxiosResponse>();
    vi.mocked(staffApi.get).mockReturnValue(downloaded.promise);

    const restore = reconcileDesktopBackup(session());
    await vi.waitFor(() => expect(staffApi.get).toHaveBeenCalled());
    signIn("token-museum", OTHER_ENTERPRISE_ID);
    downloaded.resolve({ data: serverBackup(4) } as AxiosResponse);

    await expect(restore).rejects.toBeInstanceOf(BackupSessionChangedError);
    expect(restoreLocalBackup).not.toHaveBeenCalled();
  });

  it("refuses a server backup that belongs to another establishment", async () => {
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: false, server_revision: null } }));
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(4, OTHER_ENTERPRISE_ID) } as AxiosResponse);

    await expect(reconcileDesktopBackup(session())).rejects.toThrow(/different establishment/);
    expect(restoreLocalBackup).not.toHaveBeenCalled();
  });

  it("keeps the server copy after a failed restore followed by a local edit, then merges before uploading", async () => {
    const onRestored = vi.fn();
    const runner = createDesktopBackupRunner(session(), { onRestored });
    // A fresh computer: the restore check cannot reach the server.
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: false, server_revision: null }, days: [], drafts: [], submissions: [], cameras: [] }));
    vi.mocked(staffApi.get).mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"));

    await runner.run();
    expect(runner.reconciled).toBe(false);

    // The user saves a camera offline; the change triggers another backup run.
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: false, server_revision: null }, days: [], drafts: [], submissions: [] }));
    await runner.run();
    expect(staffApi.put).not.toHaveBeenCalled();

    // The server is reachable again: its copy is merged first, and only then uploaded over.
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(4) } as AxiosResponse);
    vi.mocked(staffApi.put).mockResolvedValue({ data: { revision: 5 } } as AxiosResponse);
    vi.mocked(restoreLocalBackup).mockImplementation(async () => {
      vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: true, server_revision: 4 } }));
      return RESTORED;
    });
    await runner.run();

    expect(restoreLocalBackup).toHaveBeenCalledWith(BASE_URL, expect.objectContaining({ expected_revision: null, server_revision: 4 }));
    expect(onRestored).toHaveBeenCalledWith(RESTORED);
    expect(vi.mocked(staffApi.put).mock.calls[0][1]).toMatchObject({ baseRevision: 4 });
    expect(runner.reconciled).toBe(true);
  });

  it("reconciles again after another computer saved first", async () => {
    const runner = createDesktopBackupRunner(session(), { onRestored: vi.fn() });
    vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({
      days: [{ business_date: "2026-11-16", finalized: false, metrics: { entries: 15 } }],
    }));
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(3) } as AxiosResponse);
    vi.mocked(staffApi.put).mockRejectedValueOnce(new AxiosError("Conflict", "ERR_BAD_REQUEST", undefined, undefined, { status: 409 } as AxiosResponse));

    await runner.run();
    expect(runner.reconciled).toBe(false);

    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(5) } as AxiosResponse);
    vi.mocked(staffApi.put).mockResolvedValue({ data: { revision: 6 } } as AxiosResponse);
    vi.mocked(restoreLocalBackup).mockImplementation(async () => {
      vi.mocked(exportLocalBackup).mockResolvedValue(localBackup({ state: { reconciled: true, server_revision: 5 } }));
      return RESTORED;
    });
    await runner.run();

    expect(restoreLocalBackup).toHaveBeenCalledWith(BASE_URL, expect.objectContaining({ expected_revision: 3, server_revision: 5 }));
    expect(vi.mocked(staffApi.put).mock.calls.at(-1)?.[1]).toMatchObject({ baseRevision: 5 });
  });

  it.each([null, 3])("recognizes the saved successor of base %s after restart while counts keep advancing", async (baseRevision) => {
    const ledger = mockLedger(localBackup({ state: { reconciled: true, server_revision: baseRevision } }));
    const committed = deferred<AxiosResponse>();
    const revision = (baseRevision ?? 0) + 1;
    vi.mocked(staffApi.put).mockReturnValueOnce(committed.promise);
    const controller = new AbortController();

    const upload = uploadDesktopBackup(session(controller), null, CAPTURED_AT);
    await vi.waitFor(() => expect(staffApi.put).toHaveBeenCalledOnce());
    const body = vi.mocked(staffApi.put).mock.calls[0][1] as ApiDesktopBackupUpload;
    expect(ledger.read().pending_upload).toEqual({
      device_id: DEVICE_ID, base_revision: baseRevision, captured_at: CAPTURED_AT.toISOString(), digest: expect.stringMatching(/^[0-9a-f]{64}$/),
    });

    ledger.read().days[0].metrics.entries = 19;
    controller.abort();
    committed.resolve({ data: { revision } } as AxiosResponse);
    await expect(upload).rejects.toBeInstanceOf(BackupSessionChangedError);

    vi.mocked(staffApi.get).mockResolvedValue({ data: savedBackup(body, revision) } as AxiosResponse);
    await expect(reconcileDesktopBackup(session())).resolves.toBeNull();
    expect(ledger.read()).toMatchObject({ state: { server_revision: revision }, pending_upload: null, days: [{ metrics: { entries: 19 } }] });
    expect(restoreLocalBackup).not.toHaveBeenCalled();

    vi.mocked(staffApi.put).mockResolvedValue({ data: { revision: revision + 1 } } as AxiosResponse);
    await expect(uploadDesktopBackup(session(), null)).resolves.toMatchObject({ status: "uploaded" });
    expect(vi.mocked(staffApi.put).mock.calls[1][1]).toMatchObject({ baseRevision: revision, days: [{ metrics: { entries: 19 } }] });
  });

  it("matches server defaults and equivalent typed timestamps while preserving opaque JSON", async () => {
    const local = localBackup();
    const payload = { updatedAt: "2026-11-16T11:00:00.123456+08:00", nested: [{ notes: null }, "x"] };
    local.drafts[0].updated_at = payload.updatedAt;
    local.drafts[0].payload = payload;
    local.submissions[0].submitted_at = "2026-11-02T03:00:00+00:00";
    local.cameras[0].config = { tripwires: {
      entry: { start: { x: 0, y: 0 }, end: { x: 1, y: 0 } },
      exit: { start: { x: 0, y: 1 }, end: { x: 1, y: 1 }, curve: "linear" },
    } };
    const ledger = mockLedger(local);
    vi.mocked(staffApi.put).mockImplementationOnce(async (_url, value) => {
      const backup = savedBackup(value as ApiDesktopBackupUpload, 4);
      backup.capturedAt = "2026-11-16T12:00:00+08:00";
      backup.doorwayCheckpoint!.throughAt = "2026-11-16T03:00:00.123456Z";
      backup.drafts![0].updatedAt = "2026-11-16T03:00:00.123456Z";
      backup.drafts![0].payload = { nested: [{ notes: null }, "x"], updatedAt: payload.updatedAt };
      backup.submissions![0].submittedAt = "2026-11-02T03:00:00Z";
      const camera = backup.cameras![0];
      Object.assign(camera, {
        zone: "", cameraBrand: "tapo", connectionProfile: null, rtspStream: null, trackingConfidence: null,
        reidMode: null, uniqueCountingMode: null,
      });
      Object.assign(camera.config, { tripwire: null, roi: null, reverse: null });
      Object.assign(camera.config.tripwires!.entry, { points: null, curve: null, sampledPoints: null });
      Object.assign(camera.config.tripwires!.exit, { points: null, sampledPoints: null });
      vi.mocked(staffApi.get).mockResolvedValue({ data: backup } as AxiosResponse);
      throw new AxiosError("Lost PUT response", "ERR_NETWORK");
    });

    await expect(uploadDesktopBackup(session(), null, CAPTURED_AT)).rejects.toThrow("Lost PUT response");
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await createDesktopBackupRunner(session(), { onRestored: vi.fn() }).run();
      expect(warning).not.toHaveBeenCalled();
      expect(restoreLocalBackup).not.toHaveBeenCalled();
      expect(staffApi.put).toHaveBeenCalledOnce();
      expect(ledger.read()).toMatchObject({ state: { server_revision: 4 }, pending_upload: null });
    } finally {
      warning.mockRestore();
    }
  });

  it.each([false, true])("converges after a local acknowledgement fails (committed=%s)", async (committed) => {
    const ledger = mockLedger();
    const writeRevision = vi.mocked(recordLocalBackupRevision).getMockImplementation()!;
    vi.mocked(recordLocalBackupRevision).mockImplementationOnce(async (baseUrl, request) => {
      if (committed) await writeRevision(baseUrl, request);
      throw new Error("Lost acknowledgement");
    });
    vi.mocked(staffApi.put).mockImplementationOnce(async (_url, value) => {
      vi.mocked(staffApi.get).mockResolvedValue({ data: savedBackup(value as ApiDesktopBackupUpload, 4) } as AxiosResponse);
      return { data: { revision: 4 } };
    });

    await expect(uploadDesktopBackup(session(), null, CAPTURED_AT)).rejects.toThrow("Lost acknowledgement");
    expect(ledger.read().pending_upload === null).toBe(committed);

    await createDesktopBackupRunner(session(), { onRestored: vi.fn() }).run();
    expect(ledger.read()).toMatchObject({ state: { server_revision: 4 }, pending_upload: null });
    expect(recordLocalBackupRevision).toHaveBeenCalledTimes(committed ? 1 : 2);
    expect(restoreLocalBackup).not.toHaveBeenCalled();
    expect(staffApi.put).toHaveBeenCalledOnce();
  });

  it("restores on a reset ledger even when the device id is reused", async () => {
    const ledger = mockLedger();
    vi.mocked(staffApi.put).mockImplementationOnce(async (_url, value) => {
      vi.mocked(staffApi.get).mockResolvedValue({ data: savedBackup(value as ApiDesktopBackupUpload, 4) } as AxiosResponse);
      throw new AxiosError("Lost PUT response", "ERR_NETWORK");
    });
    await expect(uploadDesktopBackup(session(), null, CAPTURED_AT)).rejects.toThrow("Lost PUT response");
    expect(ledger.read().pending_upload?.device_id).toBe(DEVICE_ID);

    ledger.replace(localBackup({
      ledger_id: "1".repeat(32), state: { reconciled: false, server_revision: null }, days: [],
    }));
    vi.mocked(restoreLocalBackup).mockResolvedValue(RESTORED);
    await expect(reconcileDesktopBackup(session())).resolves.toEqual(RESTORED);
    expect(recordLocalBackupRevision).not.toHaveBeenCalled();
    expect(restoreLocalBackup).toHaveBeenCalledWith(BASE_URL, expect.objectContaining({ expected_revision: null, server_revision: 4 }));
  });

  it("restores another device's direct successor when no upload is pending", async () => {
    mockLedger();
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(4) } as AxiosResponse);
    vi.mocked(restoreLocalBackup).mockResolvedValue(RESTORED);

    await expect(reconcileDesktopBackup(session())).resolves.toEqual(RESTORED);
    expect(restoreLocalBackup).toHaveBeenCalledWith(BASE_URL, expect.objectContaining({ expected_revision: 3, server_revision: 4 }));
    expect(recordLocalBackupRevision).not.toHaveBeenCalled();
  });

  it.each(["superseded", "different digest", "different capture", "different device"] as const)(
    "keeps local counts and warns when a pending upload is unverifiable (%s)",
    async (reason) => {
      const ledger = mockLedger();
      const revision = reason === "superseded" ? 5 : 4;
      const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(staffApi.put).mockImplementationOnce(async (_url, value) => {
        const backup = savedBackup(value as ApiDesktopBackupUpload, revision);
        if (reason === "different digest") backup.days![0].metrics.entries = 99;
        if (reason === "different capture") backup.capturedAt = "2026-11-16T04:00:00.000001Z";
        if (reason === "different device") backup.deviceId = "desktop-2";
        vi.mocked(staffApi.get).mockResolvedValue({ data: backup } as AxiosResponse);
        throw new AxiosError("Lost PUT response", "ERR_NETWORK");
      });

      try {
        await expect(uploadDesktopBackup(session(), null, CAPTURED_AT)).rejects.toThrow("Lost PUT response");
        ledger.read().days[0].metrics.entries = 20;
        await expect(reconcileDesktopBackup(session())).resolves.toBeNull();
        expect(restoreLocalBackup).not.toHaveBeenCalled();
        expect(warning).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Kept local data"), revision);
        expect(ledger.read()).toMatchObject({ state: { server_revision: revision }, pending_upload: null, days: [{ metrics: { entries: 20 } }] });
      } finally {
        warning.mockRestore();
      }
    },
  );

  it("keeps the earlier marker when its timed-out PUT commits just before a new PUT conflicts", async () => {
    const ledger = mockLedger();
    let delayedBackup: ApiDesktopBackup | undefined;
    vi.mocked(staffApi.put).mockImplementationOnce(async (_url, value) => {
      delayedBackup = savedBackup(value as ApiDesktopBackupUpload, 4);
      throw new AxiosError("Timed out", "ERR_NETWORK");
    });
    await expect(uploadDesktopBackup(session(), null, CAPTURED_AT)).rejects.toThrow("Timed out");
    const earlier = ledger.read().pending_upload;

    ledger.read().days[0].metrics.entries = 19;
    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(3) } as AxiosResponse);
    await expect(reconcileDesktopBackup(session())).resolves.toBeNull();
    expect(ledger.read().pending_upload).toEqual(earlier);

    vi.mocked(staffApi.put).mockImplementationOnce(async () => {
      expect(ledger.read().pending_upload?.digest).not.toBe(earlier?.digest);
      vi.mocked(staffApi.get).mockResolvedValue({ data: delayedBackup } as AxiosResponse);
      throw new AxiosError("Conflict", "ERR_BAD_REQUEST", undefined, undefined, { status: 409 } as AxiosResponse);
    });
    await expect(uploadDesktopBackup(session(), null, new Date("2026-11-16T04:01:00Z"))).resolves.toMatchObject({ status: "conflict" });
    expect(ledger.read().pending_upload).toEqual(earlier);

    await expect(reconcileDesktopBackup(session())).resolves.toBeNull();
    expect(ledger.read()).toMatchObject({ state: { server_revision: 4 }, pending_upload: null, days: [{ metrics: { entries: 19 } }] });
    expect(restoreLocalBackup).not.toHaveBeenCalled();
  });

  it("serializes pending PUT, recovery, and the next upload for one scope", async () => {
    const ledger = mockLedger();
    const put = deferred<AxiosResponse>();
    vi.mocked(staffApi.put).mockReturnValueOnce(put.promise);
    const upload = uploadDesktopBackup(session(), null, CAPTURED_AT);
    await vi.waitFor(() => expect(staffApi.put).toHaveBeenCalledOnce());
    const recover = reconcileDesktopBackup(session());
    const again = uploadDesktopBackup(session(), null, CAPTURED_AT);

    await Promise.resolve();
    expect(exportLocalBackup).toHaveBeenCalledOnce();
    expect(staffApi.get).not.toHaveBeenCalled();
    expect(ledger.read().pending_upload).not.toBeNull();

    vi.mocked(staffApi.get).mockResolvedValue({ data: serverBackup(4) } as AxiosResponse);
    vi.mocked(staffApi.put).mockResolvedValue({ data: { revision: 5 } } as AxiosResponse);
    put.resolve({ data: { revision: 4 } } as AxiosResponse);

    await expect(upload).resolves.toMatchObject({ status: "uploaded" });
    await expect(recover).resolves.toBeNull();
    await expect(again).resolves.toMatchObject({ status: "uploaded" });
    expect(vi.mocked(staffApi.put).mock.calls[1][1]).toMatchObject({ baseRevision: 4 });
    expect(ledger.read()).toMatchObject({ state: { server_revision: 5 }, pending_upload: null });
  });

  it("stops a runner whose account signed out", async () => {
    const runner = createDesktopBackupRunner(session(), { onRestored: vi.fn() });
    signIn("token-museum", OTHER_ENTERPRISE_ID);

    await runner.run();

    expect(exportLocalBackup).not.toHaveBeenCalled();
  });

  it("tells the user what came back and what to enter again", () => {
    expect(restoredBackupMessage({ restored: true, days: 16, drafts: 1, submissions: 1, cameras: 2, custom_cameras: 1 })).toBe(
      "Restored 16 days of counts, 1 report draft, 1 report waiting to upload and 2 cameras from the server backup. A camera starts counting again once its username and password are saved on this computer. Enter the stream address of each custom RTSP camera again; only its host and port are backed up.",
    );
    expect(restoredBackupMessage({ restored: true, days: 1, drafts: 0, submissions: 0, cameras: 0, custom_cameras: 0 })).toBe("Restored 1 day of counts from the server backup.");
  });
});

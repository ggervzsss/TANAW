import { isAxiosError, type AxiosRequestConfig } from "axios";
import { apiPaths, type ApiDesktopBackup, type ApiDesktopBackupSummary, type ApiDesktopBackupUpload } from "../../../contracts/api";
import { staffApi } from "../../../lib/axios";
import { useAuthStore } from "../../login/stores/auth-store";
import {
  DEFAULT_ML_SERVICE_BASE_URL,
  exportLocalBackup,
  getMlServiceStatus,
  recordLocalBackupPendingUpload,
  recordLocalBackupRevision,
  restoreLocalBackup,
  type LocalBackup,
  type LocalBackupLedgerRequest,
  type LocalBackupPendingUpload,
  type LocalBackupRestoreRequest,
  type LocalBackupRestoreResult,
} from "../../camera/services/ml-service";
import { getDesktopDeviceId } from "./cloud-sync";

/**
 * The server keeps a copy of what this computer needs to finish its reports: the
 * daily totals of months not yet delivered, the report drafts, the reports still
 * waiting to upload, and the camera settings allowed to leave this computer. A
 * reinstalled or reset desktop gets them back after sign-in.
 *
 * Every step runs for the session that started it. Its token is sent explicitly
 * and the work stops as soon as another account signs in, so a backup or restore
 * can never read one establishment's data and write it to another's.
 *
 * Until local data is reconciled with the server copy (merged, or confirmed
 * absent), nothing is uploaded: the server copy may be the only good one.
 */

/** Local data was restored from the server backup; screens showing cameras or drafts reload. */
export const DESKTOP_BACKUP_RESTORED_EVENT = "tanaw:desktop-backup-restored";

/** The session a backup or restore belongs to. */
export type BackupSession = {
  token: string;
  enterpriseId: string;
  signal: AbortSignal;
};

/** The account changed (or signed out) while a backup or restore was running. */
export class BackupSessionChangedError extends Error {
  constructor() {
    super("The signed-in account changed, so the backup step was cancelled.");
    this.name = "BackupSessionChangedError";
  }
}

export type BackupUploadResult =
  | { status: "uploaded" | "unchanged"; fingerprint: string | null }
  /** The server copy has not been merged here yet; reconcile before uploading. */
  | { status: "recovery_pending" | "conflict"; fingerprint: string | null };

/** Pins backup work to the session signed in now. */
export function captureBackupSession(signal: AbortSignal): BackupSession {
  const { token, user } = useAuthStore.getState();
  const enterpriseId = user?.enterpriseId;
  if (!token || !enterpriseId) throw new Error("Sign in with an enterprise account to back up local data.");
  return { token, enterpriseId, signal };
}

export function isBackupSessionCurrent(session: BackupSession) {
  const { token, user } = useAuthStore.getState();
  return !session.signal.aborted && token === session.token && user?.enterpriseId === session.enterpriseId;
}

function assertSessionCurrent(session: BackupSession) {
  if (!isBackupSessionCurrent(session)) throw new BackupSessionChangedError();
}

function pinned(session: BackupSession): AxiosRequestConfig {
  return { headers: { Authorization: `Bearer ${session.token}` }, signal: session.signal };
}

export function toBackupUpload(local: LocalBackup, deviceId: string, capturedAt: Date): ApiDesktopBackupUpload {
  const checkpoint = local.doorway_checkpoint;
  return {
    schemaVersion: local.schema_version,
    doorwayCheckpoint: checkpoint && {
      version: checkpoint.version,
      businessDate: checkpoint.business_date,
      balance: checkpoint.balance,
      throughAt: checkpoint.through_at,
    },
    deviceId,
    capturedAt: capturedAt.toISOString(),
    baseRevision: local.state.server_revision,
    days: local.days.map((day) => ({ businessDate: day.business_date, finalized: day.finalized, metrics: day.metrics })),
    drafts: local.drafts.map((draft) => ({
      draftKey: draft.draft_key,
      period: draft.period,
      reportId: draft.report_id,
      payload: draft.payload,
      updatedAt: draft.updated_at,
    })),
    submissions: local.submissions.map((submission) => ({
      reportId: submission.report_id,
      submissionId: submission.submission_id,
      period: submission.period,
      submittedAt: submission.submitted_at,
      entries: submission.entries,
      exits: submission.exits,
      peakOccupancy: submission.peak_occupancy,
      uniqueCount: submission.unique_count,
      notes: submission.notes,
      submittedByName: submission.submitted_by_name ?? null,
      submittedByFirstName: submission.submitted_by_first_name ?? null,
      submittedByLastName: submission.submitted_by_last_name ?? null,
      submittedByPosition: submission.submitted_by_position ?? null,
      verification: submission.verification
        ? {
            declarationVersion: submission.verification.declaration_version,
            declarationAccepted: submission.verification.declaration_accepted,
            signature: submission.verification.signature,
          }
        : null,
      payload: submission.payload,
      cameraBreakdown: submission.camera_breakdown.map((total) => ({
        cameraId: total.camera_id,
        cameraName: total.camera_name,
        entries: total.entries,
        exits: total.exits,
        peakOccupancy: total.peak_occupancy,
        uniqueCount: total.unique_count,
      })),
    })),
    cameras: local.cameras as ApiDesktopBackupUpload["cameras"],
  };
}

export function toRestoreRequest(backup: ApiDesktopBackup, enterpriseId: string, ledgerId: string, expectedRevision: number | null): LocalBackupRestoreRequest {
  const checkpoint = backup.schemaVersion === 2 ? backup.doorwayCheckpoint : null;
  return {
    enterprise_id: enterpriseId,
    ledger_id: ledgerId,
    expected_revision: expectedRevision,
    server_revision: backup.revision,
    schema_version: backup.schemaVersion,
    doorway_checkpoint: checkpoint ? {
      version: checkpoint.version,
      business_date: checkpoint.businessDate,
      balance: checkpoint.balance,
      through_at: checkpoint.throughAt,
    } : null,
    days: (backup.days ?? []).map((day) => ({ business_date: day.businessDate, finalized: day.finalized, metrics: day.metrics })),
    drafts: (backup.drafts ?? []).map((draft) => ({
      draft_key: draft.draftKey,
      period: draft.period,
      report_id: draft.reportId ?? null,
      payload: draft.payload,
      updated_at: draft.updatedAt,
    })),
    submissions: (backup.submissions ?? []).map((submission) => ({
      report_id: submission.reportId,
      submission_id: submission.submissionId,
      period: submission.period,
      submitted_at: submission.submittedAt,
      entries: submission.entries ?? null,
      exits: submission.exits ?? null,
      peak_occupancy: submission.peakOccupancy ?? null,
      unique_count: submission.uniqueCount ?? 0,
      notes: submission.notes ?? null,
      submitted_by_name: submission.submittedByName ?? null,
      submitted_by_first_name: submission.submittedByFirstName ?? null,
      submitted_by_last_name: submission.submittedByLastName ?? null,
      submitted_by_position: submission.submittedByPosition ?? null,
      verification: submission.verification
        ? {
            declaration_version: submission.verification.declarationVersion,
            declaration_accepted: submission.verification.declarationAccepted,
            signature: submission.verification.signature,
          }
        : null,
      payload: submission.payload,
      camera_breakdown: (submission.cameraBreakdown ?? []).map((total) => ({
        camera_id: total.cameraId ?? null,
        camera_name: total.cameraName ?? null,
        entries: total.entries,
        exits: total.exits,
        peak_occupancy: total.peakOccupancy,
        unique_count: total.uniqueCount,
      })),
    })),
    cameras: (backup.cameras ?? []) as Record<string, unknown>[],
  };
}

/** Identifies a backup's contents and base, so an unchanged backup is not uploaded again. */
export function backupFingerprint(upload: ApiDesktopBackupUpload) {
  return fingerprintAtRevision(canonicalBackupContents(upload), upload.baseRevision ?? null);
}

function hasBackupContent(upload: ApiDesktopBackupUpload) {
  return Boolean(upload.doorwayCheckpoint || upload.days?.length || upload.drafts?.length || upload.submissions?.length || upload.cameras?.length);
}

function restoredSomething(result: LocalBackupRestoreResult) {
  return result.restored && result.days + result.drafts + result.submissions + result.cameras > 0;
}

const OUTDATED_LOCAL_SERVICE_MESSAGE = "The local ML service is out of date for cloud backup. Restart TANAW to update it.";

async function localServiceBaseUrl() {
  const status = await getMlServiceStatus();
  return status.baseUrl || DEFAULT_ML_SERVICE_BASE_URL;
}

/** Reads local data and checks it belongs to the session's establishment. */
async function exportForSession(session: BackupSession) {
  const baseUrl = await localServiceBaseUrl();
  assertSessionCurrent(session);
  const local = await exportLocalBackup(baseUrl);
  assertSessionCurrent(session);
  if (local.enterprise_id !== session.enterpriseId) throw new Error("Local data belongs to a different establishment.");
  if (local.schema_version !== 2 || local.doorway_checkpoint === undefined ||
      typeof local.ledger_id !== "string" || local.pending_upload === undefined) {
    throw new Error(OUTDATED_LOCAL_SERVICE_MESSAGE);
  }
  return { baseUrl, local };
}

async function fetchServerBackup(session: BackupSession): Promise<ApiDesktopBackup | null> {
  try {
    const backup = (await staffApi.get<ApiDesktopBackup | null>(apiPaths.desktopBackup, pinned(session))).data;
    assertSessionCurrent(session);
    if (backup && backup.enterpriseId !== session.enterpriseId) throw new Error("The server backup belongs to a different establishment.");
    return backup;
  } catch (error) {
    assertSessionCurrent(session);
    // A server without backups has nothing to restore; other failures retry later.
    if (isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

const backupWorkByEnterprise = new Map<string, Promise<unknown>>();

async function serializeBackupWork<T>(session: BackupSession, work: () => Promise<T>): Promise<T> {
  const previous = backupWorkByEnterprise.get(session.enterpriseId);
  const next = (previous ?? Promise.resolve()).catch(() => undefined).then(() => {
    assertSessionCurrent(session);
    return work();
  });
  backupWorkByEnterprise.set(session.enterpriseId, next);
  try {
    return await next;
  } finally {
    if (backupWorkByEnterprise.get(session.enterpriseId) === next) backupWorkByEnterprise.delete(session.enterpriseId);
  }
}

type LocalBackupScope = Awaited<ReturnType<typeof exportForSession>>;

function ledgerRequest(session: BackupSession, local: LocalBackup, pending = local.pending_upload): LocalBackupLedgerRequest {
  return {
    enterprise_id: session.enterpriseId,
    ledger_id: local.ledger_id,
    expected_revision: local.state.server_revision,
    expected_pending_upload: pending,
  };
}

async function acknowledgeBackup(session: BackupSession, scope: LocalBackupScope, revision: number | null, pending = scope.local.pending_upload) {
  assertSessionCurrent(session);
  await recordLocalBackupRevision(scope.baseUrl, { ...ledgerRequest(session, scope.local, pending), server_revision: revision });
}

type BackupReconciliation = {
  restored: LocalBackupRestoreResult | null;
  fingerprint?: string;
  pendingAtBase?: boolean;
};

async function reconcileBackup(session: BackupSession, scope: LocalBackupScope): Promise<BackupReconciliation> {
  const { baseUrl, local } = scope;
  const backup = await fetchServerBackup(session);
  const revision = backup?.revision ?? null;
  const expected = local.state.server_revision;
  const pending = local.pending_upload;

  if (revision !== null && expected !== null && revision < expected) {
    throw new Error("The server backup revision is older than the local backup revision.");
  }
  if (local.state.reconciled && revision === expected) {
    // A timed-out PUT can still arrive. Keep its marker until a revision resolves it
    // or the next PUT atomically replaces it at the same base.
    return pending ? { restored: null, pendingAtBase: true } : {
      restored: null,
      fingerprint: backup ? fingerprintAtRevision(canonicalBackupContents(backup), revision) : undefined,
    };
  }
  if (pending) {
    if (backup && backup.deviceId === pending.device_id && backup.revision === (pending.base_revision ?? 0) + 1 &&
        normalizeBackupTimestamp(backup.capturedAt) === normalizeBackupTimestamp(pending.captured_at)) {
      const contents = canonicalBackupContents(backup);
      if (await backupDigest(contents) === pending.digest) {
        await acknowledgeBackup(session, scope, backup.revision);
        return { restored: null, fingerprint: fingerprintAtRevision(contents, backup.revision) };
      }
    }
    await acknowledgeBackup(session, scope, revision);
    console.warn("Could not verify the pending desktop backup. Kept local data and reconciled the server revision.", revision);
    return { restored: null };
  }
  if (!backup) {
    await acknowledgeBackup(session, scope, null);
    return { restored: null };
  }

  assertSessionCurrent(session);
  const result = await restoreLocalBackup(baseUrl, toRestoreRequest(backup, session.enterpriseId, local.ledger_id, expected));
  return { restored: restoredSomething(result) ? result : null };
}

/** Reconciles with the current server copy and returns the records restored, if any. */
export function reconcileDesktopBackup(session: BackupSession): Promise<LocalBackupRestoreResult | null> {
  return serializeBackupWork(session, async () => (await reconcileBackup(session, await exportForSession(session))).restored);
}

/**
 * Uploads changed local data after resolving any outstanding attempt. The server
 * refuses an upload that was not based on the copy it holds.
 */
export function uploadDesktopBackup(session: BackupSession, lastFingerprint: string | null, now = new Date()): Promise<BackupUploadResult> {
  return serializeBackupWork(session, () => uploadBackup(session, lastFingerprint, now));
}

async function uploadBackup(session: BackupSession, lastFingerprint: string | null, now: Date): Promise<BackupUploadResult> {
  let scope = await exportForSession(session);
  if (scope.local.pending_upload) {
    const recovery = await reconcileBackup(session, scope);
    if (!recovery.pendingAtBase) {
      lastFingerprint = recovery.fingerprint ?? lastFingerprint;
      scope = await exportForSession(session);
      if (scope.local.pending_upload) return { status: "recovery_pending", fingerprint: lastFingerprint };
    }
  }

  const { baseUrl, local } = scope;
  if (!local.state.reconciled) return { status: "recovery_pending", fingerprint: lastFingerprint };

  const deviceId = getDesktopDeviceId(session.enterpriseId);
  const upload = toBackupUpload(local, deviceId, now);
  const baseRevision = upload.baseRevision ?? null;
  const contents = canonicalBackupContents(upload);
  const fingerprint = fingerprintAtRevision(contents, baseRevision);
  const previous = local.pending_upload;
  if (!previous && fingerprint === lastFingerprint) return { status: "unchanged", fingerprint };
  // Nothing set up here and nothing on the server: there is nothing to keep yet.
  if (!hasBackupContent(upload) && baseRevision === null) return { status: "unchanged", fingerprint: lastFingerprint };

  const digest = await backupDigest(contents);
  if (previous?.digest === digest && previous.device_id === deviceId) upload.capturedAt = previous.captured_at;
  const pending: LocalBackupPendingUpload = { device_id: deviceId, base_revision: baseRevision, captured_at: upload.capturedAt, digest };
  assertSessionCurrent(session);
  await recordLocalBackupPendingUpload(baseUrl, { ...ledgerRequest(session, local), pending_upload: pending });
  assertSessionCurrent(session);

  let summary: ApiDesktopBackupSummary;
  try {
    summary = (await staffApi.put<ApiDesktopBackupSummary>(apiPaths.desktopBackup, upload, pinned(session))).data;
  } catch (error) {
    assertSessionCurrent(session);
    if (!isAxiosError(error) || error.response?.status !== 409) throw error;
    // The server rejected this PUT. A prior timed-out attempt may still have committed.
    await recordLocalBackupPendingUpload(baseUrl, { ...ledgerRequest(session, local, pending), pending_upload: previous });
    return { status: "conflict", fingerprint: lastFingerprint };
  }

  assertSessionCurrent(session);
  if (summary.revision !== (baseRevision ?? 0) + 1) throw new Error("The saved desktop backup revision did not match its upload.");
  await acknowledgeBackup(session, scope, summary.revision, pending);
  return { status: "uploaded", fingerprint: fingerprintAtRevision(contents, summary.revision) };
}

export type DesktopBackupRunner = {
  /** Reconciles first when needed, then uploads a changed backup. Never throws. */
  run: () => Promise<void>;
  readonly reconciled: boolean;
  readonly lastBackupAt: number;
};

/**
 * The backup loop for one session. Recovery comes first: nothing is uploaded until
 * local data is reconciled with the server copy, so a slow or failed restore
 * followed by local edits cannot replace the only good copy. A conflict (another
 * computer saved first) sends the next run back through reconciliation.
 */
export function createDesktopBackupRunner(session: BackupSession, { onRestored }: { onRestored: (result: LocalBackupRestoreResult) => void }): DesktopBackupRunner {
  let reconciled = false;
  let running = false;
  let fingerprint: string | null = null;
  let lastBackupAt = 0;
  return {
    get reconciled() {
      return reconciled;
    },
    get lastBackupAt() {
      return lastBackupAt;
    },
    async run() {
      if (running || !isBackupSessionCurrent(session)) return;
      running = true;
      try {
        await serializeBackupWork(session, async () => {
          if (!reconciled) {
            const recovery = await reconcileBackup(session, await exportForSession(session));
            assertSessionCurrent(session);
            reconciled = true;
            fingerprint = recovery.fingerprint ?? fingerprint;
            if (recovery.restored) onRestored(recovery.restored);
          }
          const result = await uploadBackup(session, fingerprint, new Date());
          if (result.status === "conflict" || result.status === "recovery_pending") {
            reconciled = false;
            return;
          }
          fingerprint = result.fingerprint;
          lastBackupAt = Date.now();
        });
      } catch {
        // Offline, or the account changed: the desktop keeps working and the next run retries.
        reconciled = false;
      } finally {
        running = false;
      }
    },
  };
}

function fingerprintAtRevision(contents: string, revision: number | null) {
  return `${revision}:${contents}`;
}

async function backupDigest(contents: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(contents));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Pydantic emits typed timestamps with up to six fractional digits. */
function normalizeBackupTimestamp(timestamp: string) {
  const parts = /^(\d{4}-\d{2}-\d{2})[Tt ](\d{2}:\d{2})(?::(\d{2})(?:[.,](\d+))?)?([Zz]|[+-]\d{2}:?\d{2})?$/.exec(timestamp);
  if (!parts) return timestamp;
  const [, date, time, seconds = "00", fraction = "", zone] = parts;
  const micros = fraction.padEnd(6, "0").slice(0, 6);
  if (!zone) return `${date}T${time}:${seconds}.${micros}`;
  const instant = new Date(`${date}T${time}:${seconds}${zone.toUpperCase()}`);
  return Number.isNaN(instant.valueOf()) ? timestamp : instant.toISOString().replace(".000Z", `.${micros}Z`);
}

type BackupCamera = NonNullable<ApiDesktopBackupUpload["cameras"]>[number];
type BackupTripwires = NonNullable<BackupCamera["config"]["tripwires"]>;

function normalizeTripwire(wire: BackupTripwires["entry"]) {
  return { ...wire, points: wire.points ?? null, curve: wire.curve ?? null, sampledPoints: wire.sampledPoints ?? null };
}

function normalizeBackupCamera(camera: BackupCamera) {
  const { config } = camera;
  return {
    ...camera,
    zone: camera.zone ?? "",
    cameraBrand: camera.cameraBrand ?? "tapo",
    connectionProfile: camera.connectionProfile ?? null,
    rtspStream: camera.rtspStream ?? null,
    trackingConfidence: camera.trackingConfidence ?? null,
    reidMode: camera.reidMode ?? null,
    uniqueCountingMode: camera.uniqueCountingMode ?? null,
    config: {
      tripwire: config.tripwire ?? null,
      tripwires: config.tripwires ? {
        entry: normalizeTripwire(config.tripwires.entry),
        exit: normalizeTripwire(config.tripwires.exit),
      } : null,
      roi: config.roi ?? null,
      reverse: config.reverse ?? null,
    },
  };
}

/** Compare the server's validated fields, preserving list order and opaque JSON verbatim. */
function canonicalBackupContents(backup: Pick<ApiDesktopBackup, "schemaVersion" | "doorwayCheckpoint" | "days" | "drafts" | "submissions" | "cameras">) {
  const checkpoint = backup.doorwayCheckpoint;
  return stableStringify({
    schemaVersion: backup.schemaVersion,
    // Preserve the exact format-1 digest for in-flight uploads at cutover.
    ...(backup.schemaVersion === 2 && {
      doorwayCheckpoint: checkpoint ? { ...checkpoint, throughAt: normalizeBackupTimestamp(checkpoint.throughAt) } : null,
    }),
    days: (backup.days ?? []).map(({ businessDate, finalized, metrics }) => ({ businessDate, finalized, metrics })),
    drafts: (backup.drafts ?? []).map(({ draftKey, period, reportId, payload, updatedAt }) => ({
      draftKey, period, reportId: reportId ?? null, payload, updatedAt: normalizeBackupTimestamp(updatedAt),
    })),
    submissions: (backup.submissions ?? []).map((submission) => ({
      ...submission,
      submittedAt: normalizeBackupTimestamp(submission.submittedAt),
      entries: submission.entries ?? null,
      exits: submission.exits ?? null,
      peakOccupancy: submission.peakOccupancy ?? null,
      uniqueCount: submission.uniqueCount ?? 0,
      notes: submission.notes ?? null,
      cameraBreakdown: (submission.cameraBreakdown ?? []).map((total) => ({
        ...total, cameraId: total.cameraId ?? null, cameraName: total.cameraName ?? null,
      })),
    })),
    cameras: (backup.cameras ?? []).map(normalizeBackupCamera),
  });
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

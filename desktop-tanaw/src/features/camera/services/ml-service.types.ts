import type { EstablishmentSummary } from "./establishment.types";

export type TelemetryWatermark = {
  enterprise_id: string;
  ledger_id: string;
  event_id_through: string;
};

export type LocalTelemetrySnapshot = {
  watermark: TelemetryWatermark;
  summary: EstablishmentSummary;
  current_occupancy: number | null;
  unsubmitted_events: number;
  unsynced_events: number;
};

export type PendingLocalReportPage = {
  submissions: LocalReportSubmissionRecord[];
  next_after: string | null;
};

export type MlServiceStatus = {
  baseUrl: string;
  desktopBuild: string;
  desktopVersion: string;
  error: string | null;
  packaged: boolean;
  pid: number | null;
  running: boolean;
};

export type MlHealth = {
  status: "ok";
  service_version: string;
  api_contract_version: number;
  tripwire_hot_update: boolean;
  running: boolean;
  error: string | null;
  model_loaded: boolean;
  model_ready: boolean;
  model_loading: boolean;
  device: string | null;
  model_path: string | null;
  reid_model_loaded: boolean;
  reid_model_ready: boolean;
  reid_model_loading: boolean;
  reid_status: string | null;
  reid_model_path: string | null;
  reid_error: string | null;
  reid_average_inference_ms: number | null;
  reid_providers: string[];
  reid_gallery_size: number;
  reid_provisional_gallery_size: number;
  reid_quality_gallery_size: number;
  reid_business_date: string | null;
  reid_last_cleanup_at: string | null;
  quality_reid_model_loaded: boolean;
  quality_reid_model_ready: boolean;
  quality_reid_model_loading: boolean;
  quality_reid_status: string | null;
  quality_reid_model_path: string | null;
  quality_reid_error: string | null;
  quality_reid_average_inference_ms: number | null;
  quality_reid_providers: string[];
  quality_reid_queue_depth: number;
  quality_reid_tasks_pending: number;
  quality_reid_tasks_dropped: number;
  quality_reid_tasks_completed: number;
  quality_reid_tasks_failed: number;
  quality_reid_tasks_empty: number;
  quality_reid_evidence_degraded: boolean;
  quality_reid_worker_p50_ms: number | null;
  quality_reid_worker_p95_ms: number | null;
  processing_profile: string | null;
  requested_processing_profile: string | null;
  normalized_processing_profile: string | null;
  effective_processing_profile: string | null;
  model_profile: string | null;
  model_name: string | null;
  selected_model: string | null;
  selected_runtime: string | null;
  runtime_backend: string | null;
  runtime_device: string | null;
  requested_runtime: string | null;
  selection_reason: string | null;
  fallback_reason: string | null;
  fallback_chain: string[];
  detector_image_size: number | null;
  detector_max_detections: number | null;
  target_processing_fps: number | null;
  detector_p50_ms: number | null;
  detector_p95_ms: number | null;
  detector_lock_wait_p50_ms?: number | null;
  detector_lock_wait_p95_ms?: number | null;
  detector_inference_p50_ms?: number | null;
  detector_inference_p95_ms?: number | null;
  analytics_fps: number | null;
  processing_frame_age_ms: number | null;
  processing_latency_ms?: number | null;
  /** Analysing below the rate the recorded evaluations cover, for at least 30 seconds. */
  low_processing_rate?: boolean;
  processing_frames_skipped: number;
  raw_frame_id: number;
  processed_frame_id: number;
  stream_frame_id: number;
  stream_generation?: number | null;
  raw_frame_stale_ms: number | null;
  processed_frame_stale_ms: number | null;
  stream_frame_stale_ms: number | null;
  reid_queue_depth: number;
  reid_tasks_pending: number;
  reid_tasks_dropped: number;
  reid_tasks_completed: number;
  reid_tasks_failed: number;
  reid_tasks_empty: number;
  reid_evidence_degraded: boolean;
  reid_worker_p50_ms: number | null;
  reid_worker_p95_ms: number | null;
  identity_active_tracks: number;
  identity_stitches: number;
  identity_splits: number;
  identity_active_swaps: number;
  identity_pending_swaps: number;
  reid_results_stale: number;
  estimated_unique_count: number;
  confirmed_unique_count: number;
  degraded_unique_count: number;
  pending_unique_entries: number;
  repeat_entry_count: number;
  tracking_confidence: number | null;
  counting_confidence: number | null;
  reid_mode: string | null;
  effective_reid_mode: string | null;
  unique_counting_mode: string | null;
  requested_tracker: string | null;
  effective_tracker: string | null;
  tracker_profile: string | null;
  tracker_config_path: string | null;
  detector_model_availability: Record<string, unknown>;
  reid_model_availability: Record<string, unknown>;
  runtime_capabilities: Record<string, unknown>;
  reid_tasks_cleared: number;
  reid_worker_alive: boolean;
  quality_reid_tasks_cleared: number;
  quality_reid_worker_alive: boolean;
  active_camera_count: number;
  max_configured_cameras: number;
  max_concurrent_cameras: number;
};

export type MlCounts = {
  entry: number | null;
  exit: number | null;
  occupancy: number;
  running: boolean;
  status: string;
  started_at: string | null;
  error: string | null;
};

export type MlDetectionTrack = {
  track_id: number;
  source_track_id: number;
  bbox: [number, number, number, number];
  confidence: number;
  centroid: [number, number];
  trigger_point?: [number, number];
  direction: string | null;
  visitor_id: string | null;
  is_unique_entry: boolean | null;
  reid_score: number | null;
  reid_decision: string | null;
  identity_confidence: string | null;
  inside_roi: boolean | null;
  counting_eligible: boolean | null;
  identity_state: string | null;
  identity_score: number | null;
  identity_source: string | null;
  counting_debug: Record<string, unknown> | null;
};

export type MlDetections = {
  running: boolean;
  status: string;
  error: string | null;
  frame_width: number | null;
  frame_height: number | null;
  tracks: MlDetectionTrack[];
};

export type MlSession = {
  running: boolean;
  status: string;
  error: string | null;
  camera_id: number | null;
  camera_name: string | null;
  camera_config: Record<string, unknown> | null;
  counts: MlCounts;
  updated_at: string | null;
};

export type MlCameraLiveState = {
  enterprise_id: string;
  camera_id: number;
  counts: MlCounts;
  detections: MlDetections;
  health: MlHealth;
  session: MlSession;
};

export type MlCameraStates = {
  enterprise_id: string;
  enterprise_occupancy: number;
  active_camera_count: number;
  max_configured_cameras: number;
  max_concurrent_cameras: number;
  pending_camera_ids: number[];
  cameras: MlCameraLiveState[];
};

export type MlCameraLiveEnvelope = { type: "camera.states"; data: MlCameraStates } | { type: "heartbeat" };

export type MlEnterpriseContext = {
  enterprise_id: string;
  enterprise_name: string | null;
  changed: boolean;
  session_restored: boolean;
};

export type LocalMetricsSummary = {
  entries: number;
  exits: number;
  peak_occupancy: number;
  current_occupancy: number;
  unique_count: number;
  estimated_unique_count: number;
  confirmed_unique_count: number;
  degraded_unique_count: number;
  pending_unique_entries: number;
  repeat_entry_count: number;
  occupancy_correction_delta: number;
  total_events: number;
  unsubmitted_events: number;
  unsynced_events: number;
  first_event_at: string | null;
  last_event_at: string | null;
  period?: string | null;
};

export type LocalHourlyDensityPoint = {
  time: string;
  occupancy: number;
  entry: number;
  exit: number;
  unique: number;
};

export type LocalHistoricalMetricsPoint = {
  label: string;
  visitors: number;
  entries: number;
  exits: number;
  peak_occupancy: number;
  current_occupancy: number;
};

export type LocalMetricsHistory = {
  hourly_density: LocalHourlyDensityPoint[];
  historical: {
    Today: LocalHistoricalMetricsPoint[];
    Week: LocalHistoricalMetricsPoint[];
    Month: LocalHistoricalMetricsPoint[];
  };
};

/** The declaration a report's sender ticked and their signature, as this computer saved them. */
export type LocalReportVerification = {
  declaration_version: string;
  declaration_accepted: boolean;
  signature: import("../../../types/enterprise").ReportSignature;
};

export type LocalReportSubmission = {
  entries: number | null;
  exits: number | null;
  peak_occupancy: number | null;
  unique_count: number;
  period: string;
  payload: Record<string, unknown>;
  counting: import("./establishment.types").EstablishmentSummary;
  report_id: string;
  submission_id: string;
  submitted_at: string;
  /** The person the report names as responsible for it. */
  submitted_by_name?: string | null;
  /** The first and last name; null for a report saved with one full name. */
  submitted_by_first_name?: string | null;
  submitted_by_last_name?: string | null;
  submitted_by_position?: string | null;
  /** The declaration they acknowledged and their signature. */
  verification?: LocalReportVerification | null;
  sync_status: string;
  camera_breakdown: LocalReportCameraTotal[];
};

export type LocalReportCameraTotal = {
  camera_id: number | null;
  camera_name: string | null;
  entries: number;
  exits: number;
  peak_occupancy: number;
  unique_count: number;
  total_events: number;
};

export type LocalReportSubmissionRecord = {
  report_id: string;
  submission_id: string;
  period: string;
  submitted_at: string;
  entries: number | null;
  exits: number | null;
  peak_occupancy: number | null;
  unique_count: number;
  notes: string | null;
  /** Who the report names as responsible; null for a report saved before TANAW asked. */
  submitted_by_name?: string | null;
  /** The first and last name; null for a report saved with one full name. */
  submitted_by_first_name?: string | null;
  submitted_by_last_name?: string | null;
  submitted_by_position?: string | null;
  /** The declaration acknowledged and the signature; null for a report saved before TANAW asked. */
  verification?: LocalReportVerification | null;
  payload: Record<string, unknown>;
  sync_status: string;
  synced_at: string | null;
  raw_purged_at?: string | null;
  /** TANAW's reason for refusing the upload, when it gave one. */
  rejection_reason?: string | null;
  /** Set once this refused report was reopened to be fixed; it stays saved as history. */
  reopened_at?: string | null;
  camera_breakdown: LocalReportCameraTotal[];
};

export type LocalReportDraft = {
  draft_key: string;
  period: string;
  report_id: string | null;
  payload: Record<string, unknown>;
  updated_at: string;
};

export type LocalBackupDay = {
  business_date: string;
  finalized: boolean;
  metrics: Record<string, unknown>;
};

export type LocalBackupCameraTotal = {
  camera_id: number | null;
  camera_name: string | null;
  entries: number;
  exits: number;
  peak_occupancy: number;
  unique_count: number;
};

/** A submitted report still waiting to upload, kept with its original IDs. */
export type LocalBackupSubmission = {
  report_id: string;
  submission_id: string;
  period: string;
  submitted_at: string;
  entries: number | null;
  exits: number | null;
  peak_occupancy: number | null;
  unique_count: number;
  notes: string | null;
  /** Who the report names as responsible; null for a report saved before TANAW asked. */
  submitted_by_name?: string | null;
  /** The first and last name; null for a report saved with one full name. */
  submitted_by_first_name?: string | null;
  submitted_by_last_name?: string | null;
  submitted_by_position?: string | null;
  /** The declaration acknowledged and the signature, so a restored report uploads as signed. */
  verification?: LocalReportVerification | null;
  payload: Record<string, unknown>;
  camera_breakdown: LocalBackupCameraTotal[];
};

/** Whether local data was reconciled with the server copy, and the server revision seen last. */
export type LocalBackupState = {
  reconciled: boolean;
  server_revision: number | null;
};

export type LocalBackupPendingUpload = {
  device_id: string;
  base_revision: number | null;
  captured_at: string;
  digest: string;
};

export type DoorwayCheckpoint = {
  version: 1;
  business_date: string;
  balance: number;
  through_at: string;
};

/** Unsubmitted report data and allowlisted camera settings that the server keeps as a backup. */
export type LocalBackup = {
  enterprise_id: string | null;
  schema_version: 2;
  doorway_checkpoint: DoorwayCheckpoint | null;
  state: LocalBackupState;
  ledger_id: string;
  pending_upload: LocalBackupPendingUpload | null;
  days: LocalBackupDay[];
  drafts: LocalReportDraft[];
  submissions: LocalBackupSubmission[];
  cameras: Record<string, unknown>[];
};

export type LocalBackupRestoreRequest = {
  enterprise_id: string;
  /** The ledger of the export the restore was decided from. */
  ledger_id: string;
  expected_revision: number | null;
  server_revision: number;
  schema_version: 1 | 2;
  doorway_checkpoint: DoorwayCheckpoint | null;
  days: LocalBackupDay[];
  drafts: LocalReportDraft[];
  submissions: LocalBackupSubmission[];
  cameras: Record<string, unknown>[];
};

export type LocalBackupRestoreResult = {
  restored: boolean;
  days: number;
  drafts: number;
  submissions: number;
  cameras: number;
  custom_cameras: number;
};

export type LocalBackupLedgerRequest = {
  enterprise_id: string;
  ledger_id: string;
  expected_revision: number | null;
  expected_pending_upload: LocalBackupPendingUpload | null;
};

export type LocalBackupPendingUploadRequest = LocalBackupLedgerRequest & {
  pending_upload: LocalBackupPendingUpload | null;
};

export type LocalBackupRevisionRequest = LocalBackupLedgerRequest & {
  server_revision: number | null;
};

export type CameraTestResult = {
  ok: boolean;
  message: string;
  /** The working, credential-free stream address TANAW chose for this camera. */
  stream_url?: string | null;
  width?: number | null;
  height?: number | null;
  /** Why a failed test failed; absent when it passed or the service could not tell. */
  reason?: CameraConnectionFailureReason | null;
};

export type CameraConnectionFailureReason = "unreachable" | "auth_failed" | "stream_not_found" | "unknown";

export type MlServiceErrorCode =
  | "service_unavailable"
  | "route_unavailable"
  | "camera_not_found"
  | "invalid_camera_configuration"
  | "stream_unavailable"
  | "pipeline_start_failed"
  | "capacity_limit"
  | "camera_configuration_limit"
  | "camera_not_active"
  | "tripwire_persistence_failed"
  | "tripwire_worker_update_failed"
  | "service_shutting_down"
  | "local_database_reset_required"
  | "request_timeout"
  | "unknown";

export class MlServiceRequestError extends Error {
  constructor(
    public readonly code: MlServiceErrorCode,
    message: string,
    public readonly status: number | null = null,
  ) {
    super(message);
    this.name = "MlServiceRequestError";
  }
}

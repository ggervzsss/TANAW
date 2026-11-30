from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request

from app.api.dependencies import registry
from app.config.report_config import (
    LocalBackupPendingUpload,
    LocalBackupPendingUploadRequest,
    LocalBackupResponse,
    LocalBackupRestoreRequest,
    LocalBackupRestoreResponse,
    LocalBackupRevisionRequest,
    LocalBackupState,
    OccupancyCorrectionRequest,
    OccupancyCorrectionResponse,
    PendingReportPage,
    ReportDraftRequest,
    ReportDraftResponse,
    ReportRawDataPurgeResponse,
    ReportSubmissionRecordResponse,
    ReportSubmissionRequest,
    ReportSubmissionResponse,
    ReportUploadRejectedRequest,
    SamplePrepareRequest,
    SamplePrepareResponse,
    SyncMarkResponse,
    TelemetrySnapshot,
    TelemetryWatermark,
)
from app.storage.local_database import LocalDatabase
from app.storage.repositories.local_backup_repository import (
    record_server_revision,
    set_pending_upload,
)

router = APIRouter(tags=["reporting"])


@router.post("/occupancy/correction", response_model=OccupancyCorrectionResponse)
def record_occupancy_correction(
    payload: OccupancyCorrectionRequest, request: Request
) -> OccupancyCorrectionResponse:
    try:
        return OccupancyCorrectionResponse(
            **registry(request).record_occupancy_correction(
                new_occupancy=payload.new_occupancy,
                reason=payload.reason,
                actor_id=payload.actor_id,
                actor_name=payload.actor_name,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/occupancy/corrections", response_model=list[OccupancyCorrectionResponse])
def occupancy_corrections(request: Request, limit: int = 100) -> list[OccupancyCorrectionResponse]:
    return [
        OccupancyCorrectionResponse(**correction)
        for correction in registry(request).occupancy_corrections(limit=limit)
    ]


@router.post("/reports/local-submit", response_model=ReportSubmissionResponse)
def record_local_report_submission(
    payload: ReportSubmissionRequest, request: Request
) -> ReportSubmissionResponse:
    try:
        return ReportSubmissionResponse(
            **registry(request).record_report_submission(
                payload.report_id,
                payload.period,
                payload.notes,
                payload.payload,
                metrics=payload.metrics.model_dump() if payload.metrics else None,
                request_id=str(payload.request_id) if payload.request_id else None,
                expected_snapshot_version=payload.expected_snapshot_version,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/reports/local", response_model=list[ReportSubmissionRecordResponse])
def list_local_report_submissions(
    request: Request, limit: int = 100
) -> list[ReportSubmissionRecordResponse]:
    return [
        ReportSubmissionRecordResponse(**submission)
        for submission in registry(request).list_report_submissions(limit=limit)
    ]


@router.get("/reports/local/pending", response_model=PendingReportPage)
def list_pending_local_reports(
    request: Request, enterprise_id: str, limit: int = 100, after: str = ""
) -> PendingReportPage:
    try:
        return PendingReportPage.model_validate(
            registry(request).list_pending_report_submissions(enterprise_id, limit, after)
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get(
    "/reports/local/{report_id}/submissions/{submission_id}",
    response_model=ReportSubmissionRecordResponse | None,
)
def get_local_report_submission(
    report_id: str, submission_id: str, request: Request, enterprise_id: str
) -> ReportSubmissionRecordResponse | None:
    try:
        submission = registry(request).get_report_submission(
            enterprise_id, report_id, submission_id
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return ReportSubmissionRecordResponse(**submission) if submission is not None else None


@router.get("/reports/drafts/{draft_key}", response_model=ReportDraftResponse | None)
def get_report_draft(draft_key: str, request: Request) -> ReportDraftResponse | None:
    draft = registry(request).get_report_draft(draft_key)
    return ReportDraftResponse(**draft) if draft is not None else None


@router.put("/reports/drafts/{draft_key}", response_model=ReportDraftResponse)
def save_report_draft(
    draft_key: str, payload: ReportDraftRequest, request: Request
) -> ReportDraftResponse:
    return ReportDraftResponse(
        **registry(request).save_report_draft(
            draft_key=draft_key,
            period=payload.period,
            report_id=payload.report_id,
            payload=payload.payload,
        )
    )


@router.delete("/reports/drafts/{draft_key}", response_model=SyncMarkResponse)
def delete_report_draft(draft_key: str, request: Request) -> SyncMarkResponse:
    return SyncMarkResponse(updated=1 if registry(request).delete_report_draft(draft_key) else 0)


@router.post(
    "/reports/local/{report_id}/submissions/{submission_id}/synced",
    response_model=SyncMarkResponse,
)
def mark_local_report_synced(
    report_id: str, submission_id: str, request: Request, enterprise_id: str
) -> SyncMarkResponse:
    try:
        updated = registry(request).mark_report_synced(enterprise_id, report_id, submission_id)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return SyncMarkResponse(updated=int(updated))


@router.post(
    "/reports/local/{report_id}/submissions/{submission_id}/upload-rejected",
    response_model=SyncMarkResponse,
)
def mark_local_report_upload_rejected(
    report_id: str,
    submission_id: str,
    request: Request,
    enterprise_id: str,
    payload: ReportUploadRejectedRequest | None = None,
) -> SyncMarkResponse:
    """Stop retrying a submission the backend refused; the report stays saved on this device.

    The backend's reason, when given, is kept so the person can see what to fix.
    """
    reason = payload.reason if payload else None
    try:
        updated = registry(request).mark_report_upload_rejected(
            enterprise_id, report_id, submission_id, reason
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return SyncMarkResponse(updated=int(updated))


@router.post(
    "/reports/local/{report_id}/reopen",
    response_model=ReportSubmissionRecordResponse,
)
def reopen_local_report_submission(
    report_id: str, request: Request
) -> ReportSubmissionRecordResponse:
    """Reopen a report TANAW refused, so the person can fix it and send it again.

    The person chooses this; nothing is sent until they send the fixed report.
    """
    try:
        return ReportSubmissionRecordResponse(
            **registry(request).reopen_report_submission(report_id)
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/reports/local/{report_id}/purge-raw", response_model=ReportRawDataPurgeResponse)
def purge_local_report_raw_events(
    report_id: str, request: Request, enterprise_id: str
) -> ReportRawDataPurgeResponse:
    try:
        return ReportRawDataPurgeResponse(
            **registry(request).purge_report_raw_events(report_id, enterprise_id)
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/metrics/telemetry-snapshot", response_model=TelemetrySnapshot)
def telemetry_snapshot(
    request: Request, enterprise_id: str, start: datetime, end: datetime
) -> TelemetrySnapshot:
    try:
        snapshot = registry(request).telemetry_snapshot(enterprise_id, start, end)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return TelemetrySnapshot(**snapshot)


@router.post("/metrics/mark-synced", response_model=SyncMarkResponse)
def mark_local_events_synced(payload: TelemetryWatermark, request: Request) -> SyncMarkResponse:
    try:
        updated = registry(request).mark_events_synced(
            payload.enterprise_id, payload.ledger_id, int(payload.event_id_through)
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return SyncMarkResponse(updated=updated)


@router.get("/backup/local", response_model=LocalBackupResponse)
def export_local_backup(request: Request) -> LocalBackupResponse:
    try:
        return LocalBackupResponse(**registry(request).export_local_backup())
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/backup/local/ledger/restore", response_model=LocalBackupRestoreResponse)
def restore_local_backup(
    payload: LocalBackupRestoreRequest, request: Request
) -> LocalBackupRestoreResponse:
    """Merge the server backup into this computer's local data, keeping what is already here."""
    try:
        return LocalBackupRestoreResponse(
            **registry(request).restore_local_backup(
                enterprise_id=payload.enterprise_id,
                ledger_id=payload.ledger_id,
                expected_revision=payload.expected_revision,
                server_revision=payload.server_revision,
                days=[day.model_dump(mode="json") for day in payload.days],
                drafts=[draft.model_dump(mode="json") for draft in payload.drafts],
                submissions=[item.model_dump(mode="json") for item in payload.submissions],
                cameras=payload.cameras,
                doorway_checkpoint=payload.doorway_checkpoint,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


def _backup_database(request: Request, enterprise_id: str) -> LocalDatabase:
    database = registry(request).establishment_repository().database
    if database.enterprise_id != enterprise_id:
        raise ValueError("The desktop is bound to a different establishment.")
    return database


@router.post("/backup/local/ledger/pending", response_model=LocalBackupPendingUpload | None)
def record_local_backup_pending(
    payload: LocalBackupPendingUploadRequest, request: Request
) -> LocalBackupPendingUpload | None:
    try:
        return set_pending_upload(
            _backup_database(request, payload.enterprise_id),
            ledger_id=payload.ledger_id,
            expected_revision=payload.expected_revision,
            expected_pending_upload=payload.expected_pending_upload,
            pending_upload=payload.pending_upload,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/backup/local/ledger/revision", response_model=LocalBackupState)
def record_local_backup_revision(
    payload: LocalBackupRevisionRequest, request: Request
) -> LocalBackupState:
    """Record that local data is reconciled with a server backup revision."""
    try:
        return LocalBackupState(
            **record_server_revision(
                _backup_database(request, payload.enterprise_id),
                ledger_id=payload.ledger_id,
                expected_revision=payload.expected_revision,
                expected_pending_upload=payload.expected_pending_upload,
                server_revision=payload.server_revision,
                now=datetime.now(UTC),
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/sample/prepare", response_model=SamplePrepareResponse)
def prepare_sample_counts(payload: SamplePrepareRequest, request: Request) -> SamplePrepareResponse:
    try:
        return SamplePrepareResponse(
            **registry(request).prepare_sample_counts(
                report_id=payload.report_id,
                enterprise_id=payload.enterprise_id,
                enterprise_name=payload.enterprise_name,
                entries=payload.entries,
                exits=payload.exits,
                unique_count=payload.unique_count,
                period=payload.period,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

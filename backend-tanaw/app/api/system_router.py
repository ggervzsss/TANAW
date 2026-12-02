from typing import cast

from fastapi import APIRouter, Request, status
from starlette.responses import JSONResponse

from app.core.config import Settings
from app.features.mail.runtime import email_runtime_ready
from app.features.mail.worker import email_outbox_worker_ready
from app.features.maintenance.runtime import retention_cleanup_worker_ready
from app.features.realtime.runtime import realtime_runtime_ready

router = APIRouter()


def _settings(request: Request) -> Settings:
    return cast(Settings, request.app.state.settings)


def _readiness(ready: bool) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_200_OK if ready else status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"status": "ready" if ready else "not_ready"},
    )


@router.get("/health")
@router.head("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready/email")
@router.head("/ready/email")
async def email_readiness(request: Request) -> JSONResponse:
    # Readiness is public, so it says only whether the service is ready: no provider, delivery
    # mode or connection counts for an outsider to learn from.
    ready = email_runtime_ready(_settings(request)) and email_outbox_worker_ready()
    return _readiness(ready)


@router.get("/ready/maintenance")
@router.head("/ready/maintenance")
async def maintenance_readiness() -> JSONResponse:
    return _readiness(retention_cleanup_worker_ready())


@router.get("/ready/realtime")
@router.head("/ready/realtime")
async def realtime_readiness() -> JSONResponse:
    return _readiness(realtime_runtime_ready())

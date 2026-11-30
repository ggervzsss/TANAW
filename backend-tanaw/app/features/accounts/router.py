"""Account-management router composition."""

from fastapi import APIRouter

from app.features.accounts.api_helpers import ensure_account_can_deactivate
from app.features.accounts.enterprise_router import router as enterprise_router
from app.features.accounts.hours_router import router as hours_router
from app.features.accounts.lgu_router import router as lgu_router
from app.features.accounts.lgu_router import update_lgu_account
from app.features.accounts.requests_router import router as requests_router
from app.features.accounts.requests_router import update_account_status

router = APIRouter()
router.include_router(lgu_router)
router.include_router(enterprise_router)
router.include_router(requests_router)
router.include_router(hours_router)

__all__ = [
    "ensure_account_can_deactivate",
    "router",
    "update_account_status",
    "update_lgu_account",
]

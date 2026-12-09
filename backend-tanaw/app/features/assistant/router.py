from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.features.accounts.dependencies import require_roles
from app.features.accounts.models import Account
from app.features.assistant.schemas import AssistantQuestion, AssistantReply, AssistantSuggestions
from app.features.assistant.service import answer_question
from app.features.assistant.suggestions import SUGGESTIONS

router = APIRouter(prefix="/operational/assistant", tags=["assistant"])

AdminAccount = Annotated[Account, Depends(require_roles({"admin"}))]


@router.get("/suggestions", response_model=AssistantSuggestions)
async def get_suggestions(_: AdminAccount) -> AssistantSuggestions:
    """Questions to start with, in English and Tagalog."""
    return AssistantSuggestions(en=list(SUGGESTIONS["en"]), tl=list(SUGGESTIONS["tl"]))


@router.post("/questions", response_model=AssistantReply)
async def ask_question(
    payload: AssistantQuestion,
    account: AdminAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> AssistantReply:
    """Answer an Admin's question about San Pedro's establishments from TANAW's own records."""
    return await answer_question(db, account, payload)

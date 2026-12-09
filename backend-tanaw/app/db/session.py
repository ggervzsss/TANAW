from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


def create_database_engine(database_url: str) -> AsyncEngine:
    """The API's connection pool.

    A hosted database or its pooler closes connections that sit idle (and all of them when it
    scales down or restarts). Each pooled connection is checked as it is handed out, so the next
    request reconnects instead of failing on a dropped connection; the check is one round trip.
    """
    return create_async_engine(
        database_url, echo=False, pool_pre_ping=True, connect_args={"timeout": 5}
    )


settings = get_settings()
engine = create_database_engine(settings.database_url)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_db() -> AsyncGenerator[AsyncSession]:
    """Provide one atomic transaction for each HTTP request.

    Declare it as ``Depends(get_db, scope="function")``: FastAPI then commits before it sends the
    response. With the default request scope the commit runs after the response is out, so a
    client could act on a reply (a new session's token, say) before its rows exist, and would
    see success for a transaction whose commit then failed."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except BaseException:
            await session.rollback()
            raise

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from app.db.session import create_database_engine
from tests.support.postgres import postgres_test_database_url


async def _backend_pid(engine: AsyncEngine) -> int:
    async with engine.connect() as connection:
        return int((await connection.execute(text("select pg_backend_pid()"))).scalar_one())


async def _terminate(database_url: str, pid: int) -> None:
    """End a pooled connection from the server side, as a hosted database ends idle ones."""
    admin = create_async_engine(database_url, poolclass=NullPool)
    try:
        async with admin.connect() as connection:
            await connection.execute(text("select pg_terminate_backend(:pid)"), {"pid": pid})
    finally:
        await admin.dispose()


@pytest.mark.asyncio
async def test_a_connection_the_database_closed_is_replaced_before_a_request_uses_it() -> None:
    database_url = postgres_test_database_url()
    engine = create_database_engine(database_url)
    try:
        closed_pid = await _backend_pid(engine)
        await _terminate(database_url, closed_pid)

        assert await _backend_pid(engine) != closed_pid
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_without_the_check_the_next_request_fails_on_the_closed_connection() -> None:
    database_url = postgres_test_database_url()
    unchecked = create_async_engine(database_url)
    try:
        closed_pid = await _backend_pid(unchecked)
        await _terminate(database_url, closed_pid)

        with pytest.raises(DBAPIError):
            await _backend_pid(unchecked)
    finally:
        await unchecked.dispose()

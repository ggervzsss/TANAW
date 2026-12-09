from unittest.mock import AsyncMock

import pytest
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute

import app.db.session as session_module


class SessionContext:
    def __init__(self, session: AsyncMock) -> None:
        self.session = session

    async def __aenter__(self) -> AsyncMock:
        return self.session

    async def __aexit__(self, *_: object) -> None:
        return None


@pytest.mark.asyncio
async def test_request_session_commits_after_success(monkeypatch: pytest.MonkeyPatch) -> None:
    session = AsyncMock()
    monkeypatch.setattr(session_module, "AsyncSessionLocal", lambda: SessionContext(session))

    dependency = session_module.get_db()

    assert await anext(dependency) is session
    with pytest.raises(StopAsyncIteration):
        await anext(dependency)

    session.commit.assert_awaited_once()
    session.rollback.assert_not_awaited()


@pytest.mark.asyncio
async def test_request_session_rolls_back_after_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    session = AsyncMock()
    monkeypatch.setattr(session_module, "AsyncSessionLocal", lambda: SessionContext(session))

    dependency = session_module.get_db()
    assert await anext(dependency) is session

    with pytest.raises(RuntimeError, match="request failed"):
        await dependency.athrow(RuntimeError("request failed"))

    session.rollback.assert_awaited_once()
    session.commit.assert_not_awaited()


def _database_dependencies(dependant: Dependant) -> list[Dependant]:
    found = [dependant] if dependant.call is session_module.get_db else []
    for child in dependant.dependencies:
        found += _database_dependencies(child)
    return found


def test_every_route_commits_before_its_response_is_sent() -> None:
    # A request-scoped get_db commits after the response is sent: a browser that signs in and
    # at once asks for its settings was refused, because its new session was not yet committed.
    from app.main import app

    routes = [route for route in app.routes if isinstance(route, APIRoute)]
    database = [
        dependency for route in routes for dependency in _database_dependencies(route.dependant)
    ]
    assert database
    request_scoped = sorted(
        {
            route.path
            for route in routes
            for dependency in _database_dependencies(route.dependant)
            if dependency.scope != "function"
        }
    )
    assert request_scoped == []

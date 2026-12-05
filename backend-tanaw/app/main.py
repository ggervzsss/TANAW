from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.api.router import api_router
from app.api.system_router import router as system_router
from app.core.config import Settings, get_settings
from app.core.http_security import ResponseCompressionMiddleware, SecurityHeadersMiddleware
from app.core.request_context import RequestContextMiddleware
from app.db.migrations import validate_database_migration_head
from app.db.session import AsyncSessionLocal, engine
from app.features.accounts.location_search_runtime import (
    close_location_search_runtime,
    initialize_location_search_runtime,
)
from app.features.accounts.seed import seed_default_accounts
from app.features.mail.runtime import close_email_runtime, initialize_email_runtime
from app.features.mail.worker import start_email_outbox_worker, stop_email_outbox_worker
from app.features.maintenance.runtime import (
    start_retention_cleanup_worker,
    stop_retention_cleanup_worker,
)
from app.features.monitoring.runtime import start_monitoring_worker, stop_monitoring_worker
from app.features.realtime.runtime import start_realtime_runtime, stop_realtime_runtime

# PUT is needed by the desktop backup upload; OPTIONS answers preflights.
CORS_ALLOWED_METHODS = ("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
CORS_ALLOWED_HEADERS = ("Authorization", "Content-Type")
# Browsers cache each URL's preflight for this long (Chromium caps it at 2 hours). Every portal
# request sends Authorization, so without it each new URL costs an extra OPTIONS round trip.
CORS_PREFLIGHT_MAX_AGE_SECONDS = 7200


def create_lifespan(
    settings: Settings,
    database_engine: AsyncEngine,
    session_factory: async_sessionmaker[AsyncSession],
) -> Callable[[FastAPI], AbstractAsyncContextManager[None]]:
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        async with database_engine.connect() as connection:
            await validate_database_migration_head(connection)

        async with session_factory() as session:
            await seed_default_accounts(session)

        await initialize_email_runtime(settings)
        await initialize_location_search_runtime(settings)
        await start_email_outbox_worker(settings)
        await start_retention_cleanup_worker(settings)
        await start_monitoring_worker(session_factory)
        await start_realtime_runtime(settings)
        try:
            yield
        finally:
            await stop_realtime_runtime()
            await stop_monitoring_worker()
            await stop_retention_cleanup_worker()
            await stop_email_outbox_worker()
            await close_email_runtime()
            await close_location_search_runtime()

    return lifespan


def create_app(
    *,
    settings: Settings | None = None,
    database_engine: AsyncEngine = engine,
    session_factory: async_sessionmaker[AsyncSession] = AsyncSessionLocal,
) -> FastAPI:
    resolved_settings = settings or get_settings()
    # Production serves no interactive docs or schema: they map every endpoint for anyone. The
    # contract export still builds the schema in code through application.openapi().
    public_docs = not resolved_settings.is_production
    application = FastAPI(
        title=resolved_settings.app_name,
        lifespan=create_lifespan(resolved_settings, database_engine, session_factory),
        docs_url="/docs" if public_docs else None,
        redoc_url="/redoc" if public_docs else None,
        openapi_url="/openapi.json" if public_docs else None,
    )
    application.state.settings = resolved_settings
    # The last middleware added runs first. Compression sits innermost, so the CORS and security
    # headers land on the compressed response.
    application.add_middleware(ResponseCompressionMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=list(CORS_ALLOWED_METHODS),
        allow_headers=list(CORS_ALLOWED_HEADERS),
        max_age=CORS_PREFLIGHT_MAX_AGE_SECONDS,
    )
    application.add_middleware(RequestContextMiddleware)
    application.add_middleware(SecurityHeadersMiddleware)

    application.include_router(system_router)
    application.include_router(api_router)
    return application


app = create_app()

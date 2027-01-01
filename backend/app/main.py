import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.dependencies import close_shared_resources
from app.core.exceptions import UnhandledExceptionMiddleware, register_exception_handlers
from app.core.logging import configure_logging

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage clean shutdown of shared HTTP and Groq client pools."""
    try:
        yield
    finally:
        try:
            await close_shared_resources(app)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Error closing shared resources during shutdown: %s", exc)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.log_level)

    app = FastAPI(
        title=resolved_settings.app_name,
        version=resolved_settings.app_version,
        docs_url="/docs" if not resolved_settings.is_production else None,
        redoc_url="/redoc" if not resolved_settings.is_production else None,
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings

    register_exception_handlers(app)
    app.include_router(api_router, prefix=resolved_settings.api_v1_prefix)

    # Register UnhandledExceptionMiddleware first so it sits INSIDE CORSMiddleware,
    # guaranteeing even unexpected 500 JSON responses receive CORS headers.
    app.add_middleware(UnhandledExceptionMiddleware)

    # Register CORSMiddleware outermost so health routes, API routes, errors, and
    # OPTIONS preflight requests all emit consistent CORS headers. Never combine
    # wildcard origins with allow_credentials=True.
    allow_wildcard = "*" in resolved_settings.cors_origins
    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=not allow_wildcard,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
        max_age=600,
    )

    @app.get("/", include_in_schema=False)
    async def root() -> dict[str, str]:
        return {
            "service": resolved_settings.app_name,
            "version": resolved_settings.app_version,
            "health": f"{resolved_settings.api_v1_prefix}/health",
        }

    return app


app = create_app()

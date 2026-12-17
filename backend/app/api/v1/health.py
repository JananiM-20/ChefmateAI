from datetime import UTC, datetime

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.core.config import Settings, get_settings

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    """Health check response schema."""

    status: str
    service: str
    version: str
    environment: str
    timestamp: str
    integrations_configured: dict[str, bool]


@router.get("/health", response_model=HealthResponse, summary="Service health check")
async def health_check(request: Request) -> HealthResponse:
    """Return service liveness and configuration readiness flags."""
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(UTC).isoformat(),
        integrations_configured=settings.integration_status,
    )

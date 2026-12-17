import logging
from typing import Any

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings

logger = logging.getLogger(__name__)


class SupabaseRestClient:
    """Async Supabase PostgREST client executing queries with the user's RLS JWT."""

    def __init__(
        self,
        settings: Settings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings
        self._transport = transport

    @property
    def _api_key(self) -> str:
        # Prefer anon key for user-JWT RLS calls; fallback to service key only if anon is unset.
        return self._settings.supabase_anon_key or self._settings.supabase_service_role_key

    def _ensure_configured(self) -> str:
        if not self._settings.supabase_url or not self._api_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase integration is not configured on the backend.",
            )
        return f"{self._settings.supabase_url.rstrip('/')}/rest/v1"

    def _headers(self, user_token: str, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "apikey": self._api_key,
            "Authorization": f"Bearer {user_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        if extra:
            headers.update(extra)
        return headers

    async def select_one(
        self,
        table: str,
        filters: dict[str, str],
        user_token: str,
    ) -> dict[str, Any] | None:
        base_url = self._ensure_configured()
        params = {"select": "*", **{k: f"eq.{v}" for k, v in filters.items()}, "limit": "1"}
        async with httpx.AsyncClient(transport=self._transport, timeout=10.0) as client:
            response = await client.get(
                f"{base_url}/{table}",
                params=params,
                headers=self._headers(user_token),
            )
        self._raise_for_upstream_error(response, table)
        rows = response.json()
        return rows[0] if rows else None

    async def upsert_one(
        self,
        table: str,
        payload: dict[str, Any],
        on_conflict: str,
        user_token: str,
    ) -> dict[str, Any]:
        base_url = self._ensure_configured()
        async with httpx.AsyncClient(transport=self._transport, timeout=10.0) as client:
            response = await client.post(
                f"{base_url}/{table}",
                params={"on_conflict": on_conflict},
                json=payload,
                headers=self._headers(
                    user_token,
                    extra={"Prefer": "resolution=merge-duplicates,return=representation"},
                ),
            )
        self._raise_for_upstream_error(response, table)
        rows = response.json()
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Supabase returned an empty response for {table}.",
            )
        return rows[0]

    async def update_one(
        self,
        table: str,
        filters: dict[str, str],
        payload: dict[str, Any],
        user_token: str,
    ) -> dict[str, Any] | None:
        base_url = self._ensure_configured()
        params = {k: f"eq.{v}" for k, v in filters.items()}
        async with httpx.AsyncClient(transport=self._transport, timeout=10.0) as client:
            response = await client.patch(
                f"{base_url}/{table}",
                params=params,
                json=payload,
                headers=self._headers(user_token, extra={"Prefer": "return=representation"}),
            )
        self._raise_for_upstream_error(response, table)
        rows = response.json()
        return rows[0] if rows else None

    @staticmethod
    def _raise_for_upstream_error(response: httpx.Response, table: str) -> None:
        if response.is_success:
            return
        if response.status_code in (401, 403):
            raise HTTPException(
                status_code=response.status_code,
                detail="Not authorized to access this resource.",
            )
        logger.error(
            "Supabase PostgREST error on %s (%s): %s",
            table,
            response.status_code,
            response.text,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to persist or retrieve data from Supabase.",
        )

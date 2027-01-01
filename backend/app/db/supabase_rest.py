import asyncio
import logging
from typing import Any

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings

logger = logging.getLogger(__name__)

_HTTP_POOL_LIMITS = httpx.Limits(max_connections=50, max_keepalive_connections=20)


class SupabaseRestClient:
    """Async Supabase PostgREST and Storage client using the user's RLS JWT."""

    def __init__(
        self,
        settings: Settings,
        transport: httpx.AsyncBaseTransport | None = None,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._transport = transport
        self._external_client = http_client is not None
        self._client: httpx.AsyncClient | None = http_client
        self._client_loop: asyncio.AbstractEventLoop | None = None

    def _get_client(self) -> httpx.AsyncClient:
        current_loop = asyncio.get_running_loop()
        if (
            self._client is not None
            and not self._client.is_closed
            and (self._external_client or self._client_loop is current_loop)
        ):
            return self._client

        self._client = httpx.AsyncClient(
            transport=self._transport,
            limits=_HTTP_POOL_LIMITS,
            timeout=10.0,
        )
        self._client_loop = current_loop
        self._external_client = False
        return self._client

    async def aclose(self) -> None:
        """Close the internally managed HTTP client if bound to the active loop."""
        if self._external_client or self._client is None or self._client.is_closed:
            return
        try:
            current_loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        if self._client_loop is current_loop:
            await self._client.aclose()
            self._client = None
            self._client_loop = None

    @property
    def _api_key(self) -> str:
        # Prefer anon key for user-JWT RLS calls; fallback to service key only if anon is unset.
        return self._settings.supabase_anon_key or self._settings.supabase_service_role_key

    def _base_supabase_url(self) -> str:
        if not self._settings.supabase_url or not self._api_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase integration is not configured on the backend.",
            )
        return self._settings.supabase_url.rstrip("/")

    def _rest_url(self) -> str:
        return f"{self._base_supabase_url()}/rest/v1"

    def _storage_url(self) -> str:
        return f"{self._base_supabase_url()}/storage/v1"

    def _headers(
        self,
        user_token: str,
        content_type: str = "application/json",
        extra: dict[str, str] | None = None,
    ) -> dict[str, str]:
        headers = {
            "apikey": self._api_key,
            "Authorization": f"Bearer {user_token}",
            "Content-Type": content_type,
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
        rows = await self.select_many(table, filters=filters, limit=1, user_token=user_token)
        return rows[0] if rows else None

    async def select_many(
        self,
        table: str,
        filters: dict[str, str],
        user_token: str,
        order_by: str | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        rest_url = self._rest_url()
        params: dict[str, str] = {
            "select": "*",
            **{k: f"eq.{v}" for k, v in filters.items()},
            "limit": str(limit),
        }
        if order_by:
            params["order"] = order_by
        client = self._get_client()
        response = await client.get(
            f"{rest_url}/{table}",
            params=params,
            headers=self._headers(user_token),
            timeout=10.0,
        )
        self._raise_for_upstream_error(response, table)
        return list(response.json())

    async def insert_one(
        self,
        table: str,
        payload: dict[str, Any],
        user_token: str,
    ) -> dict[str, Any]:
        rest_url = self._rest_url()
        client = self._get_client()
        response = await client.post(
            f"{rest_url}/{table}",
            json=payload,
            headers=self._headers(user_token, extra={"Prefer": "return=representation"}),
            timeout=10.0,
        )
        self._raise_for_upstream_error(response, table)
        rows = response.json()
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Supabase returned an empty response for {table}.",
            )
        return rows[0]

    async def upsert_one(
        self,
        table: str,
        payload: dict[str, Any],
        on_conflict: str,
        user_token: str,
    ) -> dict[str, Any]:
        rest_url = self._rest_url()
        client = self._get_client()
        response = await client.post(
            f"{rest_url}/{table}",
            params={"on_conflict": on_conflict},
            json=payload,
            headers=self._headers(
                user_token,
                extra={"Prefer": "resolution=merge-duplicates,return=representation"},
            ),
            timeout=10.0,
        )
        self._raise_for_upstream_error(response, table)
        rows = response.json()
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Supabase returned an empty response for {table}.",
            )
        return rows[0]

    async def select_one_admin(
        self,
        table: str,
        filters: dict[str, str],
    ) -> dict[str, Any] | None:
        """Select a single row using the backend service-role key (e.g., shared cache)."""
        service_key = self._settings.supabase_service_role_key
        if not self._settings.supabase_url or not service_key:
            return None
        rest_url = f"{self._settings.supabase_url.rstrip('/')}/rest/v1"
        params = {"select": "*", **{k: f"eq.{v}" for k, v in filters.items()}, "limit": "1"}
        headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Accept": "application/json",
        }
        client = self._get_client()
        response = await client.get(
            f"{rest_url}/{table}",
            params=params,
            headers=headers,
            timeout=6.0,
        )
        if not response.is_success:
            logger.warning(
                "Supabase admin select failed on %s (%s)", table, response.status_code
            )
            return None
        rows = response.json()
        return rows[0] if rows else None

    async def upsert_one_admin(
        self,
        table: str,
        payload: dict[str, Any],
        on_conflict: str,
    ) -> dict[str, Any] | None:
        """Upsert a row using the backend service-role key (e.g., nutrition_cache)."""
        service_key = self._settings.supabase_service_role_key
        if not self._settings.supabase_url or not service_key:
            return None
        rest_url = f"{self._settings.supabase_url.rstrip('/')}/rest/v1"
        headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation",
        }
        client = self._get_client()
        response = await client.post(
            f"{rest_url}/{table}",
            params={"on_conflict": on_conflict},
            json=payload,
            headers=headers,
            timeout=6.0,
        )
        if not response.is_success:
            logger.warning(
                "Supabase admin upsert failed on %s (%s)", table, response.status_code
            )
            return None
        rows = response.json()
        return rows[0] if rows else None

    async def select_many_admin(
        self,
        table: str,
        select: str = "*",
        filters: dict[str, str] | None = None,
        order_by: str | None = None,
        limit: int = 2000,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        """Read reference/shared rows using the backend service-role key."""
        service_key = self._settings.supabase_service_role_key
        if not self._settings.supabase_url or not service_key:
            return []
        rest_url = f"{self._settings.supabase_url.rstrip('/')}/rest/v1"
        params: dict[str, str] = {
            "select": select,
            "limit": str(limit),
            "offset": str(offset),
            **{k: f"eq.{v}" for k, v in (filters or {}).items()},
        }
        if order_by:
            params["order"] = order_by
        headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Accept": "application/json",
        }
        client = self._get_client()
        response = await client.get(
            f"{rest_url}/{table}",
            params=params,
            headers=headers,
            timeout=15.0,
        )
        if not response.is_success:
            logger.warning(
                "Supabase admin select_many failed on %s (%s)", table, response.status_code
            )
            return []
        return list(response.json())

    async def select_in_admin(
        self,
        table: str,
        column: str,
        values: list[Any],
        select: str | None = None,
    ) -> list[dict[str, Any]]:
        """Fetch existing rows matching an `in.(...)` filter using the service-role key."""
        if not values:
            return []
        service_key = self._settings.supabase_service_role_key
        if not self._settings.supabase_url or not service_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase service-role integration is not configured on the backend.",
            )
        rest_url = f"{self._settings.supabase_url.rstrip('/')}/rest/v1"
        formatted_vals = ",".join(str(v) for v in values)
        params = {
            "select": select or column,
            column: f"in.({formatted_vals})",
            "limit": str(len(values)),
        }
        headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Accept": "application/json",
        }
        client = self._get_client()
        response = await client.get(
            f"{rest_url}/{table}",
            params=params,
            headers=headers,
            timeout=20.0,
        )
        self._raise_for_upstream_error(response, table)
        return list(response.json())

    async def upsert_batch_admin(
        self,
        table: str,
        rows: list[dict[str, Any]],
        on_conflict: str,
    ) -> int:
        """Batch upsert rows using the backend service-role key (idempotent)."""
        if not rows:
            return 0
        service_key = self._settings.supabase_service_role_key
        if not self._settings.supabase_url or not service_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase service-role integration is not configured on the backend.",
            )
        rest_url = f"{self._settings.supabase_url.rstrip('/')}/rest/v1"
        headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        }
        client = self._get_client()
        response = await client.post(
            f"{rest_url}/{table}",
            params={"on_conflict": on_conflict},
            json=rows,
            headers=headers,
            timeout=30.0,
        )
        self._raise_for_upstream_error(response, table)
        return len(rows)

    async def call_rpc(
        self,
        function_name: str,
        payload: dict[str, Any],
        user_token: str,
        timeout: float = 8.0,
    ) -> list[dict[str, Any]]:
        """Invoke a PostgreSQL RPC function via PostgREST under the caller's JWT."""
        rest_url = self._rest_url()
        client = self._get_client()
        response = await client.post(
            f"{rest_url}/rpc/{function_name}",
            json=payload,
            headers=self._headers(user_token),
            timeout=timeout,
        )
        self._raise_for_upstream_error(response, f"rpc:{function_name}")
        data = response.json()
        return list(data) if isinstance(data, list) else []

    async def update_one(
        self,
        table: str,
        filters: dict[str, str],
        payload: dict[str, Any],
        user_token: str,
    ) -> dict[str, Any] | None:
        rest_url = self._rest_url()
        params = {k: f"eq.{v}" for k, v in filters.items()}
        client = self._get_client()
        response = await client.patch(
            f"{rest_url}/{table}",
            params=params,
            json=payload,
            headers=self._headers(user_token, extra={"Prefer": "return=representation"}),
            timeout=10.0,
        )
        self._raise_for_upstream_error(response, table)
        rows = response.json()
        return rows[0] if rows else None

    async def upload_storage_object(
        self,
        bucket: str,
        object_path: str,
        data: bytes,
        content_type: str,
        user_token: str,
    ) -> str:
        storage_url = self._storage_url()
        clean_path = object_path.lstrip("/")
        client = self._get_client()
        response = await client.post(
            f"{storage_url}/object/{bucket}/{clean_path}",
            content=data,
            headers=self._headers(
                user_token,
                content_type=content_type,
                extra={"x-upsert": "true"},
            ),
            timeout=20.0,
        )
        self._raise_for_upstream_error(response, f"storage:{bucket}")
        return clean_path

    async def create_signed_url(
        self,
        bucket: str,
        object_path: str,
        expires_in: int,
        user_token: str,
    ) -> str:
        storage_url = self._storage_url()
        clean_path = object_path.lstrip("/")
        client = self._get_client()
        response = await client.post(
            f"{storage_url}/object/sign/{bucket}/{clean_path}",
            json={"expiresIn": expires_in},
            headers=self._headers(user_token),
            timeout=10.0,
        )
        self._raise_for_upstream_error(response, f"storage-sign:{bucket}")
        data = response.json()
        signed_path = data.get("signedURL") or data.get("signedUrl")
        if not isinstance(signed_path, str) or not signed_path:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Supabase storage did not return a signed URL.",
            )
        if signed_path.startswith("http://") or signed_path.startswith("https://"):
            return signed_path
        if signed_path.startswith("/storage/v1"):
            return f"{self._base_supabase_url()}{signed_path}"
        return f"{storage_url}{signed_path if signed_path.startswith('/') else '/' + signed_path}"

    @staticmethod
    def _raise_for_upstream_error(response: httpx.Response, target: str) -> None:
        if response.is_success:
            return
        if response.status_code in (401, 403):
            raise HTTPException(
                status_code=response.status_code,
                detail="Not authorized to access this resource.",
            )
        logger.error(
            "Supabase upstream error on %s (%s): %s",
            target,
            response.status_code,
            response.text,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to persist or retrieve data from Supabase.",
        )

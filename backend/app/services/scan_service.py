import asyncio
import logging
from typing import Any, Protocol
from uuid import UUID, uuid4

from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.schemas.scan import (
    ConfirmIngredientsRequest,
    ScanListResponse,
    ScanResponse,
)
from app.services.image_utils import validate_and_preprocess_image
from app.services.vision import GroqVisionService

logger = logging.getLogger(__name__)

INGREDIENT_PHOTOS_BUCKET = "ingredient-photos"
SIGNED_URL_TTL_SECONDS = 3600


class ScanStore(Protocol):
    """Persistence and storage contract for ingredient scans under RLS."""

    async def select_one(
        self, table: str, filters: dict[str, str], user_token: str
    ) -> dict[str, Any] | None: ...

    async def select_many(
        self,
        table: str,
        filters: dict[str, str],
        user_token: str,
        order_by: str | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]: ...

    async def insert_one(
        self, table: str, payload: dict[str, Any], user_token: str
    ) -> dict[str, Any]: ...

    async def update_one(
        self,
        table: str,
        filters: dict[str, str],
        payload: dict[str, Any],
        user_token: str,
    ) -> dict[str, Any] | None: ...

    async def upload_storage_object(
        self,
        bucket: str,
        object_path: str,
        data: bytes,
        content_type: str,
        user_token: str,
    ) -> str: ...

    async def create_signed_url(
        self,
        bucket: str,
        object_path: str,
        expires_in: int,
        user_token: str,
    ) -> str: ...


class ScanService:
    """Service coordinating image upload, Groq vision detection, and confirmation."""

    def __init__(self, store: ScanStore, vision_service: GroqVisionService) -> None:
        self._store = store
        self._vision = vision_service

    async def _safe_signed_url(self, storage_path: str, user_token: str) -> str | None:
        try:
            return await self._store.create_signed_url(
                INGREDIENT_PHOTOS_BUCKET,
                storage_path,
                SIGNED_URL_TTL_SECONDS,
                user_token,
            )
        except Exception as exc:  # noqa: BLE001 - preview URL is non-fatal
            logger.warning("Failed to sign preview URL for %s: %s", storage_path, exc)
            return None

    async def _to_response(
        self, row: dict[str, Any], user_token: str, include_preview: bool = True
    ) -> ScanResponse:
        preview_url = None
        if include_preview and row.get("image_storage_path"):
            preview_url = await self._safe_signed_url(str(row["image_storage_path"]), user_token)
        return ScanResponse.model_validate({**row, "image_preview_url": preview_url})

    async def create_scan(self, user: AuthenticatedUser, raw_bytes: bytes) -> ScanResponse:
        """Validate/preprocess photo, upload to private bucket, detect ingredients, and persist."""
        processed = await asyncio.to_thread(validate_and_preprocess_image, raw_bytes)
        scan_id = uuid4()
        storage_path = f"{user.id}/{scan_id}.{processed.extension}"

        await self._store.upload_storage_object(
            bucket=INGREDIENT_PHOTOS_BUCKET,
            object_path=storage_path,
            data=processed.data,
            content_type=processed.content_type,
            user_token=user.access_token,
        )

        row = await self._store.insert_one(
            "ingredient_scans",
            {
                "id": str(scan_id),
                "user_id": str(user.id),
                "image_storage_path": storage_path,
                "detected_ingredients": [],
                "status": "uploaded",
            },
            user_token=user.access_token,
        )

        try:
            detection = await self._vision.detect_ingredients(processed)
        except HTTPException as exc:
            await self._store.update_one(
                "ingredient_scans",
                {"id": str(scan_id), "user_id": str(user.id)},
                {"status": "failed", "error_message": str(exc.detail)},
                user_token=user.access_token,
            )
            raise

        updated_row = await self._store.update_one(
            "ingredient_scans",
            {"id": str(scan_id), "user_id": str(user.id)},
            {
                "detected_ingredients": [item.model_dump() for item in detection.ingredients],
                "status": "detected",
                "error_message": None,
            },
            user_token=user.access_token,
        )
        final_row = updated_row or row
        return await self._to_response(final_row, user.access_token, include_preview=True)

    async def create_manual_scan(
        self,
        user: AuthenticatedUser,
        payload: ConfirmIngredientsRequest,
    ) -> ScanResponse:
        """Persist a manually entered confirmed ingredient list without a photo."""
        scan_id = uuid4()
        row = await self._store.insert_one(
            "ingredient_scans",
            {
                "id": str(scan_id),
                "user_id": str(user.id),
                "image_storage_path": None,
                "detected_ingredients": [],
                "confirmed_ingredients": [item.model_dump() for item in payload.ingredients],
                "status": "confirmed",
            },
            user_token=user.access_token,
        )
        return await self._to_response(row, user.access_token, include_preview=False)

    async def list_scans(self, user: AuthenticatedUser, limit: int = 10) -> ScanListResponse:
        """List recent scans belonging to the authenticated user."""
        rows = await self._store.select_many(
            "ingredient_scans",
            filters={"user_id": str(user.id)},
            user_token=user.access_token,
            order_by="created_at.desc",
            limit=limit,
        )
        scans = [
            await self._to_response(row, user.access_token, include_preview=False) for row in rows
        ]
        return ScanListResponse(scans=scans)

    async def get_scan(self, user: AuthenticatedUser, scan_id: UUID) -> ScanResponse:
        """Fetch a single scan owned by the authenticated user."""
        row = await self._store.select_one(
            "ingredient_scans",
            filters={"id": str(scan_id), "user_id": str(user.id)},
            user_token=user.access_token,
        )
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Ingredient scan not found.",
            )
        return await self._to_response(row, user.access_token, include_preview=True)

    async def confirm_ingredients(
        self,
        user: AuthenticatedUser,
        scan_id: UUID,
        payload: ConfirmIngredientsRequest,
    ) -> ScanResponse:
        """Persist user-edited confirmed ingredients for an owned scan."""
        updated = await self._store.update_one(
            "ingredient_scans",
            filters={"id": str(scan_id), "user_id": str(user.id)},
            payload={
                "confirmed_ingredients": [item.model_dump() for item in payload.ingredients],
                "status": "confirmed",
            },
            user_token=user.access_token,
        )
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Ingredient scan not found.",
            )
        return await self._to_response(updated, user.access_token, include_preview=True)

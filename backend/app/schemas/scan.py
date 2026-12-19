from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class DetectedIngredient(BaseModel):
    """Single ingredient detected by AI vision or stored in ingredient_scans."""

    model_config = ConfigDict(extra="ignore")

    name: str = Field(min_length=1, max_length=100)
    quantity: float | None = Field(default=None, gt=0, le=10000)
    unit: str | None = Field(default=None, max_length=40)
    confidence: float = Field(default=0.8, ge=0.0, le=1.0)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Ingredient name cannot be blank.")
        return cleaned

    @field_validator("unit")
    @classmethod
    def clean_unit(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.strip().split())
        return cleaned or None


class VisionDetectionOutput(BaseModel):
    """Validated structured JSON output returned by Groq Vision."""

    model_config = ConfigDict(extra="ignore")

    ingredients: list[DetectedIngredient] = Field(default_factory=list, max_length=100)
    notes: str | None = Field(default=None, max_length=400)


class ConfirmedIngredientInput(BaseModel):
    """User-confirmed or edited ingredient item."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=100)
    quantity: float | None = Field(default=None, gt=0, le=10000)
    unit: str | None = Field(default=None, max_length=40)
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Ingredient name cannot be blank.")
        return cleaned

    @field_validator("unit")
    @classmethod
    def clean_unit(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.strip().split())
        return cleaned or None


class ConfirmIngredientsRequest(BaseModel):
    """Request body for confirming/editing detected ingredients."""

    model_config = ConfigDict(extra="forbid")

    ingredients: list[ConfirmedIngredientInput] = Field(min_length=1, max_length=100)


class ScanResponse(BaseModel):
    """Public representation of an ingredient scan (photo or manual)."""

    id: UUID
    user_id: UUID
    image_storage_path: str | None = None
    image_preview_url: str | None = None
    detected_ingredients: list[DetectedIngredient]
    confirmed_ingredients: list[ConfirmedIngredientInput] | None = None
    status: Literal["uploaded", "detected", "confirmed", "failed"]
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime


class ScanListResponse(BaseModel):
    """Paginated/recent scan list response."""

    scans: list[ScanResponse]

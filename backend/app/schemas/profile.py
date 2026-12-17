from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _normalize_str_list(values: list[str]) -> list[str]:
    """Trim whitespace, drop blanks, and deduplicate case-insensitively."""
    seen: set[str] = set()
    normalized: list[str] = []
    for raw in values:
        item = raw.strip()
        if not item:
            continue
        key = item.lower()
        if key not in seen:
            seen.add(key)
            normalized.append(item)
    return normalized


class CookingPreferences(BaseModel):
    """Structured cooking preferences stored in user_preferences.cooking_preferences."""

    model_config = ConfigDict(extra="forbid")

    skill_level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    max_cook_time_minutes: int = Field(default=45, ge=5, le=300)
    preferred_cuisines: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("preferred_cuisines")
    @classmethod
    def clean_cuisines(cls, value: list[str]) -> list[str]:
        return _normalize_str_list(value)


class ProfileResponse(BaseModel):
    """Public representation of a user's profile row."""

    id: UUID
    email: str | None = None
    display_name: str | None = None
    onboarding_completed: bool
    created_at: datetime
    updated_at: datetime


class UserPreferencesResponse(BaseModel):
    """Public representation of a user's dietary and cooking preferences."""

    user_id: UUID
    dietary_preferences: list[str]
    allergies: list[str]
    cooking_preferences: CookingPreferences
    default_servings: int
    created_at: datetime
    updated_at: datetime


class MeResponse(BaseModel):
    """Combined profile and preferences response for the authenticated user."""

    profile: ProfileResponse
    preferences: UserPreferencesResponse


class UpdatePreferencesRequest(BaseModel):
    """Request payload for updating user preferences (user_id is never accepted)."""

    model_config = ConfigDict(extra="forbid")

    dietary_preferences: list[str] = Field(default_factory=list, max_length=25)
    allergies: list[str] = Field(default_factory=list, max_length=25)
    cooking_preferences: CookingPreferences = Field(default_factory=CookingPreferences)
    default_servings: int = Field(default=2, ge=1, le=20)

    @field_validator("dietary_preferences", "allergies")
    @classmethod
    def clean_string_lists(cls, value: list[str]) -> list[str]:
        return _normalize_str_list(value)


class OnboardingRequest(UpdatePreferencesRequest):
    """Request payload for completing initial onboarding."""

    model_config = ConfigDict(extra="forbid")

    display_name: str = Field(min_length=1, max_length=80)

    @field_validator("display_name")
    @classmethod
    def strip_display_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Display name cannot be blank.")
        return cleaned

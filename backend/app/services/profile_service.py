from typing import Protocol

from app.core.security import AuthenticatedUser
from app.schemas.profile import (
    MeResponse,
    OnboardingRequest,
    ProfileResponse,
    UpdatePreferencesRequest,
    UserPreferencesResponse,
)


class SupabaseStore(Protocol):
    """Persistence contract for user-scoped Supabase queries."""

    async def select_one(
        self, table: str, filters: dict[str, str], user_token: str
    ) -> dict | None: ...

    async def upsert_one(
        self, table: str, payload: dict, on_conflict: str, user_token: str
    ) -> dict: ...

    async def update_one(
        self, table: str, filters: dict[str, str], payload: dict, user_token: str
    ) -> dict | None: ...


class ProfileService:
    """Service managing user profile and preference persistence under RLS."""

    def __init__(self, store: SupabaseStore) -> None:
        self._store = store

    async def _ensure_profile(self, user: AuthenticatedUser) -> dict:
        user_id = str(user.id)
        profile_row = await self._store.select_one("profiles", {"id": user_id}, user.access_token)
        if profile_row is not None:
            return profile_row
        return await self._store.upsert_one(
            "profiles",
            {"id": user_id, "email": user.email},
            on_conflict="id",
            user_token=user.access_token,
        )

    async def get_me(self, user: AuthenticatedUser) -> MeResponse:
        user_id = str(user.id)
        profile_row = await self._ensure_profile(user)

        prefs_row = await self._store.select_one(
            "user_preferences", {"user_id": user_id}, user.access_token
        )
        if prefs_row is None:
            prefs_row = await self._store.upsert_one(
                "user_preferences",
                {"user_id": user_id},
                on_conflict="user_id",
                user_token=user.access_token,
            )

        return MeResponse(
            profile=ProfileResponse.model_validate(profile_row),
            preferences=UserPreferencesResponse.model_validate(prefs_row),
        )

    async def update_preferences(
        self, user: AuthenticatedUser, payload: UpdatePreferencesRequest
    ) -> MeResponse:
        user_id = str(user.id)
        profile_row = await self._ensure_profile(user)

        prefs_row = await self._store.upsert_one(
            "user_preferences",
            {
                "user_id": user_id,
                "dietary_preferences": payload.dietary_preferences,
                "allergies": payload.allergies,
                "cooking_preferences": payload.cooking_preferences.model_dump(),
                "default_servings": payload.default_servings,
            },
            on_conflict="user_id",
            user_token=user.access_token,
        )

        return MeResponse(
            profile=ProfileResponse.model_validate(profile_row),
            preferences=UserPreferencesResponse.model_validate(prefs_row),
        )

    async def complete_onboarding(
        self, user: AuthenticatedUser, payload: OnboardingRequest
    ) -> MeResponse:
        user_id = str(user.id)

        profile_row = await self._store.upsert_one(
            "profiles",
            {
                "id": user_id,
                "email": user.email,
                "display_name": payload.display_name,
                "onboarding_completed": True,
            },
            on_conflict="id",
            user_token=user.access_token,
        )

        prefs_row = await self._store.upsert_one(
            "user_preferences",
            {
                "user_id": user_id,
                "dietary_preferences": payload.dietary_preferences,
                "allergies": payload.allergies,
                "cooking_preferences": payload.cooking_preferences.model_dump(),
                "default_servings": payload.default_servings,
            },
            on_conflict="user_id",
            user_token=user.access_token,
        )

        return MeResponse(
            profile=ProfileResponse.model_validate(profile_row),
            preferences=UserPreferencesResponse.model_validate(prefs_row),
        )

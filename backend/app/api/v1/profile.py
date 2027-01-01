from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.core.dependencies import get_shared_supabase_store
from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.profile import MeResponse, OnboardingRequest, UpdatePreferencesRequest
from app.services.profile_service import ProfileService

router = APIRouter(prefix="/me", tags=["profile"])


def get_profile_service(request: Request) -> ProfileService:
    """Resolve ProfileService using app-configured or shared Supabase store."""
    return ProfileService(get_shared_supabase_store(request))


CurrentUserDep = Annotated[AuthenticatedUser, Depends(get_current_user)]
ProfileServiceDep = Annotated[ProfileService, Depends(get_profile_service)]


@router.get("", response_model=MeResponse, summary="Get authenticated user's profile & preferences")
async def read_me(
    current_user: CurrentUserDep,
    service: ProfileServiceDep,
) -> MeResponse:
    """Return profile and preference records belonging solely to the authenticated user."""
    return await service.get_me(current_user)


@router.put("/preferences", response_model=MeResponse, summary="Update user preferences")
async def update_my_preferences(
    payload: UpdatePreferencesRequest,
    current_user: CurrentUserDep,
    service: ProfileServiceDep,
) -> MeResponse:
    """Update dietary, allergy, and cooking preferences for the authenticated user."""
    return await service.update_preferences(current_user, payload)


@router.put("/onboarding", response_model=MeResponse, summary="Complete onboarding")
async def complete_my_onboarding(
    payload: OnboardingRequest,
    current_user: CurrentUserDep,
    service: ProfileServiceDep,
) -> MeResponse:
    """Save initial profile and preferences and mark onboarding completed."""
    return await service.complete_onboarding(current_user, payload)

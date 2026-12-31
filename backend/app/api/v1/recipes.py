from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.security import AuthenticatedUser, get_app_settings, get_current_user
from app.db.supabase_rest import SupabaseRestClient
from app.schemas.recipe import (
    GenerateRecipeRequest,
    RecipeListResponse,
    RecipeResponse,
    ToggleFavoriteRequest,
)
from app.services.culinary_retriever import CulinaryRetrieverService
from app.services.nutrition import NutritionService
from app.services.recipe_generator import GroqRecipeGeneratorService
from app.services.recipe_image import RecipeImageService
from app.services.recipe_service import RecipeService

router = APIRouter(prefix="/recipes", tags=["recipes"])


def get_recipe_service(request: Request) -> RecipeService:
    """Resolve RecipeService using app-configured or default store, generator, and nutrition."""
    settings = get_app_settings(request)
    store = getattr(request.app.state, "supabase_store", None) or SupabaseRestClient(settings)
    generator = getattr(request.app.state, "recipe_generator", None) or GroqRecipeGeneratorService(
        settings
    )
    nutrition = getattr(request.app.state, "nutrition_service", None) or NutritionService(
        settings=settings,
        store=store if hasattr(store, "select_one_admin") else None,
    )
    retriever = getattr(request.app.state, "culinary_retriever", None)
    if retriever is None and hasattr(store, "call_rpc"):
        retriever = CulinaryRetrieverService(store=store)
    image_service = getattr(request.app.state, "recipe_image_service", None) or RecipeImageService(
        settings=settings
    )
    return RecipeService(
        store=store,
        generator=generator,
        nutrition=nutrition,
        retriever=retriever,
        image_service=image_service,
    )


CurrentUserDep = Annotated[AuthenticatedUser, Depends(get_current_user)]
RecipeServiceDep = Annotated[RecipeService, Depends(get_recipe_service)]


@router.post(
    "/generate",
    response_model=RecipeListResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate and save 3 distinct personalized recipes from confirmed ingredients",
)
async def generate_recipes(
    payload: GenerateRecipeRequest,
    current_user: CurrentUserDep,
    service: RecipeServiceDep,
) -> RecipeListResponse:
    """Generate 3 distinct recipes tailored to My Food Profile and save under RLS."""
    return await service.generate_and_save_recipes(current_user, payload)


@router.get("", response_model=RecipeListResponse, summary="List saved/generated recipes")
async def list_my_recipes(
    current_user: CurrentUserDep,
    service: RecipeServiceDep,
    favorites_only: Annotated[bool, Query()] = False,
    limit: Annotated[int, Query(ge=1, le=50)] = 30,
) -> RecipeListResponse:
    """List recipes owned by the authenticated user."""
    return await service.list_recipes(current_user, favorites_only=favorites_only, limit=limit)


@router.get("/{recipe_id}", response_model=RecipeResponse, summary="Get a saved recipe")
async def get_my_recipe(
    recipe_id: UUID,
    current_user: CurrentUserDep,
    service: RecipeServiceDep,
) -> RecipeResponse:
    """Return a single recipe owned by the authenticated user."""
    return await service.get_recipe(current_user, recipe_id)


@router.patch(
    "/{recipe_id}/favorite",
    response_model=RecipeResponse,
    summary="Pin or unpin a recipe in My Recipes",
)
async def toggle_recipe_favorite(
    recipe_id: UUID,
    payload: ToggleFavoriteRequest,
    current_user: CurrentUserDep,
    service: RecipeServiceDep,
) -> RecipeResponse:
    """Update favorite/pinned state on a recipe owned by the authenticated user."""
    return await service.set_favorite(current_user, recipe_id, payload.is_favorite)

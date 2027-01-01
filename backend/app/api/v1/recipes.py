from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import (
    get_shared_culinary_retriever,
    get_shared_nutrition_service,
    get_shared_recipe_generator,
    get_shared_recipe_image_service,
    get_shared_supabase_store,
)
from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.recipe import (
    GenerateRecipeRequest,
    RecipeListResponse,
    RecipeResponse,
    ToggleFavoriteRequest,
)
from app.services.recipe_service import RecipeService

router = APIRouter(prefix="/recipes", tags=["recipes"])


def get_recipe_service(request: Request) -> RecipeService:
    """Resolve RecipeService using shared app-scoped store, generator, and caches."""
    store = get_shared_supabase_store(request)
    return RecipeService(
        store=store,
        generator=get_shared_recipe_generator(request),
        nutrition=get_shared_nutrition_service(request, store),
        retriever=get_shared_culinary_retriever(request, store),
        image_service=get_shared_recipe_image_service(request),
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

import logging
from datetime import UTC, datetime
from typing import Any, Protocol
from uuid import UUID, uuid4

from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.schemas.recipe import GenerateRecipeRequest, RecipeListResponse, RecipeResponse
from app.schemas.scan import ConfirmedIngredientInput
from app.services.culinary_retriever import CulinaryRetrievalResult, CulinaryRetrieverService
from app.services.nutrition import NutritionResult, NutritionService
from app.services.profile_service import ProfileService
from app.services.recipe_generator import GroqRecipeGeneratorService

logger = logging.getLogger(__name__)


class RecipeStore(Protocol):
    """Persistence contract for recipes, scans, and preferences under RLS."""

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

    async def upsert_one(
        self, table: str, payload: dict[str, Any], on_conflict: str, user_token: str
    ) -> dict[str, Any]: ...

    async def update_one(
        self,
        table: str,
        filters: dict[str, str],
        payload: dict[str, Any],
        user_token: str,
    ) -> dict[str, Any] | None: ...


class RecipeService:
    """Service coordinating personalized recipe generation, nutrition, and persistence."""

    def __init__(
        self,
        store: RecipeStore,
        generator: GroqRecipeGeneratorService,
        nutrition: NutritionService | None = None,
        retriever: CulinaryRetrieverService | None = None,
    ) -> None:
        self._store = store
        self._generator = generator
        self._nutrition = nutrition
        self._retriever = retriever
        self._profile_service = ProfileService(store)

    async def _resolve_ingredients(
        self,
        user: AuthenticatedUser,
        payload: GenerateRecipeRequest,
    ) -> tuple[UUID | None, list[ConfirmedIngredientInput]]:
        if payload.scan_id is not None:
            scan_row = await self._store.select_one(
                "ingredient_scans",
                filters={"id": str(payload.scan_id), "user_id": str(user.id)},
                user_token=user.access_token,
            )
            if scan_row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Ingredient scan not found.",
                )
            if payload.ingredients is not None:
                return payload.scan_id, payload.ingredients
            confirmed = scan_row.get("confirmed_ingredients")
            if not confirmed:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Please confirm ingredients on this scan before generating a recipe.",
                )
            return payload.scan_id, [
                ConfirmedIngredientInput.model_validate(item) for item in confirmed
            ]

        if payload.ingredients is not None:
            return None, payload.ingredients

        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide confirmed ingredients or a confirmed scan_id.",
        )

    async def generate_and_save_recipes(
        self,
        user: AuthenticatedUser,
        payload: GenerateRecipeRequest,
    ) -> RecipeListResponse:
        """Generate 3 distinct personalized recipes, estimate nutrition, and save under RLS."""
        scan_id, ingredients = await self._resolve_ingredients(user, payload)
        me = await self._profile_service.get_me(user)

        retrieval = CulinaryRetrievalResult()
        if self._retriever is not None:
            try:
                retrieval = await self._retriever.retrieve_candidates(
                    ingredients=ingredients,
                    preferences=me.preferences,
                    user_token=user.access_token,
                )
            except Exception as exc:  # noqa: BLE001 - CulinaryDB must never fail generation
                logger.warning("CulinaryDB retrieval failed unexpectedly: %s", exc)
                retrieval = CulinaryRetrievalResult(available=False)

        generated_list = await self._generator.generate_recipes(
            ingredients,
            me.preferences,
            retrieval_context=retrieval.candidates or None,
        )

        saved_recipes: list[RecipeResponse] = []
        for generated in generated_list:
            nutrition = NutritionResult(
                per_serving=None,
                reliability="unavailable",
                coverage_ratio=0.0,
                matched_ingredients=0,
                total_ingredients=len(generated.ingredients),
            )
            if self._nutrition is not None:
                try:
                    nutrition = await self._nutrition.calculate_for_recipe(generated)
                except Exception as exc:  # noqa: BLE001 - nutrition lookup must never fail gen
                    logger.warning("Nutrition calculation failed unexpectedly: %s", exc)

            recipe_id = uuid4()
            row = await self._store.insert_one(
                "recipes",
                {
                    "id": str(recipe_id),
                    "user_id": str(user.id),
                    "scan_id": str(scan_id) if scan_id else None,
                    "title": generated.title,
                    "description": generated.description,
                    "servings": generated.servings,
                    "prep_time_minutes": generated.prep_time_minutes,
                    "cook_time_minutes": generated.cook_time_minutes,
                    "difficulty": generated.difficulty,
                    "ingredients": [item.model_dump() for item in generated.ingredients],
                    "instructions": generated.instructions,
                    "missing_ingredients": generated.missing_ingredients,
                    "substitutions": [sub.model_dump() for sub in generated.substitutions],
                    "nutrition_per_serving": (
                        nutrition.per_serving.model_dump() if nutrition.per_serving else None
                    ),
                    "nutrition_reliability": nutrition.reliability,
                    "nutrition_coverage_ratio": nutrition.coverage_ratio,
                    "rag_source_ids": retrieval.source_ids,
                    "is_favorite": False,
                },
                user_token=user.access_token,
            )
            saved_recipes.append(RecipeResponse.model_validate(row))

        return RecipeListResponse(recipes=saved_recipes)

    async def list_recipes(
        self,
        user: AuthenticatedUser,
        favorites_only: bool = False,
        limit: int = 30,
    ) -> RecipeListResponse:
        """List recipes owned by the authenticated user."""
        filters: dict[str, str] = {"user_id": str(user.id)}
        order_by = "created_at.desc"
        if favorites_only:
            filters["is_favorite"] = "true"
            order_by = "favorited_at.desc"

        rows = await self._store.select_many(
            "recipes",
            filters=filters,
            user_token=user.access_token,
            order_by=order_by,
            limit=limit,
        )
        return RecipeListResponse(
            recipes=[RecipeResponse.model_validate(row) for row in rows]
        )

    async def get_recipe(self, user: AuthenticatedUser, recipe_id: UUID) -> RecipeResponse:
        """Fetch a single recipe owned by the authenticated user."""
        row = await self._store.select_one(
            "recipes",
            filters={"id": str(recipe_id), "user_id": str(user.id)},
            user_token=user.access_token,
        )
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Recipe not found.",
            )
        return RecipeResponse.model_validate(row)

    async def set_favorite(
        self,
        user: AuthenticatedUser,
        recipe_id: UUID,
        is_favorite: bool,
    ) -> RecipeResponse:
        """Pin or unpin a recipe in the authenticated user's My Recipes list."""
        updated = await self._store.update_one(
            "recipes",
            filters={"id": str(recipe_id), "user_id": str(user.id)},
            payload={
                "is_favorite": is_favorite,
                "favorited_at": datetime.now(UTC).isoformat() if is_favorite else None,
            },
            user_token=user.access_token,
        )
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Recipe not found.",
            )
        return RecipeResponse.model_validate(updated)

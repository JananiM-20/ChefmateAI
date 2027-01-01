import asyncio
import logging
from datetime import UTC, datetime
from typing import Any, Protocol
from uuid import UUID, uuid4

from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.schemas.recipe import (
    GeneratedRecipeOutput,
    GenerateRecipeRequest,
    RecipeListResponse,
    RecipeResponse,
)
from app.schemas.scan import ConfirmedIngredientInput
from app.services.culinary_retriever import CulinaryRetrievalResult, CulinaryRetrieverService
from app.services.nutrition import NutritionResult, NutritionService
from app.services.profile_service import ProfileService
from app.services.recipe_generator import GroqRecipeGeneratorService
from app.services.recipe_image import RecipeImageService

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
        image_service: RecipeImageService | None = None,
    ) -> None:
        self._store = store
        self._generator = generator
        self._nutrition = nutrition
        self._retriever = retriever
        self._image_service = image_service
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
        used_image_urls: set[str] = set()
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

            image_url: str | None = None
            if self._image_service is not None:
                try:
                    image_url = await self._image_service.find_recipe_image(
                        generated, excluded_urls=used_image_urls
                    )
                    if image_url:
                        used_image_urls.add(image_url)
                except Exception as exc:  # noqa: BLE001 - image lookup must never fail gen
                    logger.warning("Recipe image lookup failed unexpectedly: %s", exc)

            recipe_id = uuid4()
            insert_payload: dict[str, Any] = {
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
                "image_url": image_url,
                "is_favorite": False,
            }
            try:
                row = await self._store.insert_one(
                    "recipes",
                    insert_payload,
                    user_token=user.access_token,
                )
            except HTTPException as exc:
                # Backward-compatible fallback if Supabase migration for image_url has not run yet.
                if (
                    exc.status_code == status.HTTP_400_BAD_REQUEST
                    and "image_url" in str(exc.detail)
                ):
                    fallback_payload = {
                        key: val for key, val in insert_payload.items() if key != "image_url"
                    }
                    row = await self._store.insert_one(
                        "recipes",
                        fallback_payload,
                        user_token=user.access_token,
                    )
                    if image_url:
                        row = {**row, "image_url": image_url}
                else:
                    raise
            saved_recipes.append(RecipeResponse.model_validate(row))

        return RecipeListResponse(recipes=saved_recipes)

    async def _backfill_missing_images(
        self,
        rows: list[dict[str, Any]],
        user: AuthenticatedUser,
        max_lookups: int = 3,
        timeout_seconds: float = 4.0,
    ) -> list[dict[str, Any]]:
        """Safely find and persist matching images within a bounded time budget."""
        if self._image_service is None or not rows:
            return rows

        used_urls = {
            str(row["image_url"])
            for row in rows
            if isinstance(row.get("image_url"), str) and row.get("image_url")
        }
        updated_rows = list(rows)
        targets: list[tuple[int, dict[str, Any], GeneratedRecipeOutput]] = []

        for idx, row in enumerate(updated_rows):
            if len(targets) >= max_lookups:
                break
            if row.get("image_url"):
                continue
            try:
                candidate = GeneratedRecipeOutput.model_validate(
                    {
                        "title": row.get("title") or "",
                        "description": row.get("description") or "Saved recipe",
                        "prep_time_minutes": row.get("prep_time_minutes") or 0,
                        "cook_time_minutes": row.get("cook_time_minutes") or 0,
                        "difficulty": row.get("difficulty") or "medium",
                        "servings": row.get("servings") or 2,
                        "ingredients": row.get("ingredients") or [],
                        "instructions": row.get("instructions") or ["Prepare and serve."],
                    }
                )
                targets.append((idx, row, candidate))
            except Exception as exc:  # noqa: BLE001
                logger.warning("Missing-image backfill skipped for %s: %s", row.get("id"), exc)

        if not targets:
            return updated_rows

        semaphore = asyncio.Semaphore(3)
        initial_excluded = frozenset(used_urls)

        async def _resolve_one(
            candidate: GeneratedRecipeOutput,
        ) -> str | None:
            async with semaphore:
                try:
                    return await self._image_service.find_recipe_image(  # type: ignore[union-attr]
                        candidate, excluded_urls=set(initial_excluded)
                    )
                except Exception as exc:  # noqa: BLE001 - image backfill must never fail reads
                    logger.warning("Missing-image lookup skipped: %s", exc)
                    return None

        tasks = [asyncio.create_task(_resolve_one(c)) for _, _, c in targets]
        done, pending = await asyncio.wait(tasks, timeout=timeout_seconds)
        for task in pending:
            task.cancel()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)

        resolved_urls: list[str | None] = []
        for task in tasks:
            if task in done and not task.cancelled():
                try:
                    resolved_urls.append(task.result())
                except Exception as exc:  # noqa: BLE001
                    logger.warning("Missing-image task failed: %s", exc)
                    resolved_urls.append(None)
            else:
                resolved_urls.append(None)

        for (idx, row, _), image_url in zip(targets, resolved_urls, strict=True):
            if not image_url or image_url in used_urls:
                continue

            used_urls.add(image_url)
            try:
                persisted = await self._store.update_one(
                    "recipes",
                    filters={"id": str(row["id"]), "user_id": str(user.id)},
                    payload={"image_url": image_url},
                    user_token=user.access_token,
                )
                updated_rows[idx] = persisted or {**row, "image_url": image_url}
            except HTTPException as exc:
                if (
                    exc.status_code == status.HTTP_400_BAD_REQUEST
                    and "image_url" in str(exc.detail)
                ):
                    updated_rows[idx] = {**row, "image_url": image_url}
                else:
                    logger.warning(
                        "Failed to persist backfilled image for recipe %s: %s",
                        row.get("id"),
                        exc.detail,
                    )
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "Unexpected error saving backfilled image for %s: %s",
                    row.get("id"),
                    exc,
                )

        return updated_rows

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
        rows = await self._backfill_missing_images(
            rows, user, max_lookups=3, timeout_seconds=4.0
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
        rows = await self._backfill_missing_images(
            [row], user, max_lookups=1, timeout_seconds=4.5
        )
        return RecipeResponse.model_validate(rows[0])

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

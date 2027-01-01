import logging
from typing import Any

from fastapi import Request

from app.core.security import get_app_settings
from app.db.supabase_rest import SupabaseRestClient
from app.services.culinary_retriever import CulinaryRetrieverService
from app.services.nutrition import NutritionService
from app.services.recipe_generator import GroqRecipeGeneratorService
from app.services.recipe_image import RecipeImageService
from app.services.vision import GroqVisionService

logger = logging.getLogger(__name__)


def get_shared_supabase_store(request: Request) -> Any:
    """Return test-injected store or a shared app-scoped SupabaseRestClient."""
    custom_store = getattr(request.app.state, "supabase_store", None)
    if custom_store is not None:
        return custom_store

    shared = getattr(request.app.state, "_shared_supabase_store", None)
    if shared is None:
        settings = get_app_settings(request)
        shared = SupabaseRestClient(settings)
        request.app.state._shared_supabase_store = shared
    return shared


def get_shared_vision_service(request: Request) -> GroqVisionService:
    """Return test-injected or app-scoped GroqVisionService."""
    custom = getattr(request.app.state, "vision_service", None)
    if custom is not None:
        return custom

    shared = getattr(request.app.state, "_shared_vision_service", None)
    if shared is None:
        settings = get_app_settings(request)
        shared = GroqVisionService(settings)
        request.app.state._shared_vision_service = shared
    return shared


def get_shared_recipe_generator(request: Request) -> GroqRecipeGeneratorService:
    """Return test-injected or app-scoped GroqRecipeGeneratorService."""
    custom = getattr(request.app.state, "recipe_generator", None)
    if custom is not None:
        return custom

    shared = getattr(request.app.state, "_shared_recipe_generator", None)
    if shared is None:
        settings = get_app_settings(request)
        shared = GroqRecipeGeneratorService(settings)
        request.app.state._shared_recipe_generator = shared
    return shared


def get_shared_recipe_image_service(request: Request) -> RecipeImageService:
    """Return test-injected or app-scoped RecipeImageService."""
    custom = getattr(request.app.state, "recipe_image_service", None)
    if custom is not None:
        return custom

    shared = getattr(request.app.state, "_shared_recipe_image_service", None)
    if shared is None:
        settings = get_app_settings(request)
        shared = RecipeImageService(settings=settings)
        request.app.state._shared_recipe_image_service = shared
    return shared


def get_shared_nutrition_service(request: Request, store: Any) -> NutritionService:
    """Return test-injected or app-scoped NutritionService preserving its cache."""
    custom = getattr(request.app.state, "nutrition_service", None)
    if custom is not None:
        return custom

    cache_store = store if hasattr(store, "select_one_admin") else None
    entry = getattr(request.app.state, "_shared_nutrition_entry", None)
    if entry is not None and entry[0] == id(cache_store):
        return entry[1]

    settings = get_app_settings(request)
    service = NutritionService(settings=settings, store=cache_store)
    request.app.state._shared_nutrition_entry = (id(cache_store), service)
    return service


def get_shared_culinary_retriever(
    request: Request, store: Any
) -> CulinaryRetrieverService | None:
    """Return test-injected or app-scoped CulinaryRetrieverService with cached normalizer."""
    custom = getattr(request.app.state, "culinary_retriever", None)
    if custom is not None:
        return custom

    if not hasattr(store, "call_rpc"):
        return None

    entry = getattr(request.app.state, "_shared_retriever_entry", None)
    if entry is not None and entry[0] == id(store):
        return entry[1]

    retriever = CulinaryRetrieverService(store=store)
    request.app.state._shared_retriever_entry = (id(store), retriever)
    return retriever


async def close_shared_resources(app: Any) -> None:
    """Close each internally managed app-scoped HTTP or Groq client independently."""
    named_candidates: list[tuple[str, Any]] = [
        ("_shared_supabase_store", getattr(app.state, "_shared_supabase_store", None)),
        ("_shared_vision_service", getattr(app.state, "_shared_vision_service", None)),
        ("_shared_recipe_generator", getattr(app.state, "_shared_recipe_generator", None)),
        ("_shared_recipe_image_service", getattr(app.state, "_shared_recipe_image_service", None)),
    ]
    nutrition_entry = getattr(app.state, "_shared_nutrition_entry", None)
    if nutrition_entry is not None:
        named_candidates.append(("_shared_nutrition_service", nutrition_entry[1]))

    for name, resource in named_candidates:
        if resource is None or not hasattr(resource, "aclose"):
            continue
        try:
            await resource.aclose()
        except Exception as exc:  # noqa: BLE001 - continue closing remaining resources
            logger.warning(
                "Failed to close shared resource %s during shutdown: %s",
                name,
                exc,
            )

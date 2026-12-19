import httpx
import pytest

from app.core.config import Settings
from app.schemas.recipe import GeneratedRecipeOutput
from app.services.nutrition import (
    NutritionService,
    estimate_grams,
    normalize_ingredient_name,
    parse_quantity,
)


class InMemoryNutritionCacheStore:
    """In-memory nutrition_cache double."""

    def __init__(self, initial: dict[str, dict] | None = None) -> None:
        self.rows: dict[str, dict] = initial or {}
        self.upserts: int = 0

    async def select_one_admin(self, table: str, filters: dict[str, str]) -> dict | None:
        return self.rows.get(filters.get("normalized_name", ""))

    async def upsert_one_admin(
        self, table: str, payload: dict, on_conflict: str
    ) -> dict | None:
        self.upserts += 1
        self.rows[payload["normalized_name"]] = payload
        return payload


def _sample_recipe(ingredients: list[dict], servings: int = 2) -> GeneratedRecipeOutput:
    return GeneratedRecipeOutput.model_validate(
        {
            "title": "Test Dish",
            "description": "Simple test dish for nutrition checks.",
            "prep_time_minutes": 5,
            "cook_time_minutes": 10,
            "difficulty": "easy",
            "servings": servings,
            "ingredients": ingredients,
            "instructions": ["Cook together."],
        }
    )


def test_quantity_parsing_and_gram_normalization() -> None:
    assert parse_quantity("1/2") == pytest.approx(0.5)
    assert parse_quantity("1 1/2") == pytest.approx(1.5)
    assert parse_quantity("2-3") == pytest.approx(2.5)
    assert parse_quantity(None) is None

    assert normalize_ingredient_name("Fresh chopped Roma Tomato") == "roma tomato"
    assert estimate_grams("pasta", 200, "g") == pytest.approx(200.0)
    assert estimate_grams("olive oil", 2, "tbsp") == pytest.approx(2 * 14.7868 * 0.92, rel=1e-3)
    assert estimate_grams("tomato", 2, "pieces") == pytest.approx(246.0)
    assert estimate_grams("salt", None, "to taste") is None


@pytest.mark.anyio
async def test_nutrition_uses_usda_demo_key_and_caches_results() -> None:
    usda_calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        usda_calls.append(str(request.url))
        query = request.url.params.get("query", "")
        if "tomato" in query:
            return httpx.Response(
                200,
                json={
                    "foods": [
                        {
                            "fdcId": 170457,
                            "foodNutrients": [
                                {"nutrientId": 1008, "unitName": "KCAL", "value": 18.0},
                                {"nutrientId": 1003, "unitName": "G", "value": 0.9},
                                {"nutrientId": 1005, "unitName": "G", "value": 3.9},
                                {"nutrientId": 1004, "unitName": "G", "value": 0.2},
                                {"nutrientId": 1079, "unitName": "G", "value": 1.2},
                            ],
                        }
                    ]
                },
            )
        if "pasta" in query:
            return httpx.Response(
                200,
                json={
                    "foods": [
                        {
                            "fdcId": 168927,
                            "foodNutrients": [
                                {"nutrientId": 1008, "unitName": "KCAL", "value": 371.0},
                                {"nutrientId": 1003, "unitName": "G", "value": 13.0},
                                {"nutrientId": 1005, "unitName": "G", "value": 75.0},
                                {"nutrientId": 1004, "unitName": "G", "value": 1.5},
                                {"nutrientId": 1079, "unitName": "G", "value": 3.2},
                            ],
                        }
                    ]
                },
            )
        return httpx.Response(200, json={"foods": []})

    cache = InMemoryNutritionCacheStore()
    settings = Settings(_env_file=None, usda_fdc_api_key="")  # empty -> DEMO_KEY fallback
    svc = NutritionService(settings=settings, store=cache, transport=httpx.MockTransport(handler))

    recipe = _sample_recipe(
        [
            {"name": "Pasta", "quantity": 200, "unit": "g"},
            {"name": "Tomato", "quantity": 200, "unit": "g"},
        ],
        servings=2,
    )
    res1 = await svc.calculate_for_recipe(recipe)

    assert res1.reliability == "high"
    assert res1.coverage_ratio == 1.0
    assert res1.per_serving is not None
    # Per serving (100g pasta + 100g tomato): 371 + 18 = 389 kcal
    assert res1.per_serving.calories_kcal == pytest.approx(389.0)
    assert res1.per_serving.protein_g == pytest.approx(13.9)
    assert res1.per_serving.carbs_g == pytest.approx(78.9)
    assert res1.per_serving.fat_g == pytest.approx(1.7)
    assert res1.per_serving.fiber_g == pytest.approx(4.4)
    assert "api_key=DEMO_KEY" in usda_calls[0]
    assert cache.upserts == 2

    # Second call with fresh service instance hits DB cache without calling USDA HTTP again
    svc2 = NutritionService(settings=settings, store=cache, transport=httpx.MockTransport(handler))
    res2 = await svc2.calculate_for_recipe(recipe)
    assert len(usda_calls) == 2
    assert res2.per_serving == res1.per_serving


@pytest.mark.anyio
async def test_nutrition_partial_and_unavailable_on_rate_limit() -> None:
    def partial_handler(request: httpx.Request) -> httpx.Response:
        if "pasta" in request.url.params.get("query", ""):
            return httpx.Response(
                200,
                json={
                    "foods": [
                        {
                            "fdcId": 1,
                            "foodNutrients": [
                                {"nutrientId": 1008, "unitName": "KCAL", "value": 350.0},
                                {"nutrientId": 1003, "unitName": "G", "value": 12.0},
                                {"nutrientId": 1005, "unitName": "G", "value": 70.0},
                                {"nutrientId": 1004, "unitName": "G", "value": 1.0},
                                {"nutrientId": 1079, "unitName": "G", "value": 3.0},
                            ],
                        }
                    ]
                },
            )
        return httpx.Response(200, json={"foods": []})

    settings = Settings(_env_file=None, usda_fdc_api_key="real-key")
    svc_partial = NutritionService(
        settings=settings, transport=httpx.MockTransport(partial_handler)
    )
    partial_recipe = _sample_recipe(
        [
            {"name": "Pasta", "quantity": 100, "unit": "g"},
            {"name": "Mystery Spice", "quantity": 1, "unit": "pinch"},
            {"name": "Salt", "quantity": None, "unit": "to taste"},
        ],
        servings=1,
    )
    partial_res = await svc_partial.calculate_for_recipe(partial_recipe)
    assert partial_res.reliability == "partial"
    assert partial_res.matched_ingredients == 1
    assert partial_res.coverage_ratio == pytest.approx(0.333)
    assert partial_res.per_serving is not None

    # Rate limit (429) -> graceful unavailable without throwing
    def rate_limit_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": "rate limit"})

    svc_rl = NutritionService(settings=settings, transport=httpx.MockTransport(rate_limit_handler))
    rl_res = await svc_rl.calculate_for_recipe(partial_recipe)
    assert rl_res.reliability == "unavailable"
    assert rl_res.per_serving is None
    assert rl_res.coverage_ratio == 0.0

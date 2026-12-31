import asyncio
from uuid import uuid4

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings
from app.schemas.recipe import GeneratedRecipeOutput, RecipeIngredient
from app.services.recipe_image import RecipeImageService
from tests.test_recipes import (
    VALID_RECIPES_BATCH_JSON,
    FakeGroqRecipeCompletions,
    FakeRecipeImageService,
    InMemoryRecipeRlsStore,
    build_recipe_test_app,
    make_hs256_token,
)


def _sample_recipe(title: str, ingredients: list[str]) -> GeneratedRecipeOutput:
    return GeneratedRecipeOutput(
        title=title,
        description="A comforting homemade dish prepared from fresh ingredients.",
        prep_time_minutes=10,
        cook_time_minutes=20,
        difficulty="easy",
        servings=2,
        ingredients=[RecipeIngredient(name=item) for item in ingredients],
        instructions=["Prepare ingredients and cook until warm."],
    )


def test_recipe_image_service_matches_themealdb_dish() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if "themealdb.com" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "meals": [
                        {
                            "strMeal": "Spicy Arrabiata Penne",
                            "strMealThumb": "https://www.themealdb.com/images/media/meals/ustsqw1468250014.jpg",
                            "strIngredient1": "penne",
                            "strIngredient2": "garlic",
                            "strIngredient3": "tomatoes",
                        }
                    ]
                },
            )
        return httpx.Response(200, json={})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = RecipeImageService(http_client=client)
    url = asyncio.run(
        service.find_recipe_image(
            _sample_recipe("Spicy Arrabiata Penne Pasta", ["Pasta", "Tomato", "Garlic"])
        )
    )
    assert url == "https://www.themealdb.com/images/media/meals/ustsqw1468250014.jpg"


def test_recipe_image_service_rejects_protein_mismatch_and_uses_wiki() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "themealdb.com" in url:
            return httpx.Response(
                200,
                json={
                    "meals": [
                        {
                            "strMeal": "Chicken Chickpea Curry",
                            "strMealThumb": "https://www.themealdb.com/images/media/meals/chicken-curry.jpg",
                            "strIngredient1": "chicken",
                            "strIngredient2": "chickpeas",
                        }
                    ]
                },
            )
        if "en.wikipedia.org" in url:
            return httpx.Response(
                200,
                json={
                    "query": {
                        "pages": {
                            "1": {
                                "title": "Chickpea curry",
                                "description": "South Asian vegetarian dish",
                                "thumbnail": {
                                    "source": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Chana_masala.jpg/800px-Chana_masala.jpg"
                                },
                            }
                        }
                    }
                },
            )
        return httpx.Response(200, json={})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = RecipeImageService(http_client=client)
    url = asyncio.run(
        service.find_recipe_image(
            _sample_recipe(
                "Creamy Coconut Chickpea Curry",
                ["Chickpeas", "Coconut Milk", "Spinach"],
            )
        )
    )
    assert (
        url
        == "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Chana_masala.jpg/800px-Chana_masala.jpg"
    )


def test_recipe_image_service_returns_none_for_non_food_or_network_failure() -> None:
    def non_food_handler(request: httpx.Request) -> httpx.Response:
        if "themealdb.com" in str(request.url):
            return httpx.Response(200, json={"meals": None})
        if "en.wikipedia.org" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "query": {
                        "pages": {
                            "9": {
                                "title": "Spicy Band Album",
                                "description": "1998 studio album",
                                "thumbnail": {
                                    "source": "https://upload.wikimedia.org/wikipedia/en/album.jpg"
                                },
                            }
                        }
                    }
                },
            )
        return httpx.Response(200, json={"query": {"pages": {}}})

    client = httpx.AsyncClient(transport=httpx.MockTransport(non_food_handler))
    service = RecipeImageService(http_client=client)
    assert (
        asyncio.run(service.find_recipe_image(_sample_recipe("Obscure Experiment", ["Salt"])))
        is None
    )

    def failing_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("Timed out", request=request)

    failing_client = httpx.AsyncClient(transport=httpx.MockTransport(failing_handler))
    failing_service = RecipeImageService(http_client=failing_client)
    assert (
        asyncio.run(
            failing_service.find_recipe_image(_sample_recipe("Tomato Pasta", ["Pasta", "Tomato"]))
        )
        is None
    )


def test_recipe_image_service_uses_optional_pexels_when_configured() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if "api.pexels.com" in str(request.url):
            assert request.headers.get("Authorization") == "pexels_test_key"
            return httpx.Response(
                200,
                json={
                    "photos": [
                        {
                            "alt": "Close up of peach galette on baking paper",
                            "src": {"large": "https://images.pexels.com/photos/12345/pexels-photo-12345.jpeg"},
                        }
                    ]
                },
            )
        return httpx.Response(200, json={})

    settings = Settings(_env_file=None, pexels_api_key="pexels_test_key")
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = RecipeImageService(settings=settings, http_client=client)
    url = asyncio.run(
        service.find_recipe_image(
            _sample_recipe("Honey Peach Galette", ["Peaches", "Pastry", "Honey"])
        )
    )
    assert url == "https://images.pexels.com/photos/12345/pexels-photo-12345.jpeg"


def test_generate_persists_recipe_image_and_handles_missing_column_gracefully() -> None:
    fake_ai = FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON)

    class LegacySchemaStore(InMemoryRecipeRlsStore):
        async def insert_one(self, table: str, payload: dict, user_token: str) -> dict:
            if table == "recipes" and "image_url" in payload:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Could not find the 'image_url' column of 'recipes' in the schema cache",
                )
            return await super().insert_one(table, payload, user_token)

    client, _ = build_recipe_test_app(
        fake_ai,
        fake_image_service=FakeRecipeImageService(
            image_url="https://www.themealdb.com/images/media/meals/pasta-dish.jpg"
        ),
    )
    client.app.state.supabase_store = LegacySchemaStore()  # type: ignore[union-attr]

    user_id = str(uuid4())
    token = make_hs256_token(user_id)

    res = client.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}, {"name": "Tomato"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 201
    recipes = res.json()["recipes"]
    assert len(recipes) == 3
    assert recipes[0]["image_url"] == "https://www.themealdb.com/images/media/meals/pasta-dish.jpg"
    # Second recipe received deduped fallback (None from FakeRecipeImageService)
    assert recipes[1]["image_url"] is None


def test_recipe_image_service_rejects_protein_in_url_filename() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "themealdb.com" in url or "openverse.org" in url:
            return httpx.Response(200, json={"meals": None, "results": []})
        if "en.wikipedia.org" in url:
            return httpx.Response(
                200,
                json={
                    "query": {
                        "pages": {
                            "1": {
                                "title": "Curry",
                                "description": "Indian dish",
                                "thumbnail": {
                                    "source": "https://upload.wikimedia.org/wikipedia/commons/Taj_Mahal_-_Lamb_Curry_Madras.jpg"
                                },
                            },
                            "2": {
                                "title": "Chickpea curry",
                                "description": "South Asian vegetarian dish",
                                "thumbnail": {
                                    "source": "https://upload.wikimedia.org/wikipedia/commons/Chana_masala.jpg"
                                },
                            },
                        }
                    }
                },
            )
        return httpx.Response(200, json={})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = RecipeImageService(http_client=client)
    url = asyncio.run(
        service.find_recipe_image(
            _sample_recipe(
                "Spiced Chickpea & Carrot Curry",
                ["Chickpeas", "Carrot", "Tomato"],
            )
        )
    )
    assert url == "https://upload.wikimedia.org/wikipedia/commons/Chana_masala.jpg"


def test_list_recipes_backfills_missing_image_without_modifying_content() -> None:
    client, store = build_recipe_test_app(
        FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON),
        fake_image_service=FakeRecipeImageService(
            image_url="https://live.staticflickr.com/65535/caprese-chicken.jpg"
        ),
    )
    user_id = str(uuid4())
    token = make_hs256_token(user_id)
    recipe_id = str(uuid4())
    store.tables["recipes"][recipe_id] = {
        "id": recipe_id,
        "user_id": user_id,
        "scan_id": None,
        "title": "Italian Caprese Chicken Bites",
        "description": "Original saved description.",
        "servings": 2,
        "prep_time_minutes": 10,
        "cook_time_minutes": 20,
        "difficulty": "easy",
        "ingredients": [{"name": "Chicken Breast"}],
        "instructions": ["Original step 1."],
        "missing_ingredients": [],
        "substitutions": [],
        "nutrition_per_serving": None,
        "nutrition_reliability": "unavailable",
        "nutrition_coverage_ratio": 0.0,
        "rag_source_ids": [],
        "image_url": None,
        "is_favorite": True,
        "favorited_at": "2026-12-30T10:00:00Z",
        "created_at": "2026-12-30T10:00:00Z",
        "updated_at": "2026-12-30T10:00:00Z",
    }

    res = client.get("/api/v1/recipes", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    loaded = res.json()["recipes"][0]
    assert loaded["image_url"] == "https://live.staticflickr.com/65535/caprese-chicken.jpg"
    assert loaded["title"] == "Italian Caprese Chicken Bites"
    assert loaded["description"] == "Original saved description."
    assert loaded["instructions"] == ["Original step 1."]
    assert loaded["is_favorite"] is True
    assert (
        store.tables["recipes"][recipe_id]["image_url"]
        == "https://live.staticflickr.com/65535/caprese-chicken.jpg"
    )


def test_legacy_saved_recipe_without_image_url_loads_cleanly() -> None:
    client, store = build_recipe_test_app(
        FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON),
        fake_image_service=FakeRecipeImageService(error=RuntimeError("Image API offline")),
    )
    user_id = str(uuid4())
    token = make_hs256_token(user_id)
    recipe_id = str(uuid4())
    store.tables["recipes"][recipe_id] = {
        "id": recipe_id,
        "user_id": user_id,
        "scan_id": None,
        "title": "Old Saved Soup",
        "description": "Legacy saved recipe without an image_url field.",
        "servings": 2,
        "prep_time_minutes": 10,
        "cook_time_minutes": 20,
        "difficulty": "easy",
        "ingredients": [{"name": "Tomato"}],
        "instructions": ["Simmer tomatoes cleanly."],
        "missing_ingredients": [],
        "substitutions": [],
        "nutrition_per_serving": None,
        "nutrition_reliability": "unavailable",
        "nutrition_coverage_ratio": 0.0,
        "rag_source_ids": [],
        "is_favorite": False,
        "favorited_at": None,
        "created_at": "2026-12-18T10:00:00Z",
        "updated_at": "2026-12-18T10:00:00Z",
    }

    res = client.get(f"/api/v1/recipes/{recipe_id}", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    assert res.json()["image_url"] is None

    # Even when image service fails with an exception, recipe generation succeeds
    res_gen = client.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}, {"name": "Tomato"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_gen.status_code == 201
    assert res_gen.json()["recipes"][0]["image_url"] is None

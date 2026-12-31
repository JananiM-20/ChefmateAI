from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import httpx
import jwt
from fastapi.testclient import TestClient
from groq import APITimeoutError, RateLimitError

from app.core.config import Settings
from app.main import create_app
from app.schemas.recipe import GeneratedRecipeOutput, NutritionPerServing
from app.services.nutrition import NutritionResult
from app.services.recipe_generator import GroqRecipeGeneratorService, find_allergen_conflicts

TEST_JWT_SECRET = "test-supabase-jwt-secret-at-least-32-bytes"
TEST_ISSUER = "https://example.supabase.co/auth/v1"


def make_hs256_token(sub: str) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": sub,
            "email": f"{sub[:8]}@example.com",
            "role": "authenticated",
            "aud": "authenticated",
            "iss": TEST_ISSUER,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )


class InMemoryRecipeRlsStore:
    """In-memory test store enforcing user ownership for profiles, scans, and recipes."""

    def __init__(self) -> None:
        self.tables: dict[str, dict[str, dict]] = {
            "profiles": {},
            "user_preferences": {},
            "ingredient_scans": {},
            "recipes": {},
        }

    @staticmethod
    def _uid(user_token: str) -> str:
        claims = jwt.decode(
            user_token,
            TEST_JWT_SECRET,
            algorithms=["HS256"],
            audience="authenticated",
            issuer=TEST_ISSUER,
        )
        return str(claims["sub"])

    @staticmethod
    def _owner_col(table: str) -> str:
        return "id" if table == "profiles" else "user_id"

    async def select_one(
        self, table: str, filters: dict[str, str], user_token: str
    ) -> dict | None:
        uid = self._uid(user_token)
        owner_col = self._owner_col(table)
        if table in ("profiles", "user_preferences"):
            if filters.get(owner_col) != uid:
                return None
            return self.tables[table].get(uid)
        row = self.tables[table].get(filters.get("id", ""))
        if row is None or row[owner_col] != uid:
            return None
        return row

    async def select_many(
        self,
        table: str,
        filters: dict[str, str],
        user_token: str,
        order_by: str | None = None,
        limit: int = 20,
    ) -> list[dict]:
        uid = self._uid(user_token)
        owner_col = self._owner_col(table)
        results = [r for r in self.tables[table].values() if r[owner_col] == uid]
        if filters.get("is_favorite") == "true":
            results = [r for r in results if r.get("is_favorite") is True]
        results.sort(key=lambda r: r.get("created_at", ""), reverse=True)
        return results[:limit]

    async def insert_one(self, table: str, payload: dict, user_token: str) -> dict:
        uid = self._uid(user_token)
        assert payload[self._owner_col(table)] == uid
        now = datetime.now(UTC).isoformat()
        record = {
            "favorited_at": None,
            "is_favorite": False,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.tables[table][record["id"]] = record
        return record

    async def upsert_one(
        self, table: str, payload: dict, on_conflict: str, user_token: str
    ) -> dict:
        uid = self._uid(user_token)
        owner_col = self._owner_col(table)
        assert payload[owner_col] == uid
        now = datetime.now(UTC).isoformat()
        existing = self.tables[table].get(uid, {})
        record = {
            "created_at": existing.get("created_at", now),
            "onboarding_completed": existing.get("onboarding_completed", False),
            "dietary_preferences": existing.get("dietary_preferences", []),
            "allergies": existing.get("allergies", []),
            "cooking_preferences": existing.get(
                "cooking_preferences",
                {"skill_level": "beginner", "max_cook_time_minutes": 45, "preferred_cuisines": []},
            ),
            "default_servings": existing.get("default_servings", 2),
            **existing,
            **payload,
            "updated_at": now,
        }
        self.tables[table][uid] = record
        return record

    async def update_one(
        self, table: str, filters: dict[str, str], payload: dict, user_token: str
    ) -> dict | None:
        uid = self._uid(user_token)
        row_id = filters.get("id", "")
        existing = self.tables[table].get(row_id)
        if existing is None or existing[self._owner_col(table)] != uid:
            return None
        updated = {**existing, **payload, "updated_at": datetime.now(UTC).isoformat()}
        self.tables[table][row_id] = updated
        return updated


class FakeGroqRecipeCompletions:
    """Fake AsyncGroq().chat.completions client for recipe generation tests."""

    def __init__(
        self,
        response_text: str | list[str] | None = None,
        error: Exception | None = None,
        finish_reason: str = "stop",
    ) -> None:
        self.response_text = response_text
        self.error = error
        self.finish_reason = finish_reason
        self.last_kwargs: dict | None = None
        self.call_count = 0

    async def create(self, **kwargs):  # type: ignore[no-untyped-def]
        self.last_kwargs = kwargs
        self.call_count += 1
        if self.error is not None:
            raise self.error
        if isinstance(self.response_text, list):
            idx = min(self.call_count - 1, len(self.response_text) - 1)
            content = self.response_text[idx]
        else:
            content = self.response_text
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    finish_reason=self.finish_reason,
                    message=SimpleNamespace(content=content),
                )
            ]
        )


class FakeNutritionService:
    """Configurable nutrition service test double."""

    def __init__(
        self,
        result: NutritionResult | None = None,
        error: Exception | None = None,
    ) -> None:
        self.result = result
        self.error = error

    async def calculate_for_recipe(self, recipe: GeneratedRecipeOutput) -> NutritionResult:
        if self.error is not None:
            raise self.error
        if self.result is not None:
            return self.result
        return NutritionResult(
            per_serving=NutritionPerServing(
                calories_kcal=420.0,
                protein_g=14.5,
                carbs_g=68.0,
                fat_g=11.0,
                fiber_g=6.2,
            ),
            reliability="high",
            coverage_ratio=1.0,
            matched_ingredients=len(recipe.ingredients),
            total_ingredients=len(recipe.ingredients),
        )


VALID_RECIPES_BATCH_JSON = """
{
  "recipes": [
    {
      "title": "Spicy Tomato Garlic Pasta",
      "description": "A quick vegetarian weeknight pasta tossed with blistered tomatoes and chili.",
      "prep_time_minutes": 10,
      "cook_time_minutes": 15,
      "difficulty": "beginner",
      "servings": 2,
      "ingredients": [
        {"name": "Pasta", "quantity": 200, "unit": "g", "notes": "penne or spaghetti"},
        {"name": "Tomato", "quantity": 3, "unit": "pieces", "notes": "diced"},
        {"name": "Onion", "quantity": 1, "unit": "medium", "notes": "sliced"},
        {"name": "Chilli", "quantity": 1, "unit": "piece", "notes": "finely chopped"},
        {"name": "Olive Oil", "quantity": 2, "unit": "tbsp", "notes": null}
      ],
      "instructions": [
        "Boil salted water and cook pasta until al dente.",
        "Saute onion and chilli in olive oil for 4 minutes, then add tomatoes.",
        "Toss cooked pasta into the tomato sauce and serve warm."
      ],
      "missing_ingredients": ["Olive Oil", "Salt"],
      "substitutions": [
        {
          "original_ingredient": "Olive Oil",
          "substitute_with": "Sunflower Oil",
          "notes": "Neutral cooking oil works well"
        }
      ]
    },
    {
      "title": "Caramelized Onion Tomato Pasta Skillet",
      "description": "One-pan sweet caramelized onion and pasta simmered in rich tomato juices.",
      "prep_time_minutes": 8,
      "cook_time_minutes": 20,
      "difficulty": "easy",
      "servings": 2,
      "ingredients": [
        {"name": "Pasta", "quantity": 180, "unit": "g", "notes": "fusilli"},
        {"name": "Onion", "quantity": 2, "unit": "medium", "notes": "thinly sliced"},
        {"name": "Tomato", "quantity": 2, "unit": "pieces", "notes": "chopped"},
        {"name": "Olive Oil", "quantity": 1, "unit": "tbsp", "notes": null}
      ],
      "instructions": [
        "Cook onions slowly in olive oil until golden brown.",
        "Add tomatoes, pasta, and water to cover, then simmer 12 minutes."
      ],
      "missing_ingredients": ["Olive Oil"],
      "substitutions": []
    },
    {
      "title": "Warm Chilled-Chilli Tomato Pasta Salad",
      "description": "Light tossed pasta salad with fresh diced tomato, crisp onion, and chilli.",
      "prep_time_minutes": 12,
      "cook_time_minutes": 10,
      "difficulty": "medium",
      "servings": 2,
      "ingredients": [
        {"name": "Pasta", "quantity": 180, "unit": "g", "notes": "farfalle"},
        {"name": "Tomato", "quantity": 3, "unit": "pieces", "notes": "fresh diced"},
        {"name": "Onion", "quantity": 1, "unit": "small", "notes": "finely minced"},
        {"name": "Chilli", "quantity": 1, "unit": "piece", "notes": "thinly sliced"}
      ],
      "instructions": [
        "Boil pasta, drain, and toss briefly with olive oil.",
        "Fold in fresh tomatoes, onion, and chilli before serving."
      ],
      "missing_ingredients": ["Salt"],
      "substitutions": []
    }
  ]
}
"""


class FakeRecipeImageService:
    """Offline recipe image stub for deterministic recipe generation tests."""

    def __init__(
        self,
        image_url: str | None = "https://www.themealdb.com/images/media/meals/pasta.jpg",
        error: Exception | None = None,
    ) -> None:
        self.image_url = image_url
        self.error = error

    async def find_recipe_image(
        self,
        recipe: GeneratedRecipeOutput,
        excluded_urls: set[str] | None = None,
    ) -> str | None:
        if self.error is not None:
            raise self.error
        if self.image_url and self.image_url not in (excluded_urls or set()):
            return self.image_url
        return None


def build_recipe_test_app(
    fake_completions: FakeGroqRecipeCompletions | None = None,
    groq_api_key: str = "gsk_test_key",
    fake_nutrition: FakeNutritionService | None = None,
    fake_image_service: FakeRecipeImageService | None = None,
) -> tuple[TestClient, InMemoryRecipeRlsStore]:
    settings = Settings(
        _env_file=None,
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_anon_key="test-anon-key",
        supabase_jwt_secret=TEST_JWT_SECRET,
        groq_api_key=groq_api_key,
        groq_recipe_model="qwen/qwen3.8-27b",
    )
    app = create_app(settings)
    store = InMemoryRecipeRlsStore()
    app.state.supabase_store = store
    if fake_completions is not None:
        app.state.recipe_generator = GroqRecipeGeneratorService(
            settings=settings, completions_client=fake_completions
        )
    app.state.nutrition_service = fake_nutrition or FakeNutritionService()
    app.state.recipe_image_service = fake_image_service or FakeRecipeImageService()
    return TestClient(app), store


def test_recipes_endpoints_require_authentication() -> None:
    client, _ = build_recipe_test_app(FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON))
    res_gen = client.post("/api/v1/recipes/generate", json={"ingredients": [{"name": "Pasta"}]})
    assert res_gen.status_code == 401
    assert client.get("/api/v1/recipes").status_code == 401
    assert client.get(f"/api/v1/recipes/{uuid4()}").status_code == 401
    res_fav = client.patch(
        f"/api/v1/recipes/{uuid4()}/favorite",
        json={"is_favorite": True},
    )
    assert res_fav.status_code == 401


def test_generate_personalizes_saves_pins_and_isolates_recipes() -> None:
    fake_ai = FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON)
    client, store = build_recipe_test_app(fake_ai)

    user_a = str(uuid4())
    user_b = str(uuid4())
    token_a = make_hs256_token(user_a)
    token_b = make_hs256_token(user_b)

    # Set My Food Profile preferences for User A
    res_prefs = client.put(
        "/api/v1/me/onboarding",
        json={
            "display_name": "Alice",
            "dietary_preferences": ["Vegetarian"],
            "allergies": ["Peanuts", "Dairy"],
            "cooking_preferences": {
                "skill_level": "beginner",
                "max_cook_time_minutes": 30,
                "preferred_cuisines": ["Italian"],
            },
            "default_servings": 2,
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_prefs.status_code == 200

    # Create a confirmed scan for User A
    scan_id = str(uuid4())
    store.tables["ingredient_scans"][scan_id] = {
        "id": scan_id,
        "user_id": user_a,
        "image_storage_path": None,
        "detected_ingredients": [],
        "confirmed_ingredients": [
            {"name": "Tomato", "quantity": 3, "unit": "pieces", "confidence": None},
            {"name": "Pasta", "quantity": 200, "unit": "g", "confidence": None},
        ],
        "status": "confirmed",
        "created_at": datetime.now(UTC).isoformat(),
        "updated_at": datetime.now(UTC).isoformat(),
    }

    # Generate recipe
    res_gen = client.post(
        "/api/v1/recipes/generate",
        json={
            "scan_id": scan_id,
            "ingredients": [
                {"name": "Tomato", "quantity": 3, "unit": "pieces"},
                {"name": "Onion", "quantity": 1, "unit": "medium"},
                {"name": "Chilli"},
                {"name": "Pasta", "quantity": 200, "unit": "g"},
            ],
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_gen.status_code == 201
    generated_recipes = res_gen.json()["recipes"]
    assert len(generated_recipes) == 3
    titles = [item["title"] for item in generated_recipes]
    assert len({title.lower() for title in titles}) == 3
    assert len(store.tables["recipes"]) == 3

    recipe = generated_recipes[0]
    recipe_id = recipe["id"]
    assert recipe["user_id"] == user_a
    assert recipe["scan_id"] == scan_id
    assert recipe["title"] == "Spicy Tomato Garlic Pasta"
    assert recipe["difficulty"] == "easy"  # normalized from "beginner"
    assert recipe["prep_time_minutes"] == 10
    assert recipe["cook_time_minutes"] == 15
    assert recipe["missing_ingredients"] == ["Olive Oil", "Salt"]
    assert recipe["substitutions"][0]["substitute_with"] == "Sunflower Oil"
    assert recipe["is_favorite"] is False

    # Confirm My Food Profile was passed in Groq prompt
    assert fake_ai.last_kwargs is not None
    assert fake_ai.last_kwargs["model"] == "qwen/qwen3.8-27b"
    assert fake_ai.last_kwargs["response_format"] == {"type": "json_object"}
    user_msg = fake_ai.last_kwargs["messages"][1]["content"]
    assert "Vegetarian" in user_msg
    assert "Peanuts, Dairy" in user_msg
    assert "Italian" in user_msg
    assert "30 minutes" in user_msg

    # Pin recipe in My Recipes
    res_pin = client.patch(
        f"/api/v1/recipes/{recipe_id}/favorite",
        json={"is_favorite": True},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_pin.status_code == 200
    assert res_pin.json()["is_favorite"] is True
    assert res_pin.json()["favorited_at"] is not None

    # List & filter My Recipes
    res_favs = client.get(
        "/api/v1/recipes?favorites_only=true",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_favs.status_code == 200
    assert len(res_favs.json()["recipes"]) == 1

    # Reopen saved recipe
    res_get = client.get(
        f"/api/v1/recipes/{recipe_id}",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_get.status_code == 200
    assert res_get.json()["title"] == "Spicy Tomato Garlic Pasta"

    # Strict user isolation: User B cannot see, open, or pin User A's recipe or scan
    res_list_b = client.get("/api/v1/recipes", headers={"Authorization": f"Bearer {token_b}"})
    assert res_list_b.json()["recipes"] == []
    res_get_b = client.get(
        f"/api/v1/recipes/{recipe_id}",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert res_get_b.status_code == 404
    assert (
        client.patch(
            f"/api/v1/recipes/{recipe_id}/favorite",
            json={"is_favorite": True},
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/recipes/generate",
            json={"scan_id": scan_id},
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 404
    )


def test_allergen_conflict_is_rejected_without_saving_and_avoids_false_positives() -> None:
    # Recipe containing butter should be rejected for Dairy allergy
    dairy_recipe_json = VALID_RECIPES_BATCH_JSON.replace('"Olive Oil"', '"Butter"', 1)
    client, store = build_recipe_test_app(FakeGroqRecipeCompletions(dairy_recipe_json))
    user_id = str(uuid4())
    token = make_hs256_token(user_id)

    client.put(
        "/api/v1/me/onboarding",
        json={
            "display_name": "Bob",
            "dietary_preferences": [],
            "allergies": ["Dairy"],
            "cooking_preferences": {
                "skill_level": "beginner",
                "max_cook_time_minutes": 45,
                "preferred_cuisines": [],
            },
            "default_servings": 2,
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    res = client.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 502
    assert "allergy" in res.json()["error"]["message"].lower()
    assert store.tables["recipes"] == {}

    # Word-boundary check: eggplant & butternut squash must NOT false-trigger Eggs / Dairy
    safe_output = GeneratedRecipeOutput.model_validate(
        {
            "title": "Roasted Eggplant and Butternut Squash",
            "description": "Simple roasted vegetables.",
            "prep_time_minutes": 10,
            "cook_time_minutes": 25,
            "difficulty": "easy",
            "servings": 2,
            "ingredients": [
                {"name": "Eggplant", "quantity": 1, "unit": "whole"},
                {"name": "Butternut Squash", "quantity": 300, "unit": "g"},
            ],
            "instructions": ["Roast until tender."],
            "missing_ingredients": [],
            "substitutions": [],
        }
    )
    assert find_allergen_conflicts(safe_output, ["Eggs", "Dairy"]) == []


def test_recipe_generation_error_states_and_unconfirmed_scan_guard() -> None:
    user_id = str(uuid4())
    token = make_hs256_token(user_id)

    # Unconfirmed scan cannot generate via scan_id alone
    client_ok, store = build_recipe_test_app(FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON))
    unconfirmed_id = str(uuid4())
    store.tables["ingredient_scans"][unconfirmed_id] = {
        "id": unconfirmed_id,
        "user_id": user_id,
        "image_storage_path": None,
        "detected_ingredients": [{"name": "Tomato", "confidence": 0.9}],
        "confirmed_ingredients": None,
        "status": "detected",
        "created_at": datetime.now(UTC).isoformat(),
        "updated_at": datetime.now(UTC).isoformat(),
    }
    res_unconfirmed = client_ok.post(
        "/api/v1/recipes/generate",
        json={"scan_id": unconfirmed_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_unconfirmed.status_code == 400

    # Malformed AI JSON -> 502
    client_bad, _ = build_recipe_test_app(FakeGroqRecipeCompletions("not json"))
    assert (
        client_bad.post(
            "/api/v1/recipes/generate",
            json={"ingredients": [{"name": "Tomato"}]},
            headers={"Authorization": f"Bearer {token}"},
        ).status_code
        == 502
    )

    # Timeout -> 504
    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    client_timeout, _ = build_recipe_test_app(
        FakeGroqRecipeCompletions(error=APITimeoutError(request=req))
    )
    assert (
        client_timeout.post(
            "/api/v1/recipes/generate",
            json={"ingredients": [{"name": "Tomato"}]},
            headers={"Authorization": f"Bearer {token}"},
        ).status_code
        == 504
    )

    # Rate limit -> 429
    rl_resp = httpx.Response(
        429,
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )
    client_rl, _ = build_recipe_test_app(
        FakeGroqRecipeCompletions(
            error=RateLimitError(message="rate_limit_exceeded", response=rl_resp, body=None)
        )
    )
    assert (
        client_rl.post(
            "/api/v1/recipes/generate",
            json={"ingredients": [{"name": "Tomato"}]},
            headers={"Authorization": f"Bearer {token}"},
        ).status_code
        == 429
    )

    # Missing GROQ_API_KEY -> 503
    client_nokey, _ = build_recipe_test_app(fake_completions=None, groq_api_key="")
    assert (
        client_nokey.post(
            "/api/v1/recipes/generate",
            json={"ingredients": [{"name": "Tomato"}]},
            headers={"Authorization": f"Bearer {token}"},
        ).status_code
        == 503
    )


def test_markdown_fenced_and_truncated_groq_responses() -> None:
    user_id = str(uuid4())
    token = make_hs256_token(user_id)

    fenced_json = f"```json\n{VALID_RECIPES_BATCH_JSON.strip()}\n```"
    client_fenced, _ = build_recipe_test_app(FakeGroqRecipeCompletions(fenced_json))
    res_fenced = client_fenced.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}, {"name": "Tomato"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_fenced.status_code == 201
    fenced_recipes = res_fenced.json()["recipes"]
    assert len(fenced_recipes) == 3
    assert fenced_recipes[0]["title"] == "Spicy Tomato Garlic Pasta"
    assert fenced_recipes[0]["nutrition_per_serving"]["calories_kcal"] == 420.0
    assert fenced_recipes[0]["nutrition_reliability"] == "high"

    # Duplicate recipe titles in a 3-recipe batch must be rejected cleanly
    duplicate_json = VALID_RECIPES_BATCH_JSON.replace(
        '"Caramelized Onion Tomato Pasta Skillet"',
        '"Spicy Tomato Garlic Pasta"',
    )
    client_dup, store_dup = build_recipe_test_app(FakeGroqRecipeCompletions(duplicate_json))
    res_dup = client_dup.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}, {"name": "Tomato"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_dup.status_code == 502
    assert store_dup.tables["recipes"] == {}

    client_trunc, _ = build_recipe_test_app(
        FakeGroqRecipeCompletions('{"recipes": [{"title": "Cut Off', finish_reason="length")
    )
    res_trunc = client_trunc.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_trunc.status_code == 502
    assert "incomplete" in res_trunc.json()["error"]["message"].lower()

    # Transient invalid response on attempt 1 recovers cleanly on retry attempt 2
    retry_ai = FakeGroqRecipeCompletions(['{"recipes": "broken"}', VALID_RECIPES_BATCH_JSON])
    client_retry, _ = build_recipe_test_app(retry_ai)
    res_retry = client_retry.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}, {"name": "Tomato"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_retry.status_code == 201
    assert retry_ai.call_count == 2
    assert len(res_retry.json()["recipes"]) == 3


def test_declared_allergy_precheck_returns_400_before_groq() -> None:
    fake_ai = FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON)
    client, _ = build_recipe_test_app(fake_ai)
    token = make_hs256_token(str(uuid4()))

    client.put(
        "/api/v1/me/onboarding",
        json={
            "display_name": "Claire",
            "dietary_preferences": [],
            "allergies": ["Peanuts"],
            "cooking_preferences": {
                "skill_level": "beginner",
                "max_cook_time_minutes": 45,
                "preferred_cuisines": [],
            },
            "default_servings": 2,
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    res = client.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Peanut Butter"}, {"name": "Banana"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 400
    assert "peanuts" in res.json()["error"]["message"].lower()
    assert fake_ai.last_kwargs is None


def test_recipe_generation_succeeds_even_when_nutrition_fails() -> None:
    client, _ = build_recipe_test_app(
        FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON),
        fake_nutrition=FakeNutritionService(error=RuntimeError("USDA crashed")),
    )
    token = make_hs256_token(str(uuid4()))

    res = client.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}, {"name": "Tomato"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 201
    recipes = res.json()["recipes"]
    assert len(recipes) == 3
    assert recipes[0]["title"] == "Spicy Tomato Garlic Pasta"
    for item in recipes:
        assert item["nutrition_per_serving"] is None
        assert item["nutrition_reliability"] == "unavailable"


def test_end_to_end_mvp_workflow_integration() -> None:
    fake_ai = FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON)
    client, _ = build_recipe_test_app(fake_ai)
    token = make_hs256_token(str(uuid4()))

    # 1. Complete onboarding (My Food Profile)
    res_onboard = client.put(
        "/api/v1/me/onboarding",
        json={
            "display_name": "Janani",
            "dietary_preferences": ["Vegetarian"],
            "allergies": ["Peanuts"],
            "cooking_preferences": {
                "skill_level": "beginner",
                "max_cook_time_minutes": 30,
                "preferred_cuisines": ["Italian"],
            },
            "default_servings": 2,
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_onboard.status_code == 200

    # 2. Save confirmed ingredients manually (Cook with Chefora)
    res_manual = client.post(
        "/api/v1/scans/manual",
        json={
            "ingredients": [
                {"name": "Tomato", "quantity": 3, "unit": "pieces"},
                {"name": "Onion", "quantity": 1, "unit": "medium"},
                {"name": "Chilli"},
                {"name": "Pasta", "quantity": 200, "unit": "g"},
            ]
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_manual.status_code == 201
    scan_id = res_manual.json()["id"]

    # 3. Generate 3 distinct recipe options + nutrition
    res_recipe = client.post(
        "/api/v1/recipes/generate",
        json={"scan_id": scan_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_recipe.status_code == 201
    recipes = res_recipe.json()["recipes"]
    assert len(recipes) == 3
    assert len({item["title"] for item in recipes}) == 3
    selected_recipe = recipes[1]
    assert selected_recipe["nutrition_per_serving"]["protein_g"] == 14.5
    assert selected_recipe["nutrition_reliability"] == "high"

    # 4. Open selected recipe details and pin in My Recipes
    res_detail = client.get(
        f"/api/v1/recipes/{selected_recipe['id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_detail.status_code == 200
    assert res_detail.json()["title"] == selected_recipe["title"]
    assert len(res_detail.json()["instructions"]) >= 1

    res_pin = client.patch(
        f"/api/v1/recipes/{selected_recipe['id']}/favorite",
        json={"is_favorite": True},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_pin.status_code == 200
    assert res_pin.json()["is_favorite"] is True

    res_list = client.get(
        "/api/v1/recipes?favorites_only=true",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_list.status_code == 200
    assert len(res_list.json()["recipes"]) == 1
    assert res_list.json()["recipes"][0]["id"] == selected_recipe["id"]


def test_instruction_prompt_budget_and_step_normalization() -> None:
    fake_ai = FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON)
    client, _ = build_recipe_test_app(fake_ai)
    token = make_hs256_token(str(uuid4()))

    res = client.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Pasta"}, {"name": "Tomato"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 201
    assert fake_ai.last_kwargs is not None
    assert fake_ai.last_kwargs["max_tokens"] >= 2400

    system_prompt = fake_ai.last_kwargs["messages"][0]["content"]
    assert "5 to 8" in system_prompt
    assert "2 to 4" in system_prompt
    assert "heat level" in system_prompt
    assert "visual/texture/aroma" in system_prompt
    assert "seasoning" in system_prompt

    parsed = GeneratedRecipeOutput(
        title="Herb Tomato Skillet",
        description="A warm pantry tomato pasta skillet.",
        prep_time_minutes=10,
        cook_time_minutes=20,
        difficulty="easy",
        servings=2,
        ingredients=[{"name": "Tomato", "quantity": 2, "unit": "pieces"}],
        instructions=[
            "Step 1: Warm olive oil over medium heat for 1 minute until shimmering.",
            "2. Add chopped onions and sweat gently until translucent and fragrant.",
        ],
    )
    assert parsed.instructions == [
        "Warm olive oil over medium heat for 1 minute until shimmering.",
        "Add chopped onions and sweat gently until translucent and fragrant.",
    ]

import asyncio
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.schemas.profile import CookingPreferences, UserPreferencesResponse
from app.schemas.scan import ConfirmedIngredientInput
from app.services.culinary_retriever import (
    CulinaryRetrieverService,
    rank_raw_candidates,
)
from app.services.ingredient_normalizer import (
    IngredientNormalizer,
    normalize_ingredient_text,
)
from app.services.recipe_generator import GroqRecipeGeneratorService
from scripts.import_culinarydb import import_culinarydb, load_and_prepare_culinarydb
from tests.test_recipes import (
    TEST_JWT_SECRET,
    VALID_RECIPES_BATCH_JSON,
    FakeGroqRecipeCompletions,
    FakeNutritionService,
    InMemoryRecipeRlsStore,
    make_hs256_token,
)

SAMPLE_INGREDIENTS_ROWS = [
    {
        "entity_id": 259,
        "canonical_name": "Garlic",
        "normalized_name": "garlic",
        "category": "Vegetable",
        "is_compound": False,
        "synonyms": ["garlic"],
        "constituent_ingredients": [],
    },
    {
        "entity_id": 348,
        "canonical_name": "Onion",
        "normalized_name": "onion",
        "category": "Vegetable",
        "is_compound": False,
        "synonyms": ["onion"],
        "constituent_ingredients": [],
    },
    {
        "entity_id": 362,
        "canonical_name": "Capsicum",
        "normalized_name": "capsicum",
        "category": "Vegetable",
        "is_compound": False,
        "synonyms": ["capsicum", "paprika", "pepper bell", "pepper sweet"],
        "constituent_ingredients": [],
    },
    {
        "entity_id": 364,
        "canonical_name": "Tomato",
        "normalized_name": "tomato",
        "category": "Vegetable",
        "is_compound": False,
        "synonyms": ["tomato"],
        "constituent_ingredients": [],
    },
    {
        "entity_id": 484,
        "canonical_name": "Pasta",
        "normalized_name": "pasta",
        "category": "Cereal",
        "is_compound": False,
        "synonyms": ["pasta"],
        "constituent_ingredients": [],
    },
    {
        "entity_id": 992,
        "canonical_name": "Cayenne",
        "normalized_name": "cayenne",
        "category": "Spice",
        "is_compound": False,
        "synonyms": ["cayenne", "green chilli", "red chilli"],
        "constituent_ingredients": [],
    },
    {
        "entity_id": 822,
        "canonical_name": "Miso",
        "normalized_name": "miso",
        "category": "Fermented",
        "is_compound": False,
        "synonyms": ["miso"],
        "constituent_ingredients": [],
    },
    {
        "entity_id": 823,
        "canonical_name": "Tofu",
        "normalized_name": "tofu",
        "category": "Legume",
        "is_compound": False,
        "synonyms": ["tofu"],
        "constituent_ingredients": [],
    },
    {
        "entity_id": 2001,
        "canonical_name": "Ginger Garlic Paste",
        "normalized_name": "ginger garlic paste",
        "category": "Spice",
        "is_compound": True,
        "synonyms": ["ginger garlic paste"],
        "constituent_ingredients": ["ginger", "garlic"],
    },
    {
        "entity_id": 2003,
        "canonical_name": "Chaat Masala",
        "normalized_name": "chaat masala",
        "category": "Spice",
        "is_compound": True,
        "synonyms": ["chaat masala"],
        "constituent_ingredients": ["asafoetida", "sesame seed", "garlic"],
    },
]


class FakeReferenceStore:
    """In-memory mock for CulinaryDB tables and RPC retrieval."""

    def __init__(
        self,
        *,
        ingredients: list[dict[str, Any]] | None = None,
        aliases: list[dict[str, Any]] | None = None,
        rpc_rows: list[dict[str, Any]] | None = None,
        rpc_error: Exception | None = None,
    ) -> None:
        self.ingredients = ingredients if ingredients is not None else list(SAMPLE_INGREDIENTS_ROWS)
        self.aliases = aliases or [
            {
                "normalized_alias": "green bell pepper",
                "entity_id": 362,
                "alias_source": "recipe_alias",
            }
        ]
        self.rpc_rows = rpc_rows or []
        self.rpc_error = rpc_error
        self.last_rpc_call: dict[str, Any] | None = None

    async def select_many_admin(
        self,
        table: str,
        select: str = "*",
        filters: dict[str, str] | None = None,
        order_by: str | None = None,
        limit: int = 2000,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        if table == "culinarydb_ingredients":
            return self.ingredients[offset : offset + limit]
        if table == "culinarydb_ingredient_aliases":
            return self.aliases[offset : offset + limit]
        return []

    async def select_in_admin(
        self,
        table: str,
        column: str,
        values: list[Any],
        select: str | None = None,
    ) -> list[dict[str, Any]]:
        if table != "culinarydb_ingredient_aliases":
            return []
        cleaned = {str(v).strip().strip('"') for v in values}
        return [row for row in self.aliases if row[column] in cleaned]

    async def call_rpc(
        self,
        function_name: str,
        payload: dict[str, Any],
        user_token: str,
        timeout: float = 8.0,
    ) -> list[dict[str, Any]]:
        self.last_rpc_call = {"function_name": function_name, "payload": payload}
        if self.rpc_error is not None:
            raise self.rpc_error
        return self.rpc_rows


class FakeBatchImportClient:
    """In-memory mock supporting select_in_admin + upsert_batch_admin for importer tests."""

    def __init__(self) -> None:
        self.tables: dict[str, dict[Any, dict[str, Any]]] = {
            "culinarydb_ingredients": {},
            "culinarydb_ingredient_aliases": {},
            "culinarydb_recipes": {},
            "culinarydb_recipe_ingredients": {},
        }

    async def select_in_admin(
        self,
        table: str,
        column: str,
        values: list[Any],
        select: str | None = None,
    ) -> list[dict[str, Any]]:
        key_set = set(values)
        return [{column: k} for k in self.tables[table] if k in key_set]

    async def upsert_batch_admin(
        self,
        table: str,
        rows: list[dict[str, Any]],
        on_conflict: str,
    ) -> int:
        keys = on_conflict.split(",")
        for row in rows:
            pk = row[keys[0]] if len(keys) == 1 else tuple(row[k] for k in keys)
            self.tables[table][pk] = row
        return len(rows)


def _write_sample_culinarydb_dir(base_dir: Path) -> None:
    (base_dir / "01_Recipe_Details.csv").write_text(
        "Recipe ID,Title,Source,Cuisine\n"
        "1,Spicy Tomato Pasta,TARLA_DALAL,Indian Subcontinent\n"
        "2,Simple Onion Pasta,ALLRECIPES,Italy\n"
        "bad_id,Broken Row,SRC,Italy\n",
        encoding="utf-8",
    )
    (base_dir / "02_Ingredients.csv").write_text(
        "Aliased Ingredient Name,Ingredient Synonyms,Entity ID,Category\n"
        "Tomato,tomato,364,Vegetable\n"
        "Onion,onion,348,Vegetable\n"
        "Capsicum,capsicum; pepper-bell,362,Vegetable\n"
        "Pasta,pasta,484,Cereal\n",
        encoding="utf-8",
    )
    (base_dir / "03_Compound_Ingredients.csv").write_text(
        "Compound Ingredient Name,Compound Ingredient Synonyms,"
        "entity_id,Contituent Ingredients,Category\n"
        'Ginger Garlic Paste,ginger garlic paste,2001,"ginger, garlic",Spice\n',
        encoding="utf-8",
    )
    (base_dir / "04_Recipe-Ingredients_Aliases.csv").write_text(
        "Recipe ID,Original Ingredient Name,Aliased Ingredient Name,Entity ID\n"
        "1,capsicum,capsicum ,362\n"
        "1,green bell pepper,pepper bell ,362\n"
        "1,tomatoes,tomato ,364\n"
        "1,ginger garlic paste,ginger garlic paste ,2001\n"
        "999,ghost orphan,ghost,364\n",
        encoding="utf-8",
    )


def test_culinarydb_csv_validation_dedup_compound_and_idempotent_import(tmp_path: Path) -> None:
    # Missing required column must fail cleanly
    bad_dir = tmp_path / "bad"
    bad_dir.mkdir()
    _write_sample_culinarydb_dir(bad_dir)
    (bad_dir / "01_Recipe_Details.csv").write_text("Recipe ID,Title\n1,Test\n", encoding="utf-8")
    with pytest.raises(ValueError, match="missing required column"):
        load_and_prepare_culinarydb(bad_dir)

    # Valid directory + ZIP + duplicate (Recipe ID, Entity ID) merging
    good_dir = tmp_path / "good"
    good_dir.mkdir()
    _write_sample_culinarydb_dir(good_dir)

    zip_path = tmp_path / "CulinaryDB.zip"
    with zipfile.ZipFile(zip_path, "w") as zf:
        for csv_file in good_dir.glob("*.csv"):
            zf.write(csv_file, arcname=csv_file.name)

    parsed = load_and_prepare_culinarydb(zip_path)
    assert parsed.stats["culinarydb_recipes"].invalid == 1
    assert parsed.stats["culinarydb_recipe_ingredients"].invalid == 1  # orphan recipe 999
    assert parsed.stats["culinarydb_recipe_ingredients"].skipped == 1  # duplicate (1, 362)
    assert len(parsed.recipe_ingredients) == 3

    link_362 = next(r for r in parsed.recipe_ingredients if r["entity_id"] == 362)
    assert link_362["original_names"] == ["capsicum", "green bell pepper"]
    assert link_362["aliased_name"] == "capsicum"
    compound = next(r for r in parsed.ingredients if r["entity_id"] == 2001)
    assert compound["is_compound"] is True
    assert compound["constituent_ingredients"] == ["ginger", "garlic"]

    # Idempotent batch import tracks inserted on run 1 and updated on run 2
    fake_client = FakeBatchImportClient()
    first = asyncio.run(
        import_culinarydb(zip_path, client=fake_client, batch_size=2, dry_run=False)  # type: ignore[arg-type]
    )
    assert first.stats["culinarydb_recipes"].inserted == 2
    assert first.stats["culinarydb_recipes"].updated == 0

    second = asyncio.run(
        import_culinarydb(zip_path, client=fake_client, batch_size=2, dry_run=False)  # type: ignore[arg-type]
    )
    assert second.stats["culinarydb_recipes"].inserted == 0
    assert second.stats["culinarydb_recipes"].updated == 2


def test_ingredient_normalization_aliases_compound_and_unmatched() -> None:
    assert normalize_ingredient_text("  #Tomato-Puree# ") == "tomato puree"
    assert normalize_ingredient_text("corn=starch") == "corn starch"

    store = FakeReferenceStore()
    normalizer = IngredientNormalizer(store=store)  # type: ignore[arg-type]

    report = asyncio.run(
        normalizer.normalize_ingredients(
            [
                ConfirmedIngredientInput(name="Fresh Chopped Tomatoes"),
                ConfirmedIngredientInput(name="green bell pepper"),
                ConfirmedIngredientInput(name="chilli"),
                ConfirmedIngredientInput(name="Ginger Garlic Paste"),
                ConfirmedIngredientInput(name="Mystery Unicorn Herb"),
            ]
        )
    )

    matched_ids = {m.original_name: m.entity_id for m in report.matched}
    assert matched_ids["Fresh Chopped Tomatoes"] == 364
    assert matched_ids["green bell pepper"] == 362
    assert matched_ids["chilli"] == 992
    assert matched_ids["Ginger Garlic Paste"] == 2001

    compound_match = next(m for m in report.matched if m.entity_id == 2001)
    assert compound_match.is_compound is True
    assert compound_match.constituent_ingredients == ("ginger", "garlic")

    # Unmatched ingredient must be preserved rather than aggressively fuzzy-mapped or dropped
    assert report.unmatched == ["Mystery Unicorn Herb"]

    # Compound constituents and allergen synonyms (e.g. Miso/Tofu for Soy) must be excluded
    excluded_sesame = asyncio.run(normalizer.resolve_excluded_entity_ids(["Sesame"]))
    assert 2003 in excluded_sesame
    excluded_soy = asyncio.run(normalizer.resolve_excluded_entity_ids(["Soy"]))
    assert 822 in excluded_soy
    assert 823 in excluded_soy


def test_recipe_retrieval_ranking_missing_ingredients_cuisine_and_empty() -> None:
    ranked = rank_raw_candidates(
        [
            {
                "recipe_id": 10,
                "title": "High-Missing Onion Soup",
                "cuisine": "France",
                "ingredient_count": 10,
                "matched_count": 2,
                "missing_count": 8,
                "matched_ingredients": ["Onion", "Tomato"],
                "missing_ingredients": ["A", "B", "C", "D", "E", "F", "G", "H"],
            },
            {
                "recipe_id": 20,
                "title": "Quick Tomato Pasta",
                "cuisine": "Italy",
                "ingredient_count": 4,
                "matched_count": 3,
                "missing_count": 1,
                "matched_ingredients": ["Tomato", "Onion", "Pasta"],
                "missing_ingredients": ["Olive Oil"],
            },
            {
                "recipe_id": 30,
                "title": "Masala Tomato Pasta",
                "cuisine": "Indian Subcontinent",
                "ingredient_count": 4,
                "matched_count": 3,
                "missing_count": 1,
                "matched_ingredients": ["Tomato", "Onion", "Pasta"],
                "missing_ingredients": ["Garam Masala"],
            },
        ],
        preferred_cuisines=["indian subcontinent"],
        limit=5,
    )

    # Indian cuisine boost places recipe 30 ahead of 20; 20 beats high-missing recipe 10
    assert [c.source_id for c in ranked] == [30, 20, 10]
    assert ranked[0].missing_ingredients == ["Garam Masala"]
    assert ranked[0].match_score > ranked[1].match_score > ranked[2].match_score

    # Empty / unmatched input returns clean empty result without errors
    retriever = CulinaryRetrieverService(store=FakeReferenceStore())
    now = datetime.now(UTC)
    prefs = UserPreferencesResponse(
        user_id=uuid4(),
        dietary_preferences=[],
        allergies=[],
        cooking_preferences=CookingPreferences(preferred_cuisines=["Indian"]),
        default_servings=2,
        created_at=now,
        updated_at=now,
    )
    empty_res = asyncio.run(
        retriever.retrieve_candidates(
            ingredients=[ConfirmedIngredientInput(name="Unlisted Alien Fruit")],
            preferences=prefs,
            user_token="token",
        )
    )
    assert empty_res.candidates == []
    assert empty_res.source_ids == []
    assert empty_res.normalization.unmatched == ["Unlisted Alien Fruit"]

    # Retrieval DB error fails open gracefully
    broken_retriever = CulinaryRetrieverService(
        store=FakeReferenceStore(rpc_error=RuntimeError("PostgREST down"))
    )
    err_res = asyncio.run(
        broken_retriever.retrieve_candidates(
            ingredients=[ConfirmedIngredientInput(name="Tomato")],
            preferences=prefs,
            user_token="token",
        )
    )
    assert err_res.available is False
    assert err_res.candidates == []


def _build_hybrid_test_app(
    *,
    fake_ai: FakeGroqRecipeCompletions,
    retriever: CulinaryRetrieverService | None,
) -> tuple[TestClient, InMemoryRecipeRlsStore]:
    settings = Settings(
        _env_file=None,
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_anon_key="test-anon-key",
        supabase_jwt_secret=TEST_JWT_SECRET,
        groq_api_key="gsk_test_key",
        groq_recipe_model="qwen/qwen3.8-27b",
    )
    app = create_app(settings)
    store = InMemoryRecipeRlsStore()
    app.state.supabase_store = store
    app.state.recipe_generator = GroqRecipeGeneratorService(
        settings=settings, completions_client=fake_ai
    )
    app.state.nutrition_service = FakeNutritionService()
    app.state.culinary_retriever = retriever
    return TestClient(app), store


def test_hybrid_generation_sends_compact_context_persists_rag_ids_and_preserves_safety() -> None:
    fake_ai = FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON)
    fake_ref_store = FakeReferenceStore(
        rpc_rows=[
            {
                "recipe_id": 42,
                "title": "Tomato Garlic Pasta",
                "cuisine": "Italy",
                "source": "ALLRECIPES",
                "ingredient_count": 5,
                "matched_count": 3,
                "missing_count": 2,
                "matched_ingredients": ["Tomato", "Onion", "Pasta"],
                "missing_ingredients": ["Olive Oil", "Garlic"],
            }
        ]
    )
    retriever = CulinaryRetrieverService(store=fake_ref_store)
    client, store = _build_hybrid_test_app(fake_ai=fake_ai, retriever=retriever)

    user_id = str(uuid4())
    token = make_hs256_token(user_id)
    client.put(
        "/api/v1/me/onboarding",
        json={
            "display_name": "Chef",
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

    res = client.post(
        "/api/v1/recipes/generate",
        json={
            "ingredients": [
                {"name": "Tomato", "quantity": 2, "unit": "pieces"},
                {"name": "Onion", "quantity": 1, "unit": "medium"},
                {"name": "Pasta", "quantity": 200, "unit": "g"},
            ]
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 201
    recipes = res.json()["recipes"]
    assert len(recipes) == 3
    for item in recipes:
        assert item["rag_source_ids"] == [42]
        assert store.tables["recipes"][item["id"]]["rag_source_ids"] == [42]

    # Groq received compact CulinaryDB reference context (not full dataset)
    assert fake_ai.last_kwargs is not None
    prompt_text = fake_ai.last_kwargs["messages"][1]["content"]
    assert "Tomato Garlic Pasta (Italy)" in prompt_text
    assert "inspiration only" in prompt_text.lower()

    # Allergy pre-check STILL rejects confirmed allergen before Groq even with CulinaryDB enabled
    fake_ai.last_kwargs = None
    res_allergy = client.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Peanut Butter"}, {"name": "Tomato"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_allergy.status_code == 400
    assert fake_ai.last_kwargs is None


def test_generation_succeeds_when_culinarydb_fails_or_disabled() -> None:
    token = make_hs256_token(str(uuid4()))

    # 1. Retriever raises unexpected database failure
    fake_ai_fail = FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON)
    broken = CulinaryRetrieverService(
        store=FakeReferenceStore(rpc_error=RuntimeError("DB offline"))
    )
    client_fail, _ = _build_hybrid_test_app(fake_ai=fake_ai_fail, retriever=broken)
    res_fail = client_fail.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Tomato"}, {"name": "Pasta"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_fail.status_code == 201
    assert len(res_fail.json()["recipes"]) == 3
    assert res_fail.json()["recipes"][0]["rag_source_ids"] == []

    # 2. CulinaryDB completely disabled (empty store / no reference rows)
    fake_ai_empty = FakeGroqRecipeCompletions(VALID_RECIPES_BATCH_JSON)
    empty_retriever = CulinaryRetrieverService(
        store=FakeReferenceStore(ingredients=[], aliases=[], rpc_rows=[])
    )
    client_empty, _ = _build_hybrid_test_app(fake_ai=fake_ai_empty, retriever=empty_retriever)
    res_empty = client_empty.post(
        "/api/v1/recipes/generate",
        json={"ingredients": [{"name": "Tomato"}, {"name": "Pasta"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_empty.status_code == 201
    assert len(res_empty.json()["recipes"]) == 3
    assert res_empty.json()["recipes"][0]["rag_source_ids"] == []


def test_safe_ingredients_with_soy_allergy_recovers_when_ai_first_suggests_soy_sauce() -> None:
    soy_conflict_batch = VALID_RECIPES_BATCH_JSON.replace('"Olive Oil"', '"Soy Sauce"', 1)
    safe_batch = VALID_RECIPES_BATCH_JSON.replace('"Olive Oil"', '"Sesame Oil"')
    fake_ai = FakeGroqRecipeCompletions([soy_conflict_batch, safe_batch])
    client, _ = _build_hybrid_test_app(
        fake_ai=fake_ai,
        retriever=CulinaryRetrieverService(store=FakeReferenceStore()),
    )

    token = make_hs256_token(str(uuid4()))
    client.put(
        "/api/v1/me/onboarding",
        json={
            "display_name": "Alex",
            "dietary_preferences": ["Vegetarian"],
            "allergies": ["Soy"],
            "cooking_preferences": {
                "skill_level": "beginner",
                "max_cook_time_minutes": 30,
                "preferred_cuisines": [],
            },
            "default_servings": 2,
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    # Safe vegetables (bell pepper, carrot, spring onion) must not fail permanently
    # just because AI suggested soy sauce on attempt 1.
    res = client.post(
        "/api/v1/recipes/generate",
        json={
            "ingredients": [
                {"name": "bell pepper"},
                {"name": "carrot"},
                {"name": "spring onion"},
            ]
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 201
    assert fake_ai.call_count == 2
    user_msg = fake_ai.last_kwargs["messages"][1]["content"]
    assert "soy sauce" in user_msg.lower()
    assert len(res.json()["recipes"]) == 3

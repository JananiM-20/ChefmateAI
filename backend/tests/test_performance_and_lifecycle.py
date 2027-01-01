import asyncio
import threading
import time
from datetime import UTC, datetime, timedelta
from io import BytesIO
from types import SimpleNamespace
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import Settings
from app.core.dependencies import (
    close_shared_resources,
    get_shared_culinary_retriever,
    get_shared_nutrition_service,
    get_shared_recipe_generator,
    get_shared_recipe_image_service,
    get_shared_supabase_store,
    get_shared_vision_service,
)
from app.db.supabase_rest import SupabaseRestClient
from app.main import create_app
from app.schemas.recipe import GeneratedRecipeOutput, RecipeIngredient
from app.services.ingredient_normalizer import IngredientNormalizer
from app.services.nutrition import NutritionService
from app.services.recipe_service import RecipeService
from app.services.scan_service import ScanService
from app.services.vision import GroqVisionService
from tests.test_recipes import (
    FakeGroqRecipeCompletions,
    InMemoryRecipeRlsStore,
    make_hs256_token,
)
from tests.test_scans import FakeGroqCompletions, InMemoryScanRlsStore


def _make_jpeg_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (120, 90), color=(200, 120, 80)).save(buf, format="JPEG")
    return buf.getvalue()


def test_jwks_verification_runs_in_worker_thread_and_maps_timeout_to_503() -> None:
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    user_id = str(uuid4())
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": user_id,
            "email": "async-jwks@example.com",
            "role": "authenticated",
            "aud": "authenticated",
            "iss": "https://example.supabase.co/auth/v1",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        },
        private_key,
        algorithm="ES256",
        headers={"kid": "ec-thread"},
    )

    caller_threads: list[int] = []

    class ThreadRecordingJwksClient:
        def get_signing_key_from_jwt(self, _tok: str) -> SimpleNamespace:
            caller_threads.append(threading.get_ident())
            return SimpleNamespace(key=public_key)

    settings = Settings(
        _env_file=None,
        app_env="test",
        supabase_url="https://example.supabase.co",
    )
    app = create_app(settings)
    app.state.jwks_client = ThreadRecordingJwksClient()
    store = InMemoryRecipeRlsStore()

    class EsStore(InMemoryRecipeRlsStore):
        @staticmethod
        def _uid(user_token: str) -> str:
            claims = jwt.decode(
                user_token,
                public_key,
                algorithms=["ES256"],
                audience="authenticated",
                issuer="https://example.supabase.co/auth/v1",
            )
            return str(claims["sub"])

    store_es = EsStore()
    app.state.supabase_store = store_es
    del store

    main_thread_id = threading.get_ident()
    with TestClient(app) as client:
        res = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 200
        assert len(caller_threads) == 1
        assert caller_threads[0] != main_thread_id

        # Map TimeoutError during JWKS fetch cleanly to 503
        def raise_timeout(_tok: str) -> None:
            raise TimeoutError("jwks timed out")

        app.state.jwks_client = SimpleNamespace(get_signing_key_from_jwt=raise_timeout)
        res_timeout = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
        assert res_timeout.status_code == 503


@pytest.mark.anyio
async def test_scan_service_runs_image_preprocessing_in_worker_thread() -> None:
    store = InMemoryScanRlsStore()
    vision = GroqVisionService(
        settings=Settings(_env_file=None, app_env="test", groq_api_key="test"),
        completions_client=FakeGroqCompletions('{"ingredients": [{"name": "tomato"}]}'),
    )
    service = ScanService(store=store, vision_service=vision)

    uid = uuid4()
    token = make_hs256_token(str(uid))
    user = SimpleNamespace(
        id=uid,
        email="scan@example.com",
        role="authenticated",
        access_token=token,
    )
    result = await service.create_scan(user, _make_jpeg_bytes())  # type: ignore[arg-type]
    assert result.status == "detected"
    assert [item.name for item in result.detected_ingredients] == ["tomato"]


@pytest.mark.anyio
async def test_nutrition_transient_error_does_not_poison_mem_cache() -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise httpx.ConnectTimeout("Temporary USDA timeout", request=request)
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

    service = NutritionService(
        settings=Settings(_env_file=None, app_env="test"),
        transport=httpx.MockTransport(handler),
    )
    recipe = GeneratedRecipeOutput(
        title="Tomato Soup",
        description="Simple tomato soup.",
        prep_time_minutes=5,
        cook_time_minutes=10,
        difficulty="easy",
        servings=1,
        ingredients=[RecipeIngredient(name="tomato", quantity=100, unit="g")],
        instructions=["Simmer tomatoes gently for 10 minutes."],
    )

    first = await service.calculate_for_recipe(recipe)
    assert first.reliability == "unavailable"

    second = await service.calculate_for_recipe(recipe)
    assert second.reliability == "high"
    assert second.per_serving is not None
    assert second.per_serving.calories_kcal == 18.0
    await service.aclose()


@pytest.mark.anyio
async def test_backfill_missing_images_bounds_slow_lookups_and_caps_count() -> None:
    from uuid import UUID

    store = InMemoryRecipeRlsStore()
    uid = str(uuid4())
    token = make_hs256_token(uid)
    user = SimpleNamespace(
        id=UUID(uid),
        email="u@example.com",
        role="authenticated",
        access_token=token,
    )

    rows = []
    for idx in range(5):
        rid = str(uuid4())
        row = {
            "id": rid,
            "user_id": uid,
            "scan_id": None,
            "title": f"Recipe {idx}",
            "description": "Test recipe description.",
            "servings": 2,
            "prep_time_minutes": 5,
            "cook_time_minutes": 10,
            "difficulty": "easy",
            "ingredients": [{"name": "Tomato"}],
            "instructions": ["Cook tomatoes gently."],
            "missing_ingredients": [],
            "substitutions": [],
            "nutrition_per_serving": None,
            "nutrition_reliability": "unavailable",
            "nutrition_coverage_ratio": 0.0,
            "rag_source_ids": [],
            "image_url": None,
            "is_favorite": False,
            "favorited_at": None,
            "created_at": f"2026-12-30T10:0{idx}:00Z",
            "updated_at": f"2026-12-30T10:0{idx}:00Z",
        }
        rows.append(row)

    lookup_calls = 0

    class SlowAndFastImageService:
        async def find_recipe_image(
            self, recipe: GeneratedRecipeOutput, excluded_urls: set[str] | None = None
        ) -> str | None:
            nonlocal lookup_calls
            lookup_calls += 1
            if recipe.title == "Recipe 0":
                return "https://www.themealdb.com/images/media/meals/fast.jpg"
            await asyncio.sleep(2.0)
            return "https://www.themealdb.com/images/media/meals/slow.jpg"

    service = RecipeService(
        store=store,
        generator=FakeGroqRecipeCompletions(),  # type: ignore[arg-type]
        image_service=SlowAndFastImageService(),  # type: ignore[arg-type]
    )

    t0 = time.monotonic()
    updated = await service._backfill_missing_images(
        rows,
        user,  # type: ignore[arg-type]
        max_lookups=3,
        timeout_seconds=0.15,
    )
    elapsed = time.monotonic() - t0

    assert elapsed < 0.8
    assert lookup_calls == 3
    assert updated[0]["image_url"] == "https://www.themealdb.com/images/media/meals/fast.jpg"
    assert updated[1]["image_url"] is None


def test_shared_app_resources_reused_and_closed_on_lifespan_shutdown() -> None:
    settings = Settings(
        _env_file=None,
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
        groq_api_key="groq-key",
    )
    app = create_app(settings)

    with TestClient(app) as client:
        assert client.get("/api/v1/health").status_code == 200

        req = SimpleNamespace(app=app)
        store_1 = get_shared_supabase_store(req)  # type: ignore[arg-type]
        store_2 = get_shared_supabase_store(req)  # type: ignore[arg-type]
        assert isinstance(store_1, SupabaseRestClient)
        assert store_1 is store_2

        gen_1 = get_shared_recipe_generator(req)  # type: ignore[arg-type]
        gen_2 = get_shared_recipe_generator(req)  # type: ignore[arg-type]
        assert gen_1 is gen_2

        vis_1 = get_shared_vision_service(req)  # type: ignore[arg-type]
        vis_2 = get_shared_vision_service(req)  # type: ignore[arg-type]
        assert vis_1 is vis_2

        img_1 = get_shared_recipe_image_service(req)  # type: ignore[arg-type]
        img_2 = get_shared_recipe_image_service(req)  # type: ignore[arg-type]
        assert img_1 is img_2

        nut_1 = get_shared_nutrition_service(req, store_1)  # type: ignore[arg-type]
        nut_2 = get_shared_nutrition_service(req, store_1)  # type: ignore[arg-type]
        assert nut_1 is nut_2

        ret_1 = get_shared_culinary_retriever(req, store_1)  # type: ignore[arg-type]
        ret_2 = get_shared_culinary_retriever(req, store_1)  # type: ignore[arg-type]
        assert ret_1 is ret_2

        # Force internal client creation on TestClient's lifespan loop so cleanup is verified
        async def warm_clients() -> None:
            store_1._get_client()
            nut_1._get_client()
            img_1._get_client()
            gen_1._get_completions_client()
            vis_1._get_completions_client()

        assert client.portal is not None
        client.portal.call(warm_clients)
        assert store_1._client is not None
        assert nut_1._client is not None
        assert img_1._http_client is not None
        assert gen_1._groq_client is not None
        assert vis_1._groq_client is not None

    # Lifespan exit must close all shared HTTP and Groq clients cleanly
    assert store_1._client is None
    assert nut_1._client is None
    assert img_1._http_client is None
    assert gen_1._groq_client is None
    assert vis_1._groq_client is None


@pytest.mark.anyio
async def test_close_shared_resources_continues_when_one_aclose_fails(
    caplog: pytest.LogCaptureFixture,
) -> None:
    closed: list[str] = []

    class FailingResource:
        async def aclose(self) -> None:
            raise RuntimeError("socket close error")

    class HealthyResource:
        def __init__(self, name: str) -> None:
            self.name = name

        async def aclose(self) -> None:
            closed.append(self.name)

    fake_app = SimpleNamespace(
        state=SimpleNamespace(
            _shared_supabase_store=FailingResource(),
            _shared_vision_service=HealthyResource("vision"),
            _shared_recipe_generator=HealthyResource("generator"),
            _shared_recipe_image_service=HealthyResource("image"),
            _shared_nutrition_entry=(1, HealthyResource("nutrition")),
        )
    )

    with caplog.at_level("WARNING"):
        await close_shared_resources(fake_app)

    assert closed == ["vision", "generator", "image", "nutrition"]
    assert "_shared_supabase_store" in caplog.text
    assert "socket close error" in caplog.text


@pytest.mark.anyio
async def test_ingredient_normalizer_retries_after_transient_load_failure() -> None:
    class FlakyReferenceStore:
        def __init__(self) -> None:
            self.calls = 0

        async def select_many_admin(self, table: str, **kwargs):  # type: ignore[no-untyped-def]
            self.calls += 1
            if self.calls == 1:
                raise RuntimeError("transient supabase timeout")
            return [
                {
                    "entity_id": 101,
                    "canonical_name": "Tomato",
                    "normalized_name": "tomato",
                    "category": "Vegetable",
                    "is_compound": False,
                    "synonyms": ["roma tomato"],
                    "constituent_ingredients": [],
                }
            ]

        async def select_in_admin(self, table: str, column: str, values: list, select=None):  # type: ignore[no-untyped-def]
            return []

    store = FlakyReferenceStore()
    normalizer = IngredientNormalizer(store=store)

    # First attempt fails transiently -> fail open without poisoning _loaded
    assert await normalizer.ensure_loaded() is False
    assert normalizer._loaded is False
    assert store.calls == 1

    # Subsequent request retries and succeeds
    assert await normalizer.ensure_loaded() is True
    assert normalizer._loaded is True
    assert store.calls == 2
    match = normalizer.resolve_name("Roma Tomato")
    assert match is not None
    assert match.entity_id == 101


@pytest.mark.anyio
async def test_ingredient_normalizer_deduplicates_concurrent_loads() -> None:
    class SlowReferenceStore:
        def __init__(self) -> None:
            self.calls = 0

        async def select_many_admin(self, table: str, **kwargs):  # type: ignore[no-untyped-def]
            self.calls += 1
            await asyncio.sleep(0.05)
            return [
                {
                    "entity_id": 202,
                    "canonical_name": "Garlic",
                    "normalized_name": "garlic",
                    "category": "Herb",
                    "is_compound": False,
                    "synonyms": [],
                    "constituent_ingredients": [],
                }
            ]

        async def select_in_admin(self, table: str, column: str, values: list, select=None):  # type: ignore[no-untyped-def]
            return []

    store = SlowReferenceStore()
    normalizer = IngredientNormalizer(store=store)

    results = await asyncio.gather(*(normalizer.ensure_loaded() for _ in range(5)))
    assert results == [True, True, True, True, True]
    assert store.calls == 1

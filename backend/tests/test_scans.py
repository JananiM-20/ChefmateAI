from datetime import UTC, datetime, timedelta
from io import BytesIO
from types import SimpleNamespace
from uuid import uuid4

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient
from groq import APITimeoutError, RateLimitError
from PIL import Image

from app.core.config import Settings
from app.db.supabase_rest import SupabaseRestClient
from app.main import create_app
from app.services.image_utils import MAX_IMAGE_BYTES, validate_and_preprocess_image
from app.services.vision import GroqVisionService

TEST_JWT_SECRET = "test-supabase-jwt-secret-at-least-32-bytes"


def make_hs256_token(sub: str) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": sub,
            "email": f"{sub[:8]}@example.com",
            "role": "authenticated",
            "aud": "authenticated",
            "iss": "https://example.supabase.co/auth/v1",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )


def make_test_image(fmt: str = "JPEG", size: tuple[int, int] = (200, 150)) -> bytes:
    buf = BytesIO()
    mode = "RGBA" if fmt in ("PNG", "WEBP") else "RGB"
    img = Image.new(mode, size, color=(120, 180, 90))
    img.save(buf, format=fmt)
    return buf.getvalue()


class InMemoryScanRlsStore:
    """In-memory test store simulating Supabase RLS + private Storage ownership."""

    def __init__(self) -> None:
        self.rows: dict[str, dict] = {}
        self.storage: dict[str, bytes] = {}

    @staticmethod
    def _uid(user_token: str) -> str:
        claims = jwt.decode(
            user_token, TEST_JWT_SECRET, algorithms=["HS256"], audience="authenticated"
        )
        return str(claims["sub"])

    async def select_one(
        self, table: str, filters: dict[str, str], user_token: str
    ) -> dict | None:
        uid = self._uid(user_token)
        row = self.rows.get(filters.get("id", ""))
        if row is None or row["user_id"] != uid:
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
        owned = [r for r in self.rows.values() if r["user_id"] == uid]
        owned.sort(key=lambda r: r["created_at"], reverse=True)
        return owned[:limit]

    async def insert_one(self, table: str, payload: dict, user_token: str) -> dict:
        uid = self._uid(user_token)
        assert payload["user_id"] == uid
        now = datetime.now(UTC).isoformat()
        record = {
            "confirmed_ingredients": None,
            "error_message": None,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.rows[record["id"]] = record
        return record

    async def update_one(
        self, table: str, filters: dict[str, str], payload: dict, user_token: str
    ) -> dict | None:
        uid = self._uid(user_token)
        scan_id = filters.get("id", "")
        existing = self.rows.get(scan_id)
        if existing is None or existing["user_id"] != uid:
            return None
        updated = {**existing, **payload, "updated_at": datetime.now(UTC).isoformat()}
        self.rows[scan_id] = updated
        return updated

    async def upload_storage_object(
        self,
        bucket: str,
        object_path: str,
        data: bytes,
        content_type: str,
        user_token: str,
    ) -> str:
        uid = self._uid(user_token)
        assert object_path.startswith(f"{uid}/")
        self.storage[f"{bucket}/{object_path}"] = data
        return object_path

    async def create_signed_url(
        self,
        bucket: str,
        object_path: str,
        expires_in: int,
        user_token: str,
    ) -> str:
        uid = self._uid(user_token)
        assert object_path.startswith(f"{uid}/")
        return f"https://example.supabase.co/storage/v1/object/sign/{bucket}/{object_path}?token=test"


class FakeGroqCompletions:
    """Fake AsyncGroq().chat.completions client recording calls."""

    def __init__(self, response_text: str | None = None, error: Exception | None = None) -> None:
        self.response_text = response_text
        self.error = error
        self.last_kwargs: dict | None = None

    async def create(self, **kwargs):  # type: ignore[no-untyped-def]
        self.last_kwargs = kwargs
        if self.error is not None:
            raise self.error
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=self.response_text))]
        )


def build_scan_test_app(
    fake_completions: FakeGroqCompletions | None = None,
    groq_api_key: str = "gsk_test_key",
) -> tuple[TestClient, InMemoryScanRlsStore, Settings]:
    settings = Settings(
        _env_file=None,
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_anon_key="test-anon-key",
        supabase_jwt_secret=TEST_JWT_SECRET,
        groq_api_key=groq_api_key,
        groq_vision_model="qwen/qwen3.8-27b",
    )
    app = create_app(settings)
    store = InMemoryScanRlsStore()
    app.state.supabase_store = store
    if fake_completions is not None:
        app.state.vision_service = GroqVisionService(
            settings=settings, completions_client=fake_completions
        )
    return TestClient(app), store, settings


def test_image_utils_validates_formats_resizes_and_rejects_bad_inputs() -> None:
    # Resizes oversized image down to <= 1280px while preserving aspect ratio
    large_png = make_test_image("PNG", (2560, 1280))
    processed = validate_and_preprocess_image(large_png)
    assert processed.content_type == "image/png"
    assert processed.extension == "png"
    assert processed.width == 1280
    assert processed.height == 640

    # Accepts WebP
    webp = make_test_image("WEBP", (300, 300))
    assert validate_and_preprocess_image(webp).content_type == "image/webp"

    # Rejects GIF
    gif = make_test_image("GIF", (100, 100))
    with pytest.raises(Exception) as exc_gif:
        validate_and_preprocess_image(gif)
    assert getattr(exc_gif.value, "status_code", None) == 400


def test_upload_requires_auth_and_rejects_invalid_or_oversized_files() -> None:
    client, _, _ = build_scan_test_app(FakeGroqCompletions("{}"))
    token = make_hs256_token(str(uuid4()))

    # Missing auth
    unauth = client.post(
        "/api/v1/scans",
        files={"file": ("a.jpg", make_test_image(), "image/jpeg")},
    )
    assert unauth.status_code == 401

    # Corrupt bytes disguised as JPEG
    corrupt = client.post(
        "/api/v1/scans",
        files={"file": ("bad.jpg", b"not-a-real-image", "image/jpeg")},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert corrupt.status_code == 400

    # Oversized (> 10 MB)
    too_big = client.post(
        "/api/v1/scans",
        files={"file": ("huge.jpg", b"x" * (MAX_IMAGE_BYTES + 1), "image/jpeg")},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert too_big.status_code == 413


def test_scan_detect_confirm_and_user_isolation_flow() -> None:
    fake_ai = FakeGroqCompletions(
        response_text=(
            '{"ingredients": ['
            '{"name": "Tomato", "quantity": 3, "unit": "pieces", "confidence": 0.95},'
            '{"name": "Garlic", "quantity": 4, "unit": "cloves", "confidence": 0.88}'
            '], "notes": null}'
        )
    )
    client, store, _ = build_scan_test_app(fake_ai)
    user_a = str(uuid4())
    user_b = str(uuid4())
    token_a = make_hs256_token(user_a)
    token_b = make_hs256_token(user_b)

    # 1. Upload & detect
    res_upload = client.post(
        "/api/v1/scans",
        files={"file": ("kitchen.jpg", make_test_image("JPEG", (640, 480)), "image/jpeg")},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_upload.status_code == 201
    scan = res_upload.json()
    scan_id = scan["id"]
    assert scan["user_id"] == user_a
    assert scan["status"] == "detected"
    assert scan["image_storage_path"].startswith(f"{user_a}/")
    assert scan["image_preview_url"] is not None
    assert len(scan["detected_ingredients"]) == 2
    assert scan["detected_ingredients"][0]["name"] == "Tomato"

    # Verify Groq call used configured model & json_object response format
    assert fake_ai.last_kwargs is not None
    assert fake_ai.last_kwargs["model"] == "qwen/qwen3.8-27b"
    assert fake_ai.last_kwargs["response_format"] == {"type": "json_object"}
    assert f"ingredient-photos/{scan['image_storage_path']}" in store.storage

    # 2. User edits, removes, adds, and confirms ingredients
    res_confirm = client.patch(
        f"/api/v1/scans/{scan_id}/ingredients",
        json={
            "ingredients": [
                {"name": "Roma Tomato", "quantity": 4, "unit": "pieces", "confidence": 0.95},
                {"name": "Olive Oil", "quantity": 2, "unit": "tbsp"},
            ]
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_confirm.status_code == 200
    confirmed = res_confirm.json()
    assert confirmed["status"] == "confirmed"
    assert [i["name"] for i in confirmed["confirmed_ingredients"]] == [
        "Roma Tomato",
        "Olive Oil",
    ]

    # 3. Rejects empty ingredient confirmation or extra injected fields
    assert (
        client.patch(
            f"/api/v1/scans/{scan_id}/ingredients",
            json={"ingredients": []},
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/scans/{scan_id}/ingredients",
            json={"user_id": user_b, "ingredients": [{"name": "Salt"}]},
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 422
    )

    # 4. User B cannot read or modify User A's scan
    assert (
        client.get(
            f"/api/v1/scans/{scan_id}",
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/scans/{scan_id}/ingredients",
            json={"ingredients": [{"name": "Onion"}]},
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 404
    )


def test_ai_failures_mark_scan_failed_and_return_clean_errors() -> None:
    user_id = str(uuid4())
    token = make_hs256_token(user_id)

    # Malformed JSON from Groq Vision
    client_bad_json, store_bad_json, _ = build_scan_test_app(
        FakeGroqCompletions(response_text="not valid json")
    )
    res_bad = client_bad_json.post(
        "/api/v1/scans",
        files={"file": ("photo.png", make_test_image("PNG"), "image/png")},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_bad.status_code == 502
    saved_bad = next(iter(store_bad_json.rows.values()))
    assert saved_bad["status"] == "failed"
    assert saved_bad["error_message"] is not None

    # Timeout from Groq Vision
    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    client_timeout, store_timeout, _ = build_scan_test_app(
        FakeGroqCompletions(error=APITimeoutError(request=req))
    )
    res_timeout = client_timeout.post(
        "/api/v1/scans",
        files={"file": ("photo.webp", make_test_image("WEBP"), "image/webp")},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_timeout.status_code == 504
    assert next(iter(store_timeout.rows.values()))["status"] == "failed"

    # Missing GROQ_API_KEY
    client_nokey, store_nokey, _ = build_scan_test_app(
        fake_completions=None, groq_api_key=""
    )
    res_nokey = client_nokey.post(
        "/api/v1/scans",
        files={"file": ("photo.jpg", make_test_image("JPEG"), "image/jpeg")},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_nokey.status_code == 503
    assert next(iter(store_nokey.rows.values()))["status"] == "failed"


@pytest.mark.anyio
async def test_supabase_rest_storage_upload_and_signed_url() -> None:
    calls: list[tuple[str, str, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, str(request.url), request.headers.get("authorization")))
        if "/object/sign/" in str(request.url):
            return httpx.Response(
                200,
                json={"signedURL": "/object/sign/ingredient-photos/u/s.jpg?token=abc"},
            )
        return httpx.Response(200, json={"Key": "ingredient-photos/u/s.jpg"})

    settings = Settings(
        supabase_url="https://demo.supabase.co",
        supabase_anon_key="anon-key",
    )
    rest = SupabaseRestClient(settings, transport=httpx.MockTransport(handler))

    path = await rest.upload_storage_object(
        "ingredient-photos", "u/s.jpg", b"bytes", "image/jpeg", "user.jwt"
    )
    signed = await rest.create_signed_url("ingredient-photos", "u/s.jpg", 3600, "user.jwt")

    assert path == "u/s.jpg"
    assert signed == "https://demo.supabase.co/storage/v1/object/sign/ingredient-photos/u/s.jpg?token=abc"
    assert calls[0][2] == "Bearer user.jwt"
    assert calls[1][2] == "Bearer user.jwt"


def test_manual_only_scan_create_edit_validation_and_isolation() -> None:
    client, _, _ = build_scan_test_app(FakeGroqCompletions("{}"))
    user_a = str(uuid4())
    user_b = str(uuid4())
    token_a = make_hs256_token(user_a)
    token_b = make_hs256_token(user_b)

    # Requires auth
    unauth = client.post("/api/v1/scans/manual", json={"ingredients": [{"name": "Rice"}]})
    assert unauth.status_code == 401

    # Validation: rejects empty list, blank name, non-positive qty, and client user_id
    assert (
        client.post(
            "/api/v1/scans/manual",
            json={"ingredients": []},
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/scans/manual",
            json={"ingredients": [{"name": "   "}]},
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/scans/manual",
            json={"ingredients": [{"name": "Flour", "quantity": 0}]},
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/scans/manual",
            json={"user_id": user_b, "ingredients": [{"name": "Flour"}]},
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 422
    )

    # Create manual-only scan without uploading a photo
    res_create = client.post(
        "/api/v1/scans/manual",
        json={
            "ingredients": [
                {"name": "  Basmati   Rice ", "quantity": 2, "unit": "cups"},
                {"name": "Chickpeas", "quantity": 400, "unit": "g"},
            ]
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_create.status_code == 201
    manual_scan = res_create.json()
    scan_id = manual_scan["id"]
    assert manual_scan["user_id"] == user_a
    assert manual_scan["image_storage_path"] is None
    assert manual_scan["image_preview_url"] is None
    assert manual_scan["detected_ingredients"] == []
    assert manual_scan["status"] == "confirmed"
    assert manual_scan["confirmed_ingredients"] == [
        {"name": "Basmati Rice", "quantity": 2.0, "unit": "cups", "confidence": None},
        {"name": "Chickpeas", "quantity": 400.0, "unit": "g", "confidence": None},
    ]

    # Edit and re-save manual scan
    res_edit = client.patch(
        f"/api/v1/scans/{scan_id}/ingredients",
        json={
            "ingredients": [
                {"name": "Basmati Rice", "quantity": 3, "unit": "cups"},
                {"name": "Cumin", "quantity": 1, "unit": "tsp"},
            ]
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_edit.status_code == 200
    assert [i["name"] for i in res_edit.json()["confirmed_ingredients"]] == [
        "Basmati Rice",
        "Cumin",
    ]

    # Listed in recent scans
    res_list = client.get("/api/v1/scans", headers={"Authorization": f"Bearer {token_a}"})
    assert res_list.status_code == 200
    assert len(res_list.json()["scans"]) == 1

    # User B cannot read or modify User A's manual scan
    assert (
        client.get(
            f"/api/v1/scans/{scan_id}",
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/scans/{scan_id}/ingredients",
            json={"ingredients": [{"name": "Salt"}]},
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 404
    )


def test_mixed_photo_detection_and_manual_ingredients_confirm() -> None:
    fake_ai = FakeGroqCompletions(
        response_text=(
            '{"ingredients": ['
            '{"name": "Tomato", "quantity": 2, "unit": "pieces", "confidence": 0.92}'
            '], "notes": null}'
        )
    )
    client, _, _ = build_scan_test_app(fake_ai)
    user_id = str(uuid4())
    token = make_hs256_token(user_id)

    res_photo = client.post(
        "/api/v1/scans",
        files={"file": ("veg.jpg", make_test_image("JPEG"), "image/jpeg")},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_photo.status_code == 201
    scan = res_photo.json()
    assert scan["image_storage_path"] is not None

    # Combine AI-detected item (edited quantity) + manually added items
    res_mixed = client.patch(
        f"/api/v1/scans/{scan['id']}/ingredients",
        json={
            "ingredients": [
                {"name": "Tomato", "quantity": 3, "unit": "pieces", "confidence": 0.92},
                {"name": "Paneer", "quantity": 200, "unit": "g", "confidence": None},
                {"name": "Turmeric", "quantity": None, "unit": None, "confidence": None},
            ]
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_mixed.status_code == 200
    body = res_mixed.json()
    assert body["status"] == "confirmed"
    assert body["image_storage_path"] == scan["image_storage_path"]
    assert [i["name"] for i in body["confirmed_ingredients"]] == [
        "Tomato",
        "Paneer",
        "Turmeric",
    ]


def test_vision_handles_fenced_qwen_output_and_rate_limit() -> None:
    fenced_response = (
        "<think>Let me identify the tomatoes.</think>\n"
        "```json\n"
        '{"ingredients": [{"name": "Tomato", "quantity": 2, '
        '"unit": "pieces", "confidence": 0.9}]}\n'
        "```"
    )
    client_ok, _, _ = build_scan_test_app(FakeGroqCompletions(response_text=fenced_response))
    token = make_hs256_token(str(uuid4()))

    res_ok = client_ok.post(
        "/api/v1/scans",
        files={"file": ("veg.jpg", make_test_image("JPEG"), "image/jpeg")},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_ok.status_code == 201
    assert res_ok.json()["detected_ingredients"][0]["name"] == "Tomato"

    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    resp = httpx.Response(429, request=req)
    client_429, _, _ = build_scan_test_app(
        FakeGroqCompletions(error=RateLimitError("Rate limit", response=resp, body=None))
    )
    res_429 = client_429.post(
        "/api/v1/scans",
        files={"file": ("veg.jpg", make_test_image("JPEG"), "image/jpeg")},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res_429.status_code == 429

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.db.supabase_rest import SupabaseRestClient
from app.main import create_app

TEST_JWT_SECRET = "test-supabase-jwt-secret-at-least-32-bytes"
TEST_ISSUER = "https://example.supabase.co/auth/v1"


def make_hs256_token(
    sub: str,
    email: str = "user@example.com",
    secret: str = TEST_JWT_SECRET,
    exp_delta: timedelta = timedelta(minutes=15),
    iat_delta: timedelta = timedelta(seconds=0),
    aud: str = "authenticated",
    iss: str = TEST_ISSUER,
) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": sub,
        "email": email,
        "role": "authenticated",
        "aud": aud,
        "iss": iss,
        "iat": int((now + iat_delta).timestamp()),
        "exp": int((now + exp_delta).timestamp()),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


class InMemoryRlsStore:
    """In-memory test store enforcing per-user row ownership like Supabase RLS."""

    def __init__(self, jwt_secret: str = TEST_JWT_SECRET) -> None:
        self.jwt_secret = jwt_secret
        self.tables: dict[str, dict[str, dict]] = {
            "profiles": {},
            "user_preferences": {},
        }

    def _uid_from_token(self, user_token: str) -> str:
        claims = jwt.decode(
            user_token,
            self.jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
        return str(claims["sub"])

    async def select_one(
        self, table: str, filters: dict[str, str], user_token: str
    ) -> dict | None:
        uid = self._uid_from_token(user_token)
        key_col = "id" if table == "profiles" else "user_id"
        target_id = filters.get(key_col)
        if target_id != uid:
            return None
        return self.tables[table].get(uid)

    async def upsert_one(
        self, table: str, payload: dict, on_conflict: str, user_token: str
    ) -> dict:
        uid = self._uid_from_token(user_token)
        key_col = "id" if table == "profiles" else "user_id"
        assert payload[key_col] == uid
        now = datetime.now(UTC).isoformat()
        existing = self.tables[table].get(uid, {})
        record = {
            "created_at": existing.get("created_at", now),
            "onboarding_completed": existing.get("onboarding_completed", False),
            "dietary_preferences": existing.get("dietary_preferences", []),
            "allergies": existing.get("allergies", []),
            "cooking_preferences": existing.get("cooking_preferences", {}),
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
        uid = self._uid_from_token(user_token)
        key_col = "id" if table == "profiles" else "user_id"
        if filters.get(key_col) != uid or uid not in self.tables[table]:
            return None
        record = {**self.tables[table][uid], **payload, "updated_at": datetime.now(UTC).isoformat()}
        self.tables[table][uid] = record
        return record


def build_test_app() -> tuple[TestClient, InMemoryRlsStore]:
    settings = Settings(
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_anon_key="test-anon-key",
        supabase_jwt_secret=TEST_JWT_SECRET,
    )
    app = create_app(settings)
    store = InMemoryRlsStore()
    app.state.supabase_store = store
    return TestClient(app), store


def test_me_requires_bearer_token() -> None:
    client, _ = build_test_app()
    response = client.get("/api/v1/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "http_401"


def test_me_rejects_expired_and_tampered_tokens() -> None:
    client, _ = build_test_app()
    user_id = str(uuid4())

    expired = make_hs256_token(user_id, exp_delta=timedelta(minutes=-5))
    res_exp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {expired}"})
    assert res_exp.status_code == 401

    wrong_secret = make_hs256_token(user_id, secret="wrong-secret-01234567890123456789")
    res_wrong = client.get("/api/v1/me", headers={"Authorization": f"Bearer {wrong_secret}"})
    assert res_wrong.status_code == 401

    unsigned = jwt.encode({"sub": user_id, "aud": "authenticated"}, "", algorithm="none")
    res_none = client.get("/api/v1/me", headers={"Authorization": f"Bearer {unsigned}"})
    assert res_none.status_code == 401


def test_jwks_rs256_verification_succeeds() -> None:
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    user_id = str(uuid4())
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": user_id,
            "email": "jwks@example.com",
            "role": "authenticated",
            "aud": "authenticated",
            "iss": TEST_ISSUER,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        },
        private_key,
        algorithm="RS256",
        headers={"kid": "test-kid"},
    )

    settings = Settings(_env_file=None, app_env="test", supabase_url="https://example.supabase.co")
    app = create_app(settings)
    app.state.jwks_client = SimpleNamespace(
        get_signing_key_from_jwt=lambda _tok: SimpleNamespace(key=public_key)
    )

    class TokenEchoStore(InMemoryRlsStore):
        def _uid_from_token(self, user_token: str) -> str:
            claims = jwt.decode(
                user_token, public_key, algorithms=["RS256"], audience="authenticated"
            )
            return str(claims["sub"])

    app.state.supabase_store = TokenEchoStore()
    client = TestClient(app)

    response = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json()["profile"]["id"] == user_id


def test_jwks_es256_with_moderate_clock_skew_succeeds() -> None:
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    user_id = str(uuid4())
    now = datetime.now(UTC)
    # Simulate server clock 90s ahead of local machine clock
    token = jwt.encode(
        {
            "sub": user_id,
            "email": "es256@example.com",
            "role": "authenticated",
            "aud": "authenticated",
            "iss": TEST_ISSUER,
            "iat": int((now + timedelta(seconds=90)).timestamp()),
            "exp": int((now + timedelta(minutes=60)).timestamp()),
        },
        private_key,
        algorithm="ES256",
        headers={"kid": "ec-kid"},
    )

    settings = Settings(_env_file=None, app_env="test", supabase_url="https://example.supabase.co")
    app = create_app(settings)
    app.state.jwks_client = SimpleNamespace(
        get_signing_key_from_jwt=lambda _tok: SimpleNamespace(key=public_key)
    )

    class EsTokenStore(InMemoryRlsStore):
        def _uid_from_token(self, user_token: str) -> str:
            claims = jwt.decode(
                user_token,
                public_key,
                algorithms=["ES256"],
                audience="authenticated",
                leeway=180,
            )
            return str(claims["sub"])

    app.state.supabase_store = EsTokenStore()
    client = TestClient(app)

    response = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json()["profile"]["id"] == user_id


def test_rejects_excessive_future_iat_wrong_issuer_and_jwks_connection_error() -> None:
    client, _ = build_test_app()
    user_id = str(uuid4())

    # Future iat beyond 180s leeway must still be rejected
    too_future = make_hs256_token(user_id, iat_delta=timedelta(minutes=10))
    assert (
        client.get("/api/v1/me", headers={"Authorization": f"Bearer {too_future}"}).status_code
        == 401
    )

    # Wrong issuer must be rejected
    wrong_iss = make_hs256_token(user_id, iss="https://other-project.supabase.co/auth/v1")
    assert (
        client.get("/api/v1/me", headers={"Authorization": f"Bearer {wrong_iss}"}).status_code
        == 401
    )

    # JWKS connection failure maps cleanly to 503 instead of 500
    private_key = ec.generate_private_key(ec.SECP256R1())
    es_token = jwt.encode(
        {
            "sub": user_id,
            "aud": "authenticated",
            "iss": TEST_ISSUER,
            "iat": int(datetime.now(UTC).timestamp()),
            "exp": int((datetime.now(UTC) + timedelta(minutes=10)).timestamp()),
        },
        private_key,
        algorithm="ES256",
        headers={"kid": "ec-kid"},
    )
    settings = Settings(_env_file=None, app_env="test", supabase_url="https://example.supabase.co")
    app = create_app(settings)

    def raise_conn_err(_tok: str) -> None:
        raise jwt.PyJWKClientConnectionError("network error")

    app.state.jwks_client = SimpleNamespace(get_signing_key_from_jwt=raise_conn_err)
    jwks_client = TestClient(app)
    assert (
        jwks_client.get("/api/v1/me", headers={"Authorization": f"Bearer {es_token}"}).status_code
        == 503
    )


def test_onboarding_and_preferences_persistence_and_isolation() -> None:
    client, _ = build_test_app()
    user_a = str(uuid4())
    user_b = str(uuid4())
    token_a = make_hs256_token(user_a, email="alice@example.com")
    token_b = make_hs256_token(user_b, email="bob@example.com")

    # Initial GET /me auto-provisions and shows onboarding incomplete
    res_a1 = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_a}"})
    assert res_a1.status_code == 200
    assert res_a1.json()["profile"]["onboarding_completed"] is False

    # Complete onboarding for User A
    onboarding_payload = {
        "display_name": "  Alice  ",
        "dietary_preferences": ["Vegetarian", "vegetarian", " High-Protein "],
        "allergies": ["Peanuts", "peanuts"],
        "cooking_preferences": {
            "skill_level": "intermediate",
            "max_cook_time_minutes": 30,
            "preferred_cuisines": ["Indian", "Italian"],
        },
        "default_servings": 4,
    }
    res_onboard = client.put(
        "/api/v1/me/onboarding",
        json=onboarding_payload,
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_onboard.status_code == 200
    body_a = res_onboard.json()
    assert body_a["profile"]["id"] == user_a
    assert body_a["profile"]["display_name"] == "Alice"
    assert body_a["profile"]["onboarding_completed"] is True
    assert body_a["preferences"]["dietary_preferences"] == ["Vegetarian", "High-Protein"]
    assert body_a["preferences"]["allergies"] == ["Peanuts"]
    assert body_a["preferences"]["default_servings"] == 4

    # Update preferences for User A
    res_prefs = client.put(
        "/api/v1/me/preferences",
        json={
            "dietary_preferences": ["Vegan"],
            "allergies": ["Peanuts", "Soy"],
            "cooking_preferences": {
                "skill_level": "advanced",
                "max_cook_time_minutes": 45,
                "preferred_cuisines": ["Thai"],
            },
            "default_servings": 2,
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res_prefs.status_code == 200
    assert res_prefs.json()["preferences"]["dietary_preferences"] == ["Vegan"]
    assert res_prefs.json()["profile"]["onboarding_completed"] is True

    # User B must see only User B's isolated data, never User A's
    res_b = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_b}"})
    assert res_b.status_code == 200
    body_b = res_b.json()
    assert body_b["profile"]["id"] == user_b
    assert body_b["profile"]["onboarding_completed"] is False
    assert body_b["preferences"]["allergies"] == []
    assert body_b["preferences"]["dietary_preferences"] == []


def test_rejects_client_supplied_user_id_injection() -> None:
    client, _ = build_test_app()
    token = make_hs256_token(str(uuid4()))

    response = client.put(
        "/api/v1/me/preferences",
        json={
            "user_id": str(uuid4()),
            "dietary_preferences": ["Vegan"],
            "allergies": [],
            "cooking_preferences": {
                "skill_level": "beginner",
                "max_cook_time_minutes": 30,
                "preferred_cuisines": [],
            },
            "default_servings": 2,
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


@pytest.mark.anyio
async def test_supabase_rest_client_forwards_user_jwt_and_apikey() -> None:
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("authorization")
        captured["apikey"] = request.headers.get("apikey")
        return httpx.Response(200, json=[{"id": "123", "onboarding_completed": False}])

    settings = Settings(
        supabase_url="https://demo.supabase.co",
        supabase_anon_key="anon-public-key",
    )
    rest = SupabaseRestClient(settings, transport=httpx.MockTransport(handler))
    row = await rest.select_one("profiles", {"id": "123"}, user_token="user.jwt.token")

    assert row == {"id": "123", "onboarding_completed": False}
    assert captured["auth"] == "Bearer user.jwt.token"
    assert captured["apikey"] == "anon-public-key"
    assert "id=eq.123" in str(captured["url"])

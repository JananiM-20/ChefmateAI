from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_health_endpoint_returns_ok() -> None:
    app = create_app(
        Settings(_env_file=None, app_env="test", cors_origins="http://localhost:3000")
    )
    client = TestClient(app)

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "Chefora API"
    assert data["environment"] == "test"
    assert data["integrations_configured"] == {
        "supabase": False,
        "groq": False,
        "gemini": False,
        "qdrant": False,
        "usda_fdc": False,
    }


def test_root_endpoint_returns_service_metadata() -> None:
    app = create_app(Settings(app_env="test"))
    client = TestClient(app)

    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["health"] == "/api/v1/health"


def test_not_found_uses_standard_error_envelope() -> None:
    app = create_app(Settings(app_env="test"))
    client = TestClient(app)

    response = client.get("/api/v1/nonexistent")

    assert response.status_code == 404
    body = response.json()
    assert "error" in body
    assert body["error"]["code"] == "http_404"


def test_cors_origins_parses_comma_separated_values() -> None:
    settings = Settings(
        _env_file=None,
        cors_origins=' http://localhost:3000/ , "https://chefmate-ai-tawny.vercel.app/" ',
    )
    assert settings.cors_origins == [
        "http://localhost:3000",
        "https://chefmate-ai-tawny.vercel.app",
    ]

    json_settings = Settings(
        _env_file=None,
        cors_origins='["http://localhost:3000", "https://chefmate-ai-tawny.vercel.app/"]',
    )
    assert json_settings.cors_origins == [
        "http://localhost:3000",
        "https://chefmate-ai-tawny.vercel.app",
    ]


def test_default_production_settings_allow_vercel_and_localhost_without_wildcard() -> None:
    settings = Settings(_env_file=None, app_env="production")
    assert "https://chefmate-ai-tawny.vercel.app" in settings.cors_origins
    assert "http://localhost:3000" in settings.cors_origins
    assert "*" not in settings.cors_origins


def test_cors_preflight_health_and_auth_endpoints_accept_vercel_and_localhost() -> None:
    vercel_origin = "https://chefmate-ai-tawny.vercel.app"
    local_origin = "http://localhost:3000"
    app = create_app(Settings(_env_file=None, app_env="production"))
    client = TestClient(app)

    for origin in (vercel_origin, local_origin):
        preflight = client.options(
            "/api/v1/health",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers.get("access-control-allow-origin") == origin
        assert preflight.headers.get("access-control-allow-credentials") == "true"

        health = client.get("/api/v1/health", headers={"Origin": origin})
        assert health.status_code == 200
        assert health.headers.get("access-control-allow-origin") == origin
        assert health.headers.get("access-control-allow-credentials") == "true"

        api_preflight = client.options(
            "/api/v1/me",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        assert api_preflight.status_code == 200
        assert api_preflight.headers.get("access-control-allow-origin") == origin
        assert "authorization" in (
            api_preflight.headers.get("access-control-allow-headers") or ""
        ).lower()


def test_cors_blocks_unauthorized_origin_and_wildcard_never_sets_credentials() -> None:
    evil_origin = "https://unauthorized.example.com"
    app = create_app(Settings(_env_file=None, app_env="production"))
    client = TestClient(app)

    preflight = client.options(
        "/api/v1/health",
        headers={
            "Origin": evil_origin,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert preflight.status_code == 400
    assert preflight.headers.get("access-control-allow-origin") is None

    health = client.get("/api/v1/health", headers={"Origin": evil_origin})
    assert health.status_code == 200
    assert health.headers.get("access-control-allow-origin") is None

    wildcard_app = create_app(Settings(_env_file=None, app_env="test", cors_origins="*"))
    wildcard_client = TestClient(wildcard_app)
    wildcard_res = wildcard_client.get("/api/v1/health", headers={"Origin": evil_origin})
    assert wildcard_res.headers.get("access-control-allow-origin") == "*"
    assert wildcard_res.headers.get("access-control-allow-credentials") != "true"


def test_cors_headers_present_on_error_responses() -> None:
    vercel_origin = "https://chefmate-ai-tawny.vercel.app"
    app = create_app(Settings(_env_file=None, app_env="production"))

    @app.get("/api/v1/boom")
    async def boom() -> None:
        raise RuntimeError("unexpected failure")

    client = TestClient(app, raise_server_exceptions=False)

    res_401 = client.get("/api/v1/me", headers={"Origin": vercel_origin})
    assert res_401.status_code == 401
    assert res_401.headers.get("access-control-allow-origin") == vercel_origin

    res_404 = client.get("/api/v1/nonexistent", headers={"Origin": vercel_origin})
    assert res_404.status_code == 404
    assert res_404.headers.get("access-control-allow-origin") == vercel_origin

    res_500 = client.get("/api/v1/boom", headers={"Origin": vercel_origin})
    assert res_500.status_code == 500
    assert res_500.headers.get("access-control-allow-origin") == vercel_origin

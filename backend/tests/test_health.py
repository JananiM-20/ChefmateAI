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
    settings = Settings(cors_origins="http://localhost:3000, https://chefora.vercel.app")
    assert settings.cors_origins == ["http://localhost:3000", "https://chefora.vercel.app"]

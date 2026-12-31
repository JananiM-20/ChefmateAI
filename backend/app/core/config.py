import json
from functools import lru_cache
from typing import Annotated, Any

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

DEFAULT_CORS_ORIGINS: tuple[str, ...] = (
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://chefmate-ai-tawny.vercel.app",
)


def _normalize_origin(raw: str) -> str:
    return raw.strip().strip("\"'").rstrip("/")


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Chefora API"
    app_version: str = "0.1.0"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: list(DEFAULT_CORS_ORIGINS)
    )

    # Supabase (configured in Phase 1)
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""
    database_url: str = ""

    # Groq (Phase 2 Vision + Recipe Generation)
    groq_api_key: str = ""
    groq_vision_model: str = "qwen/qwen3.8-27b"
    groq_recipe_model: str = "qwen/qwen3.8-27b"

    # Google Gemini (Legacy/Optional)
    gemini_api_key: str = ""
    gemini_vision_model: str = "gemini-4-hydrogen"
    gemini_recipe_model: str = "gemini-4-hydrogen"
    gemini_embedding_model: str = "gemini-embedding-001"

    # Qdrant (configured in Phase 3)
    qdrant_url: str = ""
    qdrant_api_key: str = ""
    qdrant_collection_name: str = "recipes_kb"

    # USDA FoodData Central (configured in Phase 4)
    usda_fdc_api_key: str = ""

    # Optional Recipe Photography (free tier if set; keyless fallbacks always available)
    pexels_api_key: str = ""

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> list[str]:
        """Parse comma-separated, JSON-array, or list CORS origins cleanly."""
        items: list[str] = []
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return list(DEFAULT_CORS_ORIGINS)
            if stripped.startswith("["):
                try:
                    parsed = json.loads(stripped)
                    if isinstance(parsed, list):
                        items = [_normalize_origin(str(origin)) for origin in parsed]
                except json.JSONDecodeError:
                    items = [_normalize_origin(origin) for origin in stripped.split(",")]
            else:
                items = [_normalize_origin(origin) for origin in stripped.split(",")]
        elif isinstance(value, list):
            items = [_normalize_origin(str(origin)) for origin in value]
        else:
            return list(DEFAULT_CORS_ORIGINS)

        deduped: list[str] = []
        seen: set[str] = set()
        for origin in items:
            if origin and origin not in seen:
                seen.add(origin)
                deduped.append(origin)
        return deduped or list(DEFAULT_CORS_ORIGINS)

    @property
    def is_production(self) -> bool:
        """Return True when running in production environment."""
        return self.app_env.lower() == "production"

    @property
    def integration_status(self) -> dict[str, bool]:
        """Report whether external service credentials are present (never exposes values)."""
        return {
            "supabase": bool(
                self.supabase_url and (self.supabase_anon_key or self.supabase_service_role_key)
            ),
            "groq": bool(self.groq_api_key),
            "gemini": bool(self.gemini_api_key),
            "qdrant": bool(self.qdrant_url),
            "usda_fdc": bool(self.usda_fdc_api_key),
        }


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()

import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.scan import ConfirmedIngredientInput


def _clean_text(value: str) -> str:
    return " ".join(value.strip().split())


def _clean_instruction_step(value: str) -> str:
    cleaned = _clean_text(value)
    if not cleaned:
        return ""
    stripped = re.sub(r"^(?:step\s*)?\d+\s*[).:\-]\s+", "", cleaned, flags=re.IGNORECASE)
    return stripped or cleaned


class RecipeIngredient(BaseModel):
    """Single ingredient line in a generated or saved recipe."""

    model_config = ConfigDict(extra="ignore")

    name: str = Field(min_length=1, max_length=120)
    quantity: float | str | None = None
    unit: str | None = Field(default=None, max_length=40)
    notes: str | None = Field(default=None, max_length=160)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = _clean_text(value)
        if not cleaned:
            raise ValueError("Recipe ingredient name cannot be blank.")
        return cleaned

    @field_validator("unit", "notes")
    @classmethod
    def validate_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = _clean_text(value)
        return cleaned or None


class RecipeSubstitution(BaseModel):
    """Suggested ingredient substitution for missing or optional items."""

    model_config = ConfigDict(extra="ignore")

    original_ingredient: str = Field(min_length=1, max_length=120)
    substitute_with: str = Field(min_length=1, max_length=160)
    notes: str | None = Field(default=None, max_length=240)

    @field_validator("original_ingredient", "substitute_with")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        cleaned = _clean_text(value)
        if not cleaned:
            raise ValueError("Substitution field cannot be blank.")
        return cleaned

    @field_validator("notes")
    @classmethod
    def validate_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = _clean_text(value)
        return cleaned or None


class GeneratedRecipeOutput(BaseModel):
    """Validated structured JSON output returned by Groq recipe generation."""

    model_config = ConfigDict(extra="ignore")

    title: str = Field(min_length=2, max_length=140)
    description: str = Field(min_length=5, max_length=600)
    prep_time_minutes: int = Field(ge=0, le=600)
    cook_time_minutes: int = Field(ge=0, le=600)
    difficulty: Literal["easy", "medium", "hard"]
    servings: int = Field(default=2, ge=1, le=50)
    ingredients: list[RecipeIngredient] = Field(min_length=1, max_length=50)
    instructions: list[str] = Field(min_length=1, max_length=30)
    missing_ingredients: list[str] = Field(default_factory=list, max_length=30)
    substitutions: list[RecipeSubstitution] = Field(default_factory=list, max_length=20)

    @field_validator("title", "description")
    @classmethod
    def validate_title_desc(cls, value: str) -> str:
        cleaned = _clean_text(value)
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("difficulty", mode="before")
    @classmethod
    def normalize_difficulty(cls, value: object) -> str:
        if not isinstance(value, str):
            return "medium"
        normalized = value.strip().lower()
        mapping = {
            "easy": "easy",
            "beginner": "easy",
            "simple": "easy",
            "medium": "medium",
            "intermediate": "medium",
            "moderate": "medium",
            "hard": "hard",
            "advanced": "hard",
            "difficult": "hard",
        }
        return mapping.get(normalized, normalized)

    @field_validator("instructions")
    @classmethod
    def clean_instructions(cls, steps: list[str]) -> list[str]:
        cleaned = [_clean_instruction_step(step) for step in steps if _clean_instruction_step(step)]
        if not cleaned:
            raise ValueError("At least one cooking instruction step is required.")
        return cleaned

    @field_validator("missing_ingredients")
    @classmethod
    def clean_missing_ingredients(cls, items: list[str]) -> list[str]:
        seen: set[str] = set()
        result: list[str] = []
        for raw in items:
            cleaned = _clean_text(raw)
            if not cleaned:
                continue
            key = cleaned.lower()
            if key not in seen:
                seen.add(key)
                result.append(cleaned)
        return result


class GeneratedRecipesBatchOutput(BaseModel):
    """Validated structured JSON batch of 3 distinct recipes from Groq."""

    model_config = ConfigDict(extra="ignore")

    recipes: list[GeneratedRecipeOutput] = Field(min_length=3, max_length=3)

    @field_validator("recipes")
    @classmethod
    def ensure_distinct_recipes(
        cls, items: list[GeneratedRecipeOutput]
    ) -> list[GeneratedRecipeOutput]:
        titles = [item.title.strip().lower() for item in items]
        if len(set(titles)) != len(items):
            raise ValueError("Generated recipes must have 3 distinct titles.")
        return items


class GenerateRecipeRequest(BaseModel):
    """Request body for generating a recipe from confirmed ingredients."""

    model_config = ConfigDict(extra="forbid")

    scan_id: UUID | None = None
    ingredients: list[ConfirmedIngredientInput] | None = Field(
        default=None, min_length=1, max_length=100
    )


class ToggleFavoriteRequest(BaseModel):
    """Request body for pinning or unpinning a saved recipe."""

    model_config = ConfigDict(extra="forbid")

    is_favorite: bool


class NutritionPerServing(BaseModel):
    """Estimated per-serving macronutrients and fibre."""

    model_config = ConfigDict(extra="ignore")

    calories_kcal: float = Field(ge=0)
    protein_g: float = Field(ge=0)
    carbs_g: float = Field(ge=0)
    fat_g: float = Field(ge=0)
    fiber_g: float = Field(ge=0)


class RecipeResponse(BaseModel):
    """Public representation of a generated or saved recipe."""

    id: UUID
    user_id: UUID
    scan_id: UUID | None = None
    title: str
    description: str | None = None
    servings: int
    prep_time_minutes: int
    cook_time_minutes: int
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    ingredients: list[RecipeIngredient]
    instructions: list[str]
    missing_ingredients: list[str] = Field(default_factory=list)
    substitutions: list[RecipeSubstitution] = Field(default_factory=list)
    nutrition_per_serving: NutritionPerServing | None = None
    nutrition_reliability: Literal["high", "partial", "unavailable"] = "unavailable"
    nutrition_coverage_ratio: float | None = Field(default=None, ge=0.0, le=1.0)
    rag_source_ids: list[int | str] = Field(default_factory=list)
    image_url: str | None = Field(default=None, max_length=1000)
    is_favorite: bool
    favorited_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class RecipeListResponse(BaseModel):
    """List of recipes owned by the authenticated user."""

    recipes: list[RecipeResponse]

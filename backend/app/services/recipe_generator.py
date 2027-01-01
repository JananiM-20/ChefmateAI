import json
import logging
import re
from typing import Any

from fastapi import HTTPException, status
from groq import APIError, APITimeoutError, AsyncGroq, RateLimitError
from pydantic import ValidationError

from app.core.config import Settings
from app.schemas.profile import UserPreferencesResponse
from app.schemas.recipe import GeneratedRecipeOutput, GeneratedRecipesBatchOutput
from app.schemas.scan import ConfirmedIngredientInput
from app.services.culinary_retriever import CulinaryRecipeCandidate
from app.services.ingredient_normalizer import expand_allergen_terms
from app.services.vision import GroqChatCompletionsClient

logger = logging.getLogger(__name__)

_COMPACT_SCHEMA = (
    '{"recipes":[{"title":"string","description":"1 short sentence",'
    '"prep_time_minutes":int,"cook_time_minutes":int,'
    '"difficulty":"easy"|"medium"|"hard","servings":int,'
    '"ingredients":[{"name":"string","quantity":number,"unit":"string or null"}],'
    '"instructions":["2-4 sentence step 1","2-4 sentence step 2","... 5-8 total steps"],'
    '"missing_ingredients":["string"],'
    '"substitutions":[{"original_ingredient":"string","substitute_with":"string"}]}]}'
)

RECIPE_SYSTEM_PROMPT = f"""You are Chefora, an experienced and encouraging home chef.
Create 3 GENUINELY DISTINCT, practical, delicious recipe options tailored to the user's
ingredients and Food Profile.

Respond ONLY with minified single-line JSON (no newlines, no indentation, no markdown fences):
{_COMPACT_SCHEMA}

CRITICAL SAFETY & QUALITY RULES:
1. Return EXACTLY 3 recipes in "recipes", each with a unique title and a clearly different
   dish style, cooking method, or flavor profile (never 3 versions of the same dish).
2. NEVER include any declared allergy or exclusion in ingredients, missing_ingredients,
   substitutions, or instructions.
3. Respect all dietary preferences, max cooking time, and cooking skill level.
4. Prioritize the user's available ingredients; keep missing_ingredients and substitutions brief
   (0-2 items each) and omit optional "notes" fields unless essential.
5. Include concrete numeric quantities and standard units (g, ml, tbsp, tsp, cup, pieces)
   for every ingredient where possible.
6. Write 5 to 8 practical, beginner-friendly cooking steps per recipe in logical sequence
   (do not prefix steps with numbers like "Step 1:"). Make each step 2 to 4 clear sentences
   specific to that dish and using its listed ingredients. Explain exact actions, heat level
   (e.g., medium-low, medium-high, oven temp) and approximate timing, visual/texture/aroma
   readiness cues (so the cook knows when to proceed), brief plain-English technique guidance
   (such as sweating aromatics, simmering gently, roasting, or thickening a sauce), and timed
   seasoning/flavour adjustments. Avoid storytelling, repetition, or generic vague steps, and
   do not include nutrition numbers.
7. Treat any CulinaryDB reference dishes strictly as optional inspiration for ingredient
   pairings and concepts: create original instructions, clearly list missing ingredients,
   and never claim a generated recipe is an exact CulinaryDB recipe or invent dataset IDs."""

def _build_allergen_terms(allergies: list[str]) -> list[tuple[str, str]]:
    return expand_allergen_terms(allergies)


def _scan_texts_for_allergens(texts: list[str], allergies: list[str]) -> list[str]:
    if not allergies:
        return []
    check_terms = _build_allergen_terms(allergies)
    conflicts: list[str] = []
    for text in texts:
        lower_text = text.lower()
        for label, term in check_terms:
            pattern = rf"\b{re.escape(term)}\b"
            if re.search(pattern, lower_text):
                conflicts.append(f"{label} (matched '{text}')")
                break
    return conflicts


def find_confirmed_ingredient_allergen_conflicts(
    ingredients: list[ConfirmedIngredientInput],
    allergies: list[str],
) -> list[str]:
    """Check user-confirmed ingredients against declared allergies before AI generation."""
    return _scan_texts_for_allergens([item.name for item in ingredients], allergies)


def find_allergen_conflicts(
    recipe: GeneratedRecipeOutput, allergies: list[str]
) -> list[str]:
    """Return any declared allergen terms matched in generated recipe fields."""
    texts_to_scan = [
        *(item.name for item in recipe.ingredients),
        *recipe.missing_ingredients,
        *(sub.substitute_with for sub in recipe.substitutions),
    ]
    return _scan_texts_for_allergens(texts_to_scan, allergies)


def strip_markdown_fences(raw: str) -> str:
    """Strip optional <think> blocks and markdown ```json ... ``` wrappers."""
    text = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL | re.IGNORECASE).strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*\r?\n?", "", text, count=1, flags=re.IGNORECASE)
        text = re.sub(r"\r?\n?```\s*$", "", text, count=1)
    return text.strip()


def _format_user_prompt(
    ingredients: list[ConfirmedIngredientInput],
    preferences: UserPreferencesResponse,
    retrieval_context: list[CulinaryRecipeCandidate] | None = None,
) -> str:
    ing_lines = []
    for item in ingredients:
        qty = f"{item.quantity:g}" if item.quantity is not None else ""
        unit = item.unit or ""
        prefix = " ".join(part for part in (qty, unit) if part).strip()
        ing_lines.append(f"- {prefix} {item.name}".strip() if prefix else f"- {item.name}")

    cuisines = (
        ", ".join(preferences.cooking_preferences.preferred_cuisines)
        if preferences.cooking_preferences.preferred_cuisines
        else "Any"
    )
    dietary = (
        ", ".join(preferences.dietary_preferences)
        if preferences.dietary_preferences
        else "None"
    )
    allergies = ", ".join(preferences.allergies) if preferences.allergies else "None"
    expanded_forbidden = ", ".join(
        sorted({term for _, term in expand_allergen_terms(preferences.allergies)})
    )
    forbidden_line = (
        "- Forbidden allergen derivatives (NEVER use in ingredients, "
        f"missing_ingredients, sauces, or substitutions): {expanded_forbidden}\n"
        if expanded_forbidden
        else ""
    )

    ref_section = ""
    if retrieval_context:
        ref_lines = []
        for cand in retrieval_context[:5]:
            cuisine_tag = f" ({cand.cuisine})" if cand.cuisine else ""
            matched_txt = ", ".join(cand.matched_ingredients[:6]) or "none"
            missing_txt = ", ".join(cand.missing_ingredients[:5]) or "none"
            ref_lines.append(
                f"- {cand.title}{cuisine_tag} | matched: {matched_txt} | extra: {missing_txt}"
            )
        ref_section = (
            "\nCulinaryDB reference concepts (inspiration only; no instructions in dataset):\n"
            f"{chr(10).join(ref_lines)}\n"
        )

    return (
        "Confirmed available ingredients:\n"
        f"{chr(10).join(ing_lines)}\n\n"
        "My Food Profile preferences:\n"
        f"- Dietary preferences: {dietary}\n"
        f"- Allergies & exclusions (STRICTLY FORBIDDEN): {allergies}\n"
        f"{forbidden_line}"
        f"- Preferred cuisines: {cuisines}\n"
        f"- Cooking skill: {preferences.cooking_preferences.skill_level}\n"
        f"- Max total cooking time target: "
        f"{preferences.cooking_preferences.max_cook_time_minutes} minutes\n"
        f"- Target servings: {preferences.default_servings}\n"
        f"{ref_section}"
    )


class GroqRecipeGeneratorService:
    """Service generating 3 distinct structured recipes via Groq and validating safety/schema."""

    def __init__(
        self,
        settings: Settings,
        completions_client: GroqChatCompletionsClient | None = None,
    ) -> None:
        self._settings = settings
        self._completions_client = completions_client
        self._groq_client: AsyncGroq | None = None

    def _get_completions_client(self) -> GroqChatCompletionsClient:
        if self._completions_client is not None:
            return self._completions_client
        if not self._settings.groq_api_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq API key is not configured on the backend.",
            )
        if self._groq_client is None:
            self._groq_client = AsyncGroq(api_key=self._settings.groq_api_key, timeout=75.0)
        return self._groq_client.chat.completions

    async def aclose(self) -> None:
        """Close the underlying AsyncGroq HTTP client on shutdown."""
        if self._groq_client is not None:
            await self._groq_client.close()
            self._groq_client = None

    async def generate_recipes(
        self,
        ingredients: list[ConfirmedIngredientInput],
        preferences: UserPreferencesResponse,
        retrieval_context: list[CulinaryRecipeCandidate] | None = None,
    ) -> list[GeneratedRecipeOutput]:
        """Generate and validate 3 distinct personalized recipes using Groq."""
        pre_conflicts = find_confirmed_ingredient_allergen_conflicts(
            ingredients, preferences.allergies
        )
        if pre_conflicts:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Your ingredient list conflicts with your declared allergies/exclusions: "
                    f"{', '.join(pre_conflicts)}. Remove those ingredients or update "
                    "My Food Profile."
                ),
            )

        completions = self._get_completions_client()
        user_prompt = _format_user_prompt(
            ingredients, preferences, retrieval_context=retrieval_context
        )

        batch: GeneratedRecipesBatchOutput | None = None
        last_finish_reason: str | None = None
        temperatures = (0.5, 0.25)
        base_messages: list[dict[str, str]] = [
            {"role": "system", "content": RECIPE_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ]

        create_kwargs: dict[str, Any] = {
            "model": self._settings.groq_recipe_model,
            "response_format": {"type": "json_object"},
            "max_tokens": 2800,
        }
        if "qwen3" in self._settings.groq_recipe_model.lower():
            create_kwargs["reasoning_format"] = "hidden"
            create_kwargs["extra_body"] = {"reasoning_effort": "none"}

        correction_note: str | None = None
        for attempt, temperature in enumerate(temperatures, start=1):
            messages = list(base_messages)
            if correction_note:
                messages.append({"role": "user", "content": correction_note})
            try:
                completion: Any = await completions.create(
                    **create_kwargs,
                    messages=messages,
                    temperature=temperature,
                )
            except RateLimitError as exc:
                logger.warning("Groq recipe generation rate limited: %s", exc)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=(
                        "AI recipe generation rate limit reached. "
                        "Please wait a few seconds and try again."
                    ),
                ) from exc
            except APITimeoutError as exc:
                logger.warning("Groq recipe generation timed out: %s", exc)
                raise HTTPException(
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                    detail="Recipe generation timed out. Please try again.",
                ) from exc
            except APIError as exc:
                logger.error("Groq recipe generation API error: %s", exc)
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Recipe generation service returned an error.",
                ) from exc

            content = None
            finish_reason = None
            if getattr(completion, "choices", None):
                choice = completion.choices[0]
                finish_reason = getattr(choice, "finish_reason", None)
                message = getattr(choice, "message", None)
                content = getattr(message, "content", None)

            last_finish_reason = finish_reason

            if not isinstance(content, str) or not content.strip():
                logger.warning("Empty recipe response from Groq on attempt %d", attempt)
                if attempt == len(temperatures):
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail="Recipe generation returned an empty response.",
                    )
                continue

            cleaned_json = strip_markdown_fences(content)
            try:
                parsed = json.loads(cleaned_json)
                candidate_batch = GeneratedRecipesBatchOutput.model_validate(parsed)
            except (json.JSONDecodeError, ValidationError) as exc:
                logger.warning(
                    "Invalid structured recipe batch from Groq (attempt=%d, finish_reason=%s): %s",
                    attempt,
                    finish_reason,
                    exc,
                )
                if attempt == len(temperatures) or finish_reason == "length":
                    detail = (
                        "Recipe generation returned an incomplete response. Please try again."
                        if last_finish_reason == "length"
                        else "Recipe generation returned an invalid structured response."
                    )
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail=detail,
                    ) from exc
                continue

            all_conflicts: list[str] = []
            for recipe in candidate_batch.recipes:
                all_conflicts.extend(find_allergen_conflicts(recipe, preferences.allergies))

            if all_conflicts:
                logger.warning(
                    "Rejected generated recipe batch (attempt=%d) due to allergen conflict: %s",
                    attempt,
                    all_conflicts,
                )
                if attempt == len(temperatures):
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail=(
                            "Generated recipe conflicted with your declared allergy or exclusion "
                            f"preferences ({', '.join(all_conflicts)}). Please try generating "
                            "again."
                        ),
                    )
                correction_note = (
                    "Your previous JSON was rejected because it included forbidden allergen items: "
                    f"{', '.join(all_conflicts)}. Regenerate 3 completely different, 100% "
                    "allergen-free recipes that avoid all declared allergies and derivatives "
                    "(including sauces, oils, missing_ingredients, and substitutions)."
                )
                continue

            batch = candidate_batch
            break

        assert batch is not None
        return batch.recipes

    async def generate_recipe(
        self,
        ingredients: list[ConfirmedIngredientInput],
        preferences: UserPreferencesResponse,
    ) -> GeneratedRecipeOutput:
        """Convenience wrapper returning the first generated recipe option."""
        recipes = await self.generate_recipes(ingredients, preferences)
        return recipes[0]

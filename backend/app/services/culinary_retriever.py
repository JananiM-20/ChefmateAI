import logging
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.schemas.profile import UserPreferencesResponse
from app.schemas.scan import ConfirmedIngredientInput
from app.services.ingredient_normalizer import (
    IngredientNormalizer,
    NormalizationReport,
)

logger = logging.getLogger(__name__)

# Map user food-profile cuisine labels to CulinaryDB normalized cuisine values.
CUISINE_PREFERENCE_MAP: dict[str, tuple[str, ...]] = {
    "indian": ("indian subcontinent",),
    "italian": ("italy",),
    "mexican": ("mexico",),
    "mediterranean": ("greece", "italy", "spain", "middle east"),
    "chinese": ("china",),
    "japanese": ("japan",),
    "thai": ("thailand",),
    "american": ("usa",),
    "french": ("france",),
    "spanish": ("spain",),
    "greek": ("greece",),
    "british": ("british isles",),
    "caribbean": ("caribbean",),
    "african": ("africa",),
    "middle eastern": ("middle east",),
    "southeast asian": ("south east asia",),
}


def expand_cuisine_preferences(
    preferred_cuisines: list[str],
    cuisine_override: str | None = None,
) -> list[str]:
    """Expand Chefora cuisine labels into normalized CulinaryDB cuisine strings."""
    inputs = list(preferred_cuisines)
    if cuisine_override and cuisine_override.strip():
        inputs.append(cuisine_override.strip())

    seen: set[str] = set()
    expanded: list[str] = []
    for raw in inputs:
        key = " ".join(raw.strip().lower().split())
        if not key:
            continue
        targets = CUISINE_PREFERENCE_MAP.get(key, (key,))
        for target in targets:
            if target not in seen:
                seen.add(target)
                expanded.append(target)
    return expanded


def compute_match_score(
    *,
    matched_count: int,
    ingredient_count: int,
    cuisine_matched: bool,
    missing_count: int,
) -> float:
    """Deterministic, explainable recipe ranking score."""
    proportion = matched_count / max(ingredient_count, 1)
    cuisine_bonus = 1.5 if cuisine_matched else 0.0
    missing_penalty = min(max(missing_count, 0), 15) * 0.25
    score = (matched_count * 2.5) + (proportion * 4.0) + cuisine_bonus - missing_penalty
    return round(score, 3)


@dataclass(frozen=True)
class CulinaryRecipeCandidate:
    """Ranked CulinaryDB recipe reference used as retrieval context for Groq."""

    source_id: int
    title: str
    cuisine: str | None
    source: str | None
    matched_ingredients: list[str]
    missing_ingredients: list[str]
    ingredient_count: int
    matched_count: int
    missing_count: int
    match_score: float


@dataclass(frozen=True)
class CulinaryRetrievalResult:
    """Retrieval summary including matched candidates, normalization report, and source IDs."""

    candidates: list[CulinaryRecipeCandidate] = field(default_factory=list)
    normalization: NormalizationReport = field(default_factory=NormalizationReport)
    source_ids: list[int] = field(default_factory=list)
    available: bool = True


class CulinaryRpcStore(Protocol):
    """Contract for invoking the PostgreSQL CulinaryDB retrieval RPC."""

    async def call_rpc(
        self,
        function_name: str,
        payload: dict[str, Any],
        user_token: str,
        timeout: float = 8.0,
    ) -> list[dict[str, Any]]: ...


def rank_raw_candidates(
    rows: list[dict[str, Any]],
    preferred_cuisines: list[str],
    limit: int = 5,
) -> list[CulinaryRecipeCandidate]:
    """Score and rank retrieved CulinaryDB rows deterministically."""
    pref_set = {c.strip().lower() for c in preferred_cuisines if c.strip()}
    ranked: list[CulinaryRecipeCandidate] = []

    for row in rows:
        recipe_id = row.get("recipe_id")
        title = str(row.get("title") or "").strip()
        if recipe_id is None or not title:
            continue

        matched_list = [str(x) for x in (row.get("matched_ingredients") or []) if str(x).strip()]
        missing_list = [str(x) for x in (row.get("missing_ingredients") or []) if str(x).strip()]
        ingredient_count = int(
            row.get("ingredient_count") or (len(matched_list) + len(missing_list))
        )
        matched_count = int(row.get("matched_count") or len(matched_list))
        missing_count = int(
            row.get("missing_count")
            if row.get("missing_count") is not None
            else max(ingredient_count - matched_count, 0)
        )
        cuisine = str(row["cuisine"]).strip() if row.get("cuisine") else None
        cuisine_matched = bool(cuisine and cuisine.lower() in pref_set)

        score = compute_match_score(
            matched_count=matched_count,
            ingredient_count=ingredient_count,
            cuisine_matched=cuisine_matched,
            missing_count=missing_count,
        )
        ranked.append(
            CulinaryRecipeCandidate(
                source_id=int(recipe_id),
                title=title,
                cuisine=cuisine,
                source=str(row["source"]).strip() if row.get("source") else None,
                matched_ingredients=matched_list,
                missing_ingredients=missing_list,
                ingredient_count=ingredient_count,
                matched_count=matched_count,
                missing_count=missing_count,
                match_score=score,
            )
        )

    ranked.sort(
        key=lambda c: (-c.match_score, -c.matched_count, c.missing_count, c.source_id)
    )
    return ranked[: max(1, min(limit, 10))]


class CulinaryRetrieverService:
    """Hybrid CulinaryDB recipe candidate retriever backed by Supabase RPC."""

    def __init__(
        self,
        store: CulinaryRpcStore | None = None,
        normalizer: IngredientNormalizer | None = None,
    ) -> None:
        self._store = store
        self._normalizer = normalizer or IngredientNormalizer(store=store)  # type: ignore[arg-type]

    async def retrieve_candidates(
        self,
        *,
        ingredients: list[ConfirmedIngredientInput],
        preferences: UserPreferencesResponse,
        user_token: str,
        cuisine_preference: str | None = None,
        limit: int = 5,
    ) -> CulinaryRetrievalResult:
        """Normalize user ingredients and retrieve top matching CulinaryDB recipe concepts."""
        safe_limit = max(1, min(limit, 10))
        try:
            norm_report = await self._normalizer.normalize_ingredients(ingredients)
        except Exception as exc:  # noqa: BLE001
            logger.warning("CulinaryDB normalization failed; continuing without RAG: %s", exc)
            return CulinaryRetrievalResult(
                candidates=[],
                normalization=NormalizationReport(
                    matched=[], unmatched=[item.name for item in ingredients]
                ),
                source_ids=[],
                available=False,
            )

        target_entity_ids = sorted({m.entity_id for m in norm_report.matched})
        if not target_entity_ids or self._store is None:
            return CulinaryRetrievalResult(
                candidates=[],
                normalization=norm_report,
                source_ids=[],
                available=self._store is not None,
            )

        pref_cuisines = expand_cuisine_preferences(
            preferences.cooking_preferences.preferred_cuisines,
            cuisine_override=cuisine_preference,
        )
        excluded_ids = await self._normalizer.resolve_excluded_entity_ids(preferences.allergies)

        try:
            rows = await self._store.call_rpc(
                "match_culinarydb_recipes",
                {
                    "p_entity_ids": target_entity_ids,
                    "p_preferred_cuisines": pref_cuisines,
                    "p_excluded_entity_ids": excluded_ids,
                    "p_limit": safe_limit,
                },
                user_token=user_token,
                timeout=8.0,
            )
        except Exception as exc:  # noqa: BLE001 - retrieval failure must never block generation
            logger.warning("CulinaryDB RPC retrieval failed; continuing without RAG: %s", exc)
            return CulinaryRetrievalResult(
                candidates=[],
                normalization=norm_report,
                source_ids=[],
                available=False,
            )

        candidates = rank_raw_candidates(rows, preferred_cuisines=pref_cuisines, limit=safe_limit)
        return CulinaryRetrievalResult(
            candidates=candidates,
            normalization=norm_report,
            source_ids=[c.source_id for c in candidates],
            available=True,
        )

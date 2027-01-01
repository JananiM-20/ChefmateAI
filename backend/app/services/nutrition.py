import asyncio
import logging
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from fractions import Fraction
from typing import Any, Literal, Protocol

import httpx

from app.core.config import Settings
from app.schemas.recipe import GeneratedRecipeOutput, NutritionPerServing

logger = logging.getLogger(__name__)

USDA_FDC_SEARCH_URL = "https://api.nal.usda.gov/fdc/v1/foods/search"

# USDA nutrient IDs (FoodData Central)
ENERGY_KCAL_IDS = {1008, 2047, 2048}
PROTEIN_IDS = {1003}
CARBS_IDS = {1005}
FAT_IDS = {1004}
FIBER_IDS = {1079}

PREP_WORDS = {
    "fresh",
    "chopped",
    "diced",
    "sliced",
    "minced",
    "grated",
    "crushed",
    "peeled",
    "seeded",
    "halved",
    "quartered",
    "finely",
    "roughly",
    "coarsely",
    "large",
    "medium",
    "small",
    "whole",
    "raw",
    "cooked",
    "ripe",
    "dried",
    "ground",
    "boneless",
    "skinless",
    "unsalted",
    "salted",
    "extra",
    "virgin",
    "cold",
    "warm",
    "hot",
    "optional",
    "to taste",
}

WEIGHT_TO_GRAMS: dict[str, float] = {
    "g": 1.0,
    "gram": 1.0,
    "grams": 1.0,
    "kg": 1000.0,
    "kilogram": 1000.0,
    "kilograms": 1000.0,
    "mg": 0.001,
    "oz": 28.3495,
    "ounce": 28.3495,
    "ounces": 28.3495,
    "lb": 453.592,
    "lbs": 453.592,
    "pound": 453.592,
    "pounds": 453.592,
}

VOLUME_TO_ML: dict[str, float] = {
    "ml": 1.0,
    "milliliter": 1.0,
    "milliliters": 1.0,
    "l": 1000.0,
    "liter": 1000.0,
    "liters": 1000.0,
    "tsp": 4.92892,
    "teaspoon": 4.92892,
    "teaspoons": 4.92892,
    "tbsp": 14.7868,
    "tablespoon": 14.7868,
    "tablespoons": 14.7868,
    "cup": 236.588,
    "cups": 236.588,
    "fl oz": 29.5735,
}

STANDARD_PIECE_GRAMS: dict[str, float] = {
    "egg": 50.0,
    "eggs": 50.0,
    "tomato": 123.0,
    "tomatoes": 123.0,
    "roma tomato": 62.0,
    "cherry tomato": 17.0,
    "onion": 110.0,
    "onions": 110.0,
    "red onion": 110.0,
    "garlic": 4.5,
    "garlic clove": 4.5,
    "potato": 170.0,
    "potatoes": 170.0,
    "carrot": 61.0,
    "carrots": 61.0,
    "chili": 15.0,
    "chilli": 15.0,
    "green chili": 15.0,
    "green chilli": 15.0,
    "bell pepper": 119.0,
    "capsicum": 119.0,
    "lemon": 58.0,
    "lime": 44.0,
    "banana": 118.0,
    "apple": 182.0,
    "avocado": 150.0,
    "chicken breast": 174.0,
    "bread": 30.0,
}


class NutritionCacheStore(Protocol):
    """Minimal admin-level cache interface backed by Supabase nutrition_cache."""

    async def select_one_admin(
        self, table: str, filters: dict[str, str]
    ) -> dict[str, Any] | None: ...

    async def upsert_one_admin(
        self, table: str, payload: dict[str, Any], on_conflict: str
    ) -> dict[str, Any] | None: ...


@dataclass(frozen=True)
class NutritionResult:
    """Calculated nutrition breakdown with explicit reliability & coverage."""

    per_serving: NutritionPerServing | None
    reliability: Literal["high", "partial", "unavailable"]
    coverage_ratio: float
    matched_ingredients: int
    total_ingredients: int


def normalize_ingredient_name(raw_name: str) -> str:
    """Normalize an ingredient name for cache keys and USDA search queries."""
    cleaned = re.sub(r"[^\w\s-]", " ", raw_name.lower())
    tokens = [tok for tok in cleaned.split() if tok and tok not in PREP_WORDS]
    if not tokens:
        tokens = cleaned.split()
    return " ".join(tokens).strip()


def parse_quantity(value: float | int | str | None) -> float | None:
    """Parse numeric, fraction ('1/2', '1 1/2'), or range ('2-3') quantities."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return float(value) if value > 0 else None

    raw = value.strip()
    if not raw:
        return None

    # Handle simple ranges like "2-3" or "2 to 3" -> midpoint
    range_match = re.match(r"^(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)$", raw, re.I)
    if range_match:
        low, high = float(range_match.group(1)), float(range_match.group(2))
        mid = (low + high) / 2.0
        return mid if mid > 0 else None

    # Handle mixed fractions ("1 1/2") and simple fractions ("1/2")
    try:
        if " " in raw and "/" in raw:
            parts = raw.split()
            if len(parts) == 2:
                val = float(parts[0]) + float(Fraction(parts[1]))
                return val if val > 0 else None
        val = float(Fraction(raw))
        return val if val > 0 else None
    except (ValueError, ZeroDivisionError):
        return None


def _density_for_ingredient(normalized_name: str) -> float:
    if any(w in normalized_name for w in ("oil", "ghee")):
        return 0.92
    dry_keywords = ("flour", "sugar", "powder", "spice", "cumin", "turmeric")
    if any(w in normalized_name for w in dry_keywords):
        return 0.58
    if any(w in normalized_name for w in ("honey", "syrup")):
        return 1.4
    if any(w in normalized_name for w in ("water", "milk", "broth", "stock", "juice", "vinegar")):
        return 1.0
    return 0.85


def estimate_grams(
    normalized_name: str,
    quantity: float | int | str | None,
    unit: str | None,
) -> float | None:
    """Convert ingredient quantity + unit to grams where reliably possible."""
    qty = parse_quantity(quantity)
    if qty is None:
        return None

    unit_clean = (unit or "").strip().lower().rstrip(".")
    if unit_clean in WEIGHT_TO_GRAMS:
        return qty * WEIGHT_TO_GRAMS[unit_clean]

    if unit_clean in VOLUME_TO_ML:
        ml = qty * VOLUME_TO_ML[unit_clean]
        return ml * _density_for_ingredient(normalized_name)

    if unit_clean == "clove" or unit_clean == "cloves":
        return qty * 4.5
    if unit_clean in ("pinch", "dash"):
        return qty * 0.4
    if unit_clean in ("can", "tin"):
        return qty * 400.0
    if unit_clean in ("bunch",):
        return qty * 45.0
    if unit_clean in ("", "piece", "pieces", "pc", "pcs", "whole", "medium", "large", "small"):
        if normalized_name in STANDARD_PIECE_GRAMS:
            return qty * STANDARD_PIECE_GRAMS[normalized_name]
        for key, grams in STANDARD_PIECE_GRAMS.items():
            if key in normalized_name:
                return qty * grams
        return None

    return None


def _extract_usda_per_100g(food: dict[str, Any]) -> dict[str, float] | None:
    nutrients = food.get("foodNutrients")
    if not isinstance(nutrients, list):
        return None

    kcal: float | None = None
    protein: float = 0.0
    carbs: float = 0.0
    fat: float = 0.0
    fiber: float = 0.0
    found_macro = False

    for entry in nutrients:
        if not isinstance(entry, dict):
            continue
        nid = entry.get("nutrientId")
        val = entry.get("value")
        unit_name = str(entry.get("unitName") or "").upper()
        if not isinstance(val, int | float) or val < 0:
            continue

        if nid in ENERGY_KCAL_IDS and (unit_name in ("KCAL", "") or kcal is None):
            if unit_name == "KJ":
                continue
            kcal = float(val)
            found_macro = True
        elif nid in PROTEIN_IDS:
            protein = float(val)
            found_macro = True
        elif nid in CARBS_IDS:
            carbs = float(val)
            found_macro = True
        elif nid in FAT_IDS:
            fat = float(val)
            found_macro = True
        elif nid in FIBER_IDS:
            fiber = float(val)

    if not found_macro or kcal is None:
        return None

    return {
        "calories_kcal": round(kcal, 2),
        "protein_g": round(protein, 2),
        "carbs_g": round(carbs, 2),
        "fat_g": round(fat, 2),
        "fiber_g": round(fiber, 2),
    }


MAX_MEM_CACHE_ENTRIES = 2000


class NutritionService:
    """Structured nutrition lookup & per-serving calculation backed by USDA FDC + cache."""

    def __init__(
        self,
        settings: Settings,
        store: NutritionCacheStore | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._store = store
        self._transport = transport
        self._external_client = http_client is not None
        self._client: httpx.AsyncClient | None = http_client
        self._client_loop: asyncio.AbstractEventLoop | None = None
        self._mem_cache: dict[str, dict[str, float] | None] = {}

    def _get_client(self) -> httpx.AsyncClient:
        current_loop = asyncio.get_running_loop()
        if (
            self._client is not None
            and not self._client.is_closed
            and (self._external_client or self._client_loop is current_loop)
        ):
            return self._client

        self._client = httpx.AsyncClient(
            transport=self._transport,
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
            timeout=6.0,
        )
        self._client_loop = current_loop
        self._external_client = False
        return self._client

    async def aclose(self) -> None:
        """Close the internally managed HTTP client if bound to the active loop."""
        if self._external_client or self._client is None or self._client.is_closed:
            return
        try:
            current_loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        if self._client_loop is current_loop:
            await self._client.aclose()
            self._client = None
            self._client_loop = None

    def _set_mem_cache(self, key: str, value: dict[str, float] | None) -> None:
        if len(self._mem_cache) >= MAX_MEM_CACHE_ENTRIES and key not in self._mem_cache:
            # Evict oldest inserted key to keep process memory bounded.
            oldest_key = next(iter(self._mem_cache))
            self._mem_cache.pop(oldest_key, None)
        self._mem_cache[key] = value

    async def _lookup_per_100g(
        self,
        normalized_name: str,
        client: httpx.AsyncClient,
        state: dict[str, bool],
    ) -> dict[str, float] | None:
        if not normalized_name:
            return None

        if normalized_name in self._mem_cache:
            return self._mem_cache[normalized_name]

        # 1. Check Supabase nutrition_cache first
        if self._store is not None:
            try:
                cached = await self._store.select_one_admin(
                    "nutrition_cache", {"normalized_name": normalized_name}
                )
                if cached and isinstance(cached.get("per_100g"), dict):
                    per_100g = {
                        k: float(cached["per_100g"][k])
                        for k in ("calories_kcal", "protein_g", "carbs_g", "fat_g", "fiber_g")
                        if k in cached["per_100g"]
                    }
                    if len(per_100g) == 5:
                        self._set_mem_cache(normalized_name, per_100g)
                        return per_100g
            except Exception as exc:  # noqa: BLE001
                logger.warning("nutrition_cache read failed for %s: %s", normalized_name, exc)

        if state["rate_limited"]:
            return None

        # 2. Query USDA FoodData Central API
        api_key = self._settings.usda_fdc_api_key or "DEMO_KEY"
        try:
            response = await client.get(
                USDA_FDC_SEARCH_URL,
                params={
                    "api_key": api_key,
                    "query": normalized_name,
                    "pageSize": "5",
                    "dataType": "Foundation,SR Legacy",
                },
            )
            if response.status_code == 429:
                logger.warning("USDA FoodData Central rate limit hit; skipping remaining lookups.")
                state["rate_limited"] = True
                return None
            if response.status_code in (401, 403):
                logger.warning("USDA FoodData Central rejected API key (%s).", response.status_code)
                state["rate_limited"] = True
                return None
            if not response.is_success:
                logger.warning(
                    "USDA FoodData Central error (%s) for %s",
                    response.status_code,
                    normalized_name,
                )
                return None

            foods = response.json().get("foods") or []
            if not foods:
                # Fallback search across Survey / Branded foods if Foundation/SR Legacy had no hit
                fallback_resp = await client.get(
                    USDA_FDC_SEARCH_URL,
                    params={"api_key": api_key, "query": normalized_name, "pageSize": "3"},
                )
                if fallback_resp.is_success:
                    foods = fallback_resp.json().get("foods") or []

            for food in foods:
                extracted = _extract_usda_per_100g(food)
                if extracted is not None:
                    self._set_mem_cache(normalized_name, extracted)
                    if self._store is not None:
                        try:
                            await self._store.upsert_one_admin(
                                "nutrition_cache",
                                {
                                    "normalized_name": normalized_name,
                                    "fdc_id": food.get("fdcId"),
                                    "source": "usda_fdc",
                                    "per_100g": extracted,
                                    "fetched_at": datetime.now(UTC).isoformat(),
                                },
                                on_conflict="normalized_name",
                            )
                        except Exception as exc:  # noqa: BLE001
                            logger.warning(
                                "nutrition_cache write failed for %s: %s", normalized_name, exc
                            )
                    return extracted

            self._set_mem_cache(normalized_name, None)
            return None

        except (httpx.TimeoutException, httpx.HTTPError, ValueError) as exc:
            logger.warning("USDA lookup failed for %s: %s", normalized_name, exc)
            return None

    async def calculate_for_recipe(self, recipe: GeneratedRecipeOutput) -> NutritionResult:
        """Compute deterministic per-serving nutrition and reliability metadata."""
        total = len(recipe.ingredients)
        if total == 0:
            return NutritionResult(
                per_serving=None,
                reliability="unavailable",
                coverage_ratio=0.0,
                matched_ingredients=0,
                total_ingredients=0,
            )

        totals = {
            "calories_kcal": 0.0,
            "protein_g": 0.0,
            "carbs_g": 0.0,
            "fat_g": 0.0,
            "fiber_g": 0.0,
        }
        matched = 0
        state = {"rate_limited": False}

        client = self._get_client()
        for item in recipe.ingredients:
            norm_name = normalize_ingredient_name(item.name)
            grams = estimate_grams(norm_name, item.quantity, item.unit)
            if grams is None or grams <= 0:
                continue

            per_100g = await self._lookup_per_100g(norm_name, client, state)
            if per_100g is None:
                continue

            factor = grams / 100.0
            for key in totals:
                totals[key] += per_100g[key] * factor
            matched += 1

        coverage = round(matched / total, 3)
        if matched == 0:
            return NutritionResult(
                per_serving=None,
                reliability="unavailable",
                coverage_ratio=0.0,
                matched_ingredients=0,
                total_ingredients=total,
            )

        servings = max(recipe.servings, 1)
        per_serving = NutritionPerServing(
            calories_kcal=round(totals["calories_kcal"] / servings, 1),
            protein_g=round(totals["protein_g"] / servings, 1),
            carbs_g=round(totals["carbs_g"] / servings, 1),
            fat_g=round(totals["fat_g"] / servings, 1),
            fiber_g=round(totals["fiber_g"] / servings, 1),
        )
        reliability: Literal["high", "partial", "unavailable"] = (
            "high" if coverage >= 0.8 else "partial"
        )
        return NutritionResult(
            per_serving=per_serving,
            reliability=reliability,
            coverage_ratio=coverage,
            matched_ingredients=matched,
            total_ingredients=total,
        )

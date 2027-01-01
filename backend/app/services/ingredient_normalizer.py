import asyncio
import logging
import re
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.schemas.scan import ConfirmedIngredientInput

logger = logging.getLogger(__name__)

ALLERGEN_SYNONYMS: dict[str, set[str]] = {
    "dairy": {
        "dairy",
        "milk",
        "cheese",
        "butter",
        "cream",
        "yogurt",
        "ghee",
        "paneer",
        "mozzarella",
        "cheddar",
        "parmesan",
        "whey",
        "casein",
    },
    "peanuts": {"peanut", "peanuts", "peanut butter", "peanut oil", "groundnut", "groundnuts"},
    "tree nuts": {
        "tree nut",
        "tree nuts",
        "almond",
        "almonds",
        "walnut",
        "walnuts",
        "cashew",
        "cashews",
        "pecan",
        "pecans",
        "pistachio",
        "pistachios",
        "hazelnut",
        "hazelnuts",
        "macadamia",
    },
    "eggs": {"egg", "eggs", "mayonnaise"},
    "soy": {
        "soy",
        "soya",
        "soybean",
        "soybean oil",
        "soybean sauce",
        "soya sauce",
        "tofu",
        "edamame",
        "tempeh",
        "tamari",
        "soy sauce",
        "miso",
    },
    "wheat": {"wheat", "all-purpose flour", "bread flour", "semolina", "couscous", "farro"},
    "shellfish": {
        "shellfish",
        "shrimp",
        "prawn",
        "prawns",
        "crab",
        "lobster",
        "clam",
        "clams",
        "mussel",
        "mussels",
        "oyster",
        "oysters",
        "scallop",
        "scallops",
    },
    "fish": {"fish", "salmon", "tuna", "cod", "tilapia", "anchovy", "anchovies", "sardine"},
    "sesame": {"sesame", "sesame oil", "sesame seeds", "tahini"},
}


def expand_allergen_terms(allergies: list[str]) -> list[tuple[str, str]]:
    """Expand declared allergy labels into (original_label, normalized_synonym) pairs."""
    terms: list[tuple[str, str]] = []
    for raw_allergy in allergies:
        cleaned = raw_allergy.strip().lower()
        if not cleaned:
            continue
        synonyms = ALLERGEN_SYNONYMS.get(cleaned, {cleaned})
        for term in sorted(synonyms):
            terms.append((raw_allergy, term))
    return terms

PREP_MODIFIERS = {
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
    "organic",
    "frozen",
    "canned",
    "boiled",
    "roasted",
    "toasted",
}

# Conservative exact-term aliases for common kitchen inputs that differ from CulinaryDB canonicals.
SAFE_TERM_ALIASES: dict[str, str] = {
    "chili": "cayenne",
    "chilli": "cayenne",
    "chillies": "cayenne",
    "chilies": "cayenne",
    "green chili": "cayenne",
    "green chilli": "cayenne",
    "red chili": "cayenne",
    "red chilli": "cayenne",
    "bell pepper": "capsicum",
    "green bell pepper": "capsicum",
    "red bell pepper": "capsicum",
    "yellow bell pepper": "capsicum",
    "spring onion": "welsh onion",
    "green onion": "welsh onion",
    "garbanzo": "chickpea",
    "garbanzo bean": "chickpea",
    "garbanzo beans": "chickpea",
    "black pepper": "pepper",
    "olive oil": "olive",
    "vegetable oil": "sunflower",
    "cooking oil": "sunflower",
    "maida": "flour",
    "all purpose flour": "flour",
    "whole wheat flour": "wholewheat bread",
}

IRREGULAR_SINGULARS: dict[str, str] = {
    "tomatoes": "tomato",
    "potatoes": "potato",
    "chillies": "chilli",
    "chilies": "chili",
    "onions": "onion",
    "cloves": "clove",
    "leaves": "leaf",
    "berries": "berry",
    "cherries": "cherry",
    "olives": "olive",
    "almonds": "almond",
    "walnuts": "walnut",
    "cashews": "cashew",
    "peanuts": "peanut",
    "eggs": "egg",
    "peas": "pea",
    "chickpeas": "chickpea",
    "lentils": "lentil",
    "beans": "bean",
    "carrots": "carrot",
    "mushrooms": "mushroom",
    "noodles": "noodle",
    "strawberries": "strawberry",
    "blueberries": "blueberry",
}


def normalize_ingredient_text(raw: str) -> str:
    """Normalize case, CulinaryDB markers (`=`, `-`, `#`, `?`), punctuation, and whitespace."""
    if not raw:
        return ""
    text = raw.lower().strip()
    text = text.replace("=", " ").replace("-", " ")
    text = re.sub(r"[#?*]+", " ", text)
    text = re.sub(r"[^\w\s]", " ", text)
    return " ".join(text.split())


def split_culinarydb_list(raw: str, delimiter: str) -> list[str]:
    """Split CulinaryDB `;`- or `,`-delimited synonym/constituent strings cleanly."""
    if not raw:
        return []
    seen: set[str] = set()
    results: list[str] = []
    for part in raw.split(delimiter):
        norm = normalize_ingredient_text(part)
        if norm and norm not in seen:
            seen.add(norm)
            results.append(norm)
    return results


def _singularize_phrase(phrase: str) -> str:
    tokens = phrase.split()
    if not tokens:
        return phrase
    last = tokens[-1]
    if last in IRREGULAR_SINGULARS:
        tokens[-1] = IRREGULAR_SINGULARS[last]
    elif len(last) > 4 and last.endswith("ies"):
        tokens[-1] = f"{last[:-3]}y"
    elif len(last) > 3 and last.endswith("s") and not last.endswith(("ss", "us", "is")):
        tokens[-1] = last[:-1]
    return " ".join(tokens)


def _strip_prep_tokens(phrase: str) -> str:
    tokens = [tok for tok in phrase.split() if tok not in PREP_MODIFIERS]
    return " ".join(tokens) if tokens else phrase


class ReferenceStore(Protocol):
    """Read-only shared-table query contract compatible with SupabaseRestClient."""

    async def select_many_admin(
        self,
        table: str,
        select: str = "*",
        filters: dict[str, str] | None = None,
        order_by: str | None = None,
        limit: int = 2000,
        offset: int = 0,
    ) -> list[dict[str, Any]]: ...

    async def select_in_admin(
        self,
        table: str,
        column: str,
        values: list[Any],
        select: str | None = None,
    ) -> list[dict[str, Any]]: ...


@dataclass(frozen=True)
class CulinaryIngredientRecord:
    """In-memory canonical or compound ingredient entry loaded from CulinaryDB."""

    entity_id: int
    canonical_name: str
    normalized_name: str
    category: str | None = None
    is_compound: bool = False
    synonyms: tuple[str, ...] = ()
    constituent_ingredients: tuple[str, ...] = ()


@dataclass(frozen=True)
class NormalizedIngredientMatch:
    """Mapping from a user-confirmed ingredient to a CulinaryDB canonical entity."""

    original_name: str
    normalized_query: str
    entity_id: int
    canonical_name: str
    is_compound: bool
    constituent_ingredients: tuple[str, ...]
    match_type: str  # canonical | synonym | alias | prep_stripped | plural | token_order


@dataclass(frozen=True)
class NormalizationReport:
    """Result of normalizing user ingredients against CulinaryDB without dropping unknowns."""

    matched: list[NormalizedIngredientMatch] = field(default_factory=list)
    unmatched: list[str] = field(default_factory=list)


MAX_DYNAMIC_ALIASES = 2000


class IngredientNormalizer:
    """Normalizes user ingredient inputs to CulinaryDB entity IDs safely and deterministically."""

    def __init__(
        self,
        store: ReferenceStore | None = None,
        ingredients: list[dict[str, Any]] | None = None,
        aliases: list[dict[str, Any]] | None = None,
    ) -> None:
        self._store = store
        self._loaded = ingredients is not None
        self._by_id: dict[int, CulinaryIngredientRecord] = {}
        self._exact_index: dict[str, list[tuple[int, str]]] = {}
        self._sorted_token_index: dict[str, list[int]] = {}
        self._dynamic_alias_count = 0
        self._load_lock: asyncio.Lock | None = None
        self._load_lock_loop: asyncio.AbstractEventLoop | None = None
        if ingredients is not None:
            self._build_index(ingredients, aliases or [])

    def _get_load_lock(self) -> asyncio.Lock:
        current_loop = asyncio.get_running_loop()
        if self._load_lock is None or self._load_lock_loop is not current_loop:
            self._load_lock = asyncio.Lock()
            self._load_lock_loop = current_loop
        return self._load_lock

    def _add_lookup(self, key: str, entity_id: int, match_type: str) -> None:
        if not key:
            return
        bucket = self._exact_index.setdefault(key, [])
        if not any(existing_id == entity_id for existing_id, _ in bucket):
            bucket.append((entity_id, match_type))

        tokens = key.split()
        if 2 <= len(tokens) <= 3:
            sorted_key = " ".join(sorted(tokens))
            t_bucket = self._sorted_token_index.setdefault(sorted_key, [])
            if entity_id not in t_bucket:
                t_bucket.append(entity_id)

    def _build_index(
        self,
        ingredient_rows: list[dict[str, Any]],
        alias_rows: list[dict[str, Any]],
    ) -> None:
        self._by_id.clear()
        self._exact_index.clear()
        self._sorted_token_index.clear()

        for row in sorted(ingredient_rows, key=lambda r: int(r["entity_id"])):
            entity_id = int(row["entity_id"])
            canonical_name = str(row["canonical_name"]).strip()
            normalized_name = normalize_ingredient_text(
                str(row.get("normalized_name") or canonical_name)
            )
            synonyms = tuple(
                normalize_ingredient_text(s)
                for s in (row.get("synonyms") or [])
                if normalize_ingredient_text(s)
            )
            constituents = tuple(
                normalize_ingredient_text(c)
                for c in (row.get("constituent_ingredients") or [])
                if normalize_ingredient_text(c)
            )
            record = CulinaryIngredientRecord(
                entity_id=entity_id,
                canonical_name=canonical_name,
                normalized_name=normalized_name,
                category=row.get("category"),
                is_compound=bool(row.get("is_compound", False)),
                synonyms=synonyms,
                constituent_ingredients=constituents,
            )
            self._by_id[entity_id] = record
            self._add_lookup(normalized_name, entity_id, "canonical")
            for syn in synonyms:
                self._add_lookup(syn, entity_id, "synonym")

        for alias in alias_rows:
            norm_alias = normalize_ingredient_text(str(alias.get("normalized_alias") or ""))
            raw_eid = alias.get("entity_id")
            if not norm_alias or raw_eid is None:
                continue
            eid = int(raw_eid)
            if eid in self._by_id:
                source = str(alias.get("alias_source") or "alias")
                match_label = "synonym" if source == "synonym" else "alias"
                self._add_lookup(norm_alias, eid, match_label)

    async def ensure_loaded(self) -> bool:
        """Load CulinaryDB ingredient dictionary once from shared reference tables."""
        if self._loaded:
            return bool(self._by_id)

        async with self._get_load_lock():
            if self._loaded:
                return bool(self._by_id)
            if self._store is None:
                self._loaded = True
                return False

            try:
                ing_rows = await self._store.select_many_admin(
                    "culinarydb_ingredients",
                    select=(
                        "entity_id,canonical_name,normalized_name,category,"
                        "is_compound,synonyms,constituent_ingredients"
                    ),
                    order_by="entity_id.asc",
                    limit=2000,
                    offset=0,
                )
                if not ing_rows:
                    self._loaded = True
                    return False

                self._build_index(ing_rows, [])
                self._loaded = True
                return bool(self._by_id)
            except Exception as exc:  # noqa: BLE001 - fail open and allow retry on next request
                logger.warning("Failed to load CulinaryDB ingredients for normalization: %s", exc)
                return False

    async def _lookup_unmatched_aliases(self, unmatched_names: list[str]) -> None:
        if (
            not unmatched_names
            or self._store is None
            or not hasattr(self._store, "select_in_admin")
        ):
            return
        candidate_keys: list[str] = []
        for raw in unmatched_names:
            base = normalize_ingredient_text(raw)
            stripped = _strip_prep_tokens(base)
            variants = (
                base,
                stripped,
                _singularize_phrase(base),
                _singularize_phrase(stripped),
            )
            for variant in variants:
                if variant and variant not in self._exact_index and variant not in candidate_keys:
                    candidate_keys.append(variant)
        if not candidate_keys:
            return
        try:
            quoted = [f'"{k}"' for k in candidate_keys[:40]]
            alias_rows = await self._store.select_in_admin(
                "culinarydb_ingredient_aliases",
                "normalized_alias",
                quoted,
                select="normalized_alias,entity_id,alias_source",
            )
            for row in alias_rows:
                if self._dynamic_alias_count >= MAX_DYNAMIC_ALIASES:
                    break
                norm_alias = normalize_ingredient_text(str(row.get("normalized_alias") or ""))
                raw_eid = row.get("entity_id")
                if norm_alias and raw_eid is not None and int(raw_eid) in self._by_id:
                    source = str(row.get("alias_source") or "alias")
                    self._add_lookup(
                        norm_alias,
                        int(raw_eid),
                        "synonym" if source == "synonym" else "alias",
                    )
                    self._dynamic_alias_count += 1
        except Exception as exc:  # noqa: BLE001
            logger.debug("Optional alias lookup skipped: %s", exc)

    def _pick_best_candidate(
        self, candidates: list[tuple[int, str]]
    ) -> tuple[CulinaryIngredientRecord, str] | None:
        if not candidates:
            return None
        priority = {"canonical": 0, "synonym": 1, "alias": 2}
        best_eid, best_type = min(
            candidates,
            key=lambda pair: (priority.get(pair[1], 3), pair[0]),
        )
        record = self._by_id.get(best_eid)
        return (record, best_type) if record else None

    def resolve_name(self, raw_name: str) -> NormalizedIngredientMatch | None:
        """Resolve a single ingredient string conservatively without fuzzy guessing."""
        base = normalize_ingredient_text(raw_name)
        if not base or not self._by_id:
            return None

        # 1. Exact normalized match (canonical, synonym, or imported alias)
        hit = self._pick_best_candidate(self._exact_index.get(base, []))
        if hit:
            rec, mtype = hit
            return NormalizedIngredientMatch(
                original_name=raw_name,
                normalized_query=base,
                entity_id=rec.entity_id,
                canonical_name=rec.canonical_name,
                is_compound=rec.is_compound,
                constituent_ingredients=rec.constituent_ingredients,
                match_type=mtype,
            )

        # 2. Safe prep-modifier stripping (e.g. "fresh chopped tomato" -> "tomato")
        stripped = _strip_prep_tokens(base)
        if stripped != base:
            hit = self._pick_best_candidate(self._exact_index.get(stripped, []))
            if hit:
                rec, _ = hit
                return NormalizedIngredientMatch(
                    original_name=raw_name,
                    normalized_query=base,
                    entity_id=rec.entity_id,
                    canonical_name=rec.canonical_name,
                    is_compound=rec.is_compound,
                    constituent_ingredients=rec.constituent_ingredients,
                    match_type="prep_stripped",
                )

        # 3. Conservative singularization ("tomatoes" -> "tomato")
        for variant in dict.fromkeys((_singularize_phrase(base), _singularize_phrase(stripped))):
            if not variant:
                continue
            hit = self._pick_best_candidate(self._exact_index.get(variant, []))
            if hit:
                rec, _ = hit
                return NormalizedIngredientMatch(
                    original_name=raw_name,
                    normalized_query=base,
                    entity_id=rec.entity_id,
                    canonical_name=rec.canonical_name,
                    is_compound=rec.is_compound,
                    constituent_ingredients=rec.constituent_ingredients,
                    match_type="plural",
                )

        # 4. Curated safe kitchen synonyms (e.g. "chilli" -> "cayenne")
        for candidate_key in (base, stripped, _singularize_phrase(stripped)):
            mapped = SAFE_TERM_ALIASES.get(candidate_key)
            if mapped:
                hit = self._pick_best_candidate(self._exact_index.get(mapped, []))
                if hit:
                    rec, _ = hit
                    return NormalizedIngredientMatch(
                        original_name=raw_name,
                        normalized_query=base,
                        entity_id=rec.entity_id,
                        canonical_name=rec.canonical_name,
                        is_compound=rec.is_compound,
                        constituent_ingredients=rec.constituent_ingredients,
                        match_type="synonym",
                    )

        # 5. Unambiguous token-order swap ("bell pepper" <-> "pepper bell")
        for variant in (stripped, _singularize_phrase(stripped)):
            tokens = variant.split()
            if 2 <= len(tokens) <= 3:
                sorted_key = " ".join(sorted(tokens))
                eids = self._sorted_token_index.get(sorted_key, [])
                if len(eids) == 1:
                    rec = self._by_id.get(eids[0])
                    if rec:
                        return NormalizedIngredientMatch(
                            original_name=raw_name,
                            normalized_query=base,
                            entity_id=rec.entity_id,
                            canonical_name=rec.canonical_name,
                            is_compound=rec.is_compound,
                            constituent_ingredients=rec.constituent_ingredients,
                            match_type="token_order",
                        )

        return None

    async def normalize_ingredients(
        self,
        ingredients: list[ConfirmedIngredientInput],
    ) -> NormalizationReport:
        """Normalize user ingredients, returning both matched records and unmatched names."""
        await self.ensure_loaded()
        unresolved = [
            item.name for item in ingredients if self.resolve_name(item.name) is None
        ]
        if unresolved:
            await self._lookup_unmatched_aliases(unresolved)

        matched: list[NormalizedIngredientMatch] = []
        unmatched: list[str] = []

        for item in ingredients:
            match = self.resolve_name(item.name)
            if match is None:
                unmatched.append(item.name)
            else:
                matched.append(match)

        return NormalizationReport(matched=matched, unmatched=unmatched)

    async def resolve_excluded_entity_ids(self, exclusions: list[str]) -> list[int]:
        """Resolve declared allergy/exclusion labels to CulinaryDB entity IDs for DB filtering."""
        if not exclusions:
            return []
        await self.ensure_loaded()
        if not self._by_id:
            return []

        excluded_ids: set[int] = set()
        expanded_terms = expand_allergen_terms(exclusions)
        term_patterns: list[tuple[str, re.Pattern[str]]] = []

        for raw_term in exclusions:
            direct = self.resolve_name(raw_term)
            if direct is not None:
                excluded_ids.add(direct.entity_id)

        for _, syn in expanded_terms:
            norm_syn = normalize_ingredient_text(syn)
            if not norm_syn:
                continue
            direct_syn = self.resolve_name(norm_syn)
            if direct_syn is not None:
                excluded_ids.add(direct_syn.entity_id)
            term_patterns.append((norm_syn, re.compile(rf"\b{re.escape(norm_syn)}\b")))

        # Also exclude ingredients whose canonical name, synonyms, or compound constituents
        # contain any expanded allergen or exclusion term as a whole token/phrase.
        for rec in self._by_id.values():
            for _, pattern in term_patterns:
                if (
                    pattern.search(rec.normalized_name)
                    or any(pattern.search(syn) for syn in rec.synonyms)
                    or any(pattern.search(const) for const in rec.constituent_ingredients)
                ):
                    excluded_ids.add(rec.entity_id)
                    break

        return sorted(excluded_ids)

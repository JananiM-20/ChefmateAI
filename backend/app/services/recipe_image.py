import asyncio
import logging
import re
from dataclasses import dataclass
from urllib.parse import unquote

import httpx

from app.core.config import Settings
from app.schemas.recipe import GeneratedRecipeOutput

logger = logging.getLogger(__name__)

PEXELS_SEARCH_URL = "https://api.pexels.com/v1/search"
THEMEALDB_SEARCH_URL = "https://www.themealdb.com/api/json/v1/1/search.php"
THEMEALDB_FILTER_URL = "https://www.themealdb.com/api/json/v1/1/filter.php"
OPENVERSE_IMAGES_URL = "https://api.openverse.org/v1/images/"
WIKIPEDIA_API_URL = "https://en.wikipedia.org/w/api.php"
WIKIMEDIA_COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php"

CHEFORA_USER_AGENT = "ChefmateAI-Chefora/0.1 (https://chefmate-ai-tawny.vercel.app)"

STOPWORDS = {
    "a",
    "an",
    "and",
    "best",
    "classic",
    "cozy",
    "dish",
    "easy",
    "for",
    "fresh",
    "from",
    "glazed",
    "healthy",
    "homemade",
    "in",
    "inspired",
    "italian",
    "of",
    "on",
    "or",
    "quick",
    "recipe",
    "roasted",
    "rustic",
    "simple",
    "skillet",
    "spiced",
    "style",
    "the",
    "to",
    "warm",
    "weeknight",
    "with",
}

PROTEIN_CONFLICT_TOKENS = {
    "bacon",
    "beef",
    "chicken",
    "chorizo",
    "cod",
    "crab",
    "duck",
    "fish",
    "ham",
    "lamb",
    "lobster",
    "meat",
    "mutton",
    "pepperoni",
    "pork",
    "prawn",
    "prawns",
    "salmon",
    "sausage",
    "seafood",
    "shrimp",
    "steak",
    "tuna",
    "turkey",
}

NON_FOOD_WIKI_TERMS = {
    "album",
    "band",
    "character",
    "city",
    "company",
    "county",
    "film",
    "footballer",
    "genus",
    "mountain",
    "novel",
    "person",
    "politician",
    "river",
    "song",
    "species",
    "village",
}

FOOD_WIKI_HINT_TERMS = {
    "baked",
    "bowl",
    "bread",
    "breakfast",
    "cake",
    "casserole",
    "cuisine",
    "curry",
    "dessert",
    "dish",
    "egg",
    "food",
    "frittata",
    "galette",
    "noodle",
    "noodles",
    "omelette",
    "pancake",
    "pancakes",
    "pasta",
    "pastry",
    "pie",
    "pizza",
    "rice",
    "roasted",
    "salad",
    "sandwich",
    "sauce",
    "soup",
    "stew",
    "stir",
    "taco",
    "tart",
    "toast",
}

BAD_IMAGE_SUBSTRINGS = (
    ".svg",
    ".tif",
    ".tiff",
    ".gif",
    "commons-logo",
    "flag_of",
    "icon",
    "logo",
    "map_of",
    "no_image",
    "placeholder",
)

MIN_RELEVANCE_SCORE = 0.42


@dataclass(frozen=True)
class ImageCandidate:
    url: str
    score: float
    source: str


def _tokenize(text: str, filter_stopwords: bool = True) -> list[str]:
    words = re.findall(r"[a-z]+", text.lower())
    if not filter_stopwords:
        return [w for w in words if len(w) > 1]
    return [w for w in words if len(w) > 1 and w not in STOPWORDS]


def _ordered_unique(tokens: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for token in tokens:
        if token not in seen:
            seen.add(token)
            result.append(token)
    return result


def _normalize_token_set(tokens: list[str]) -> set[str]:
    normalized: set[str] = set()
    for token in tokens:
        normalized.add(token)
        if len(token) > 4 and token.endswith("ies"):
            normalized.add(f"{token[:-3]}y")
        elif len(token) > 3 and token.endswith("s") and not token.endswith("ss"):
            normalized.add(token[:-1])
    return normalized


def _is_valid_food_image_url(url: str | None) -> bool:
    if not url or not isinstance(url, str):
        return False
    cleaned = url.strip()
    if not cleaned.startswith("https://") or len(cleaned) > 1000:
        return False
    lowered = cleaned.split("?")[0].lower()
    if any(bad in lowered for bad in BAD_IMAGE_SUBSTRINGS):
        return False
    if "images.pexels.com/" in lowered:
        return True
    return lowered.endswith((".jpg", ".jpeg", ".png", ".webp"))


def _url_filename_tokens(url: str) -> set[str]:
    filename = unquote(url.split("?")[0].rsplit("/", 1)[-1])
    return _normalize_token_set(_tokenize(filename, filter_stopwords=False))


def _build_queries(recipe: GeneratedRecipeOutput) -> list[str]:
    title_tokens = _ordered_unique(_tokenize(recipe.title))
    ingredient_tokens = _ordered_unique(
        _tokenize(" ".join(item.name for item in recipe.ingredients[:3]))
    )
    candidates: list[str] = []

    if title_tokens:
        candidates.append(" ".join(title_tokens[:5]))
        if len(title_tokens) > 2:
            candidates.append(" ".join(title_tokens[-2:]))
        if ingredient_tokens:
            tail = title_tokens[-1]
            lead_ing = ingredient_tokens[0]
            if lead_ing != tail:
                candidates.append(f"{lead_ing} {tail}")
                if len(ingredient_tokens) > 1 and ingredient_tokens[1] not in (lead_ing, tail):
                    candidates.append(f"{lead_ing} {ingredient_tokens[1]} {tail}")
    elif ingredient_tokens:
        candidates.append(" ".join(ingredient_tokens[:2]))

    return _ordered_unique([q.strip() for q in candidates if q.strip()])[:4]


def _score_candidate(
    recipe_title_tokens: set[str],
    recipe_all_tokens: set[str],
    candidate_title: str,
    candidate_extra: str = "",
    candidate_url: str = "",
) -> float:
    candidate_tokens = _normalize_token_set(
        _tokenize(f"{candidate_title} {candidate_extra}")
    )
    url_tokens = _url_filename_tokens(candidate_url) if candidate_url else set()
    guard_tokens = candidate_tokens | url_tokens

    if not candidate_tokens or not recipe_title_tokens:
        return 0.0

    # Reject meat/seafood imagery when the recipe does not include those proteins.
    for protein in PROTEIN_CONFLICT_TOKENS:
        if protein in guard_tokens and protein not in recipe_all_tokens:
            return 0.0

    title_matches = recipe_title_tokens & candidate_tokens
    if not title_matches:
        return 0.0

    title_ratio = len(title_matches) / len(recipe_title_tokens)
    all_matches = recipe_all_tokens & candidate_tokens
    ing_bonus = min(0.25, 0.08 * max(0, len(all_matches) - len(title_matches)))

    # Penalize overly broad single-word matches when the recipe title has >= 3 concepts.
    if len(recipe_title_tokens) >= 3 and len(title_matches) == 1 and len(all_matches) < 2:
        return 0.30

    return round(min(1.0, title_ratio + ing_bonus), 4)


class RecipeImageService:
    """Finds genuinely matching dish photography for generated recipes using free sources."""

    def __init__(
        self,
        settings: Settings | None = None,
        http_client: httpx.AsyncClient | None = None,
        timeout_seconds: float = 4.5,
        total_timeout_seconds: float = 6.0,
    ) -> None:
        self._settings = settings
        self._external_client = http_client is not None
        self._http_client = http_client
        self._client_loop: asyncio.AbstractEventLoop | None = None
        self._timeout = timeout_seconds
        self._total_timeout = total_timeout_seconds

    def _get_client(self) -> httpx.AsyncClient:
        current_loop = asyncio.get_running_loop()
        if (
            self._http_client is not None
            and not self._http_client.is_closed
            and (self._external_client or self._client_loop is current_loop)
        ):
            return self._http_client

        self._http_client = httpx.AsyncClient(
            timeout=self._timeout,
            headers={"User-Agent": CHEFORA_USER_AGENT},
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
            follow_redirects=True,
        )
        self._client_loop = current_loop
        self._external_client = False
        return self._http_client

    async def aclose(self) -> None:
        """Close the internally managed HTTP client if bound to the active loop."""
        if self._external_client or self._http_client is None or self._http_client.is_closed:
            return
        try:
            current_loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        if self._client_loop is current_loop:
            await self._http_client.aclose()
            self._http_client = None
            self._client_loop = None

    async def find_recipe_image(
        self,
        recipe: GeneratedRecipeOutput,
        excluded_urls: set[str] | None = None,
    ) -> str | None:
        """Return a matching dish photo HTTPS URL, or None if no reliable match is found."""
        blocked = excluded_urls or set()
        queries = _build_queries(recipe)
        if not queries:
            return None

        title_tokens = _normalize_token_set(_tokenize(recipe.title))
        ing_tokens = _normalize_token_set(
            _tokenize(" ".join(item.name for item in recipe.ingredients[:6]))
        )
        recipe_all_tokens = title_tokens | ing_tokens

        try:
            client = self._get_client()
            search_coro = self._search_all_sources(
                client,
                queries,
                recipe,
                title_tokens,
                recipe_all_tokens,
                blocked,
            )
            if self._total_timeout > 0:
                return await asyncio.wait_for(search_coro, timeout=self._total_timeout)
            return await search_coro
        except TimeoutError:
            logger.info("Recipe image lookup timed out cleanly for %s", recipe.title)
            return None
        except Exception as exc:  # noqa: BLE001 - image lookup must never break generation
            logger.warning("Recipe image lookup failed safely: %s", exc)
            return None

    async def _search_all_sources(
        self,
        client: httpx.AsyncClient,
        queries: list[str],
        recipe: GeneratedRecipeOutput,
        title_tokens: set[str],
        recipe_all_tokens: set[str],
        blocked_urls: set[str],
    ) -> str | None:
        # 1. Optional Pexels API (high-resolution curated food photography if key configured)
        if self._settings and self._settings.pexels_api_key:
            pexels_pick = await self._search_pexels(
                client,
                self._settings.pexels_api_key,
                queries[0],
                title_tokens,
                recipe_all_tokens,
                blocked_urls,
            )
            if pexels_pick is not None:
                return pexels_pick.url

        # 2. TheMealDB (free, keyless real dish photos with recipe titles + ingredients)
        mealdb_best: ImageCandidate | None = None
        for query in queries[:2]:
            candidate = await self._search_mealdb(
                client, query, title_tokens, recipe_all_tokens, blocked_urls
            )
            if candidate is not None and (
                mealdb_best is None or candidate.score > mealdb_best.score
            ):
                mealdb_best = candidate
            if mealdb_best and mealdb_best.score >= 0.75:
                break

        if mealdb_best is None or mealdb_best.score < MIN_RELEVANCE_SCORE:
            filter_pick = await self._filter_mealdb_by_ingredient(
                client, recipe, title_tokens, recipe_all_tokens, blocked_urls
            )
            if filter_pick is not None and (
                mealdb_best is None or filter_pick.score > mealdb_best.score
            ):
                mealdb_best = filter_pick

        if mealdb_best is not None and mealdb_best.score >= MIN_RELEVANCE_SCORE:
            return mealdb_best.url

        # 3. Openverse (free, keyless CC food photography with descriptive titles)
        openverse_best: ImageCandidate | None = None
        for query in queries[1:3] or queries[:1]:
            candidate = await self._search_openverse(
                client, query, title_tokens, recipe_all_tokens, blocked_urls
            )
            if candidate is not None and (
                openverse_best is None or candidate.score > openverse_best.score
            ):
                openverse_best = candidate
            if openverse_best and openverse_best.score >= 0.6:
                break

        if openverse_best is not None and openverse_best.score >= MIN_RELEVANCE_SCORE:
            return openverse_best.url

        # 4. Wikipedia dish thumbnails & Wikimedia Commons (free, keyless fallback)
        wiki_best: ImageCandidate | None = None
        for query in queries[:2]:
            candidate = await self._search_wikipedia(
                client, query, title_tokens, recipe_all_tokens, blocked_urls
            )
            if candidate is not None and (
                wiki_best is None or candidate.score > wiki_best.score
            ):
                wiki_best = candidate
            if wiki_best and wiki_best.score >= 0.7:
                break

        if wiki_best is not None and wiki_best.score >= MIN_RELEVANCE_SCORE:
            return wiki_best.url

        for query in queries[1:3] or queries[:1]:
            commons_best = await self._search_wikimedia_commons(
                client, query, title_tokens, recipe_all_tokens, blocked_urls
            )
            if commons_best is not None and commons_best.score >= MIN_RELEVANCE_SCORE:
                return commons_best.url

        return None

    async def _search_pexels(
        self,
        client: httpx.AsyncClient,
        api_key: str,
        query: str,
        title_tokens: set[str],
        recipe_all_tokens: set[str],
        blocked_urls: set[str],
    ) -> ImageCandidate | None:
        try:
            response = await client.get(
                PEXELS_SEARCH_URL,
                params={
                    "query": f"{query} food dish",
                    "per_page": 6,
                    "orientation": "landscape",
                },
                headers={"Authorization": api_key},
            )
            response.raise_for_status()
            photos = response.json().get("photos") or []
        except (httpx.HTTPError, ValueError):
            return None

        best: ImageCandidate | None = None
        for photo in photos:
            if not isinstance(photo, dict):
                continue
            src = photo.get("src") or {}
            url = src.get("large") or src.get("medium")
            if not _is_valid_food_image_url(url) or url in blocked_urls:
                continue
            alt = str(photo.get("alt") or "")
            score = _score_candidate(
                title_tokens, recipe_all_tokens, alt, candidate_url=url
            )
            if score >= MIN_RELEVANCE_SCORE and (best is None or score > best.score):
                best = ImageCandidate(url=url, score=score, source="pexels")
        return best

    async def _search_mealdb(
        self,
        client: httpx.AsyncClient,
        query: str,
        title_tokens: set[str],
        recipe_all_tokens: set[str],
        blocked_urls: set[str],
    ) -> ImageCandidate | None:
        try:
            response = await client.get(THEMEALDB_SEARCH_URL, params={"s": query})
            response.raise_for_status()
            meals = response.json().get("meals") or []
        except (httpx.HTTPError, ValueError):
            return None

        best: ImageCandidate | None = None
        for meal in meals:
            if not isinstance(meal, dict):
                continue
            url = meal.get("strMealThumb")
            if not _is_valid_food_image_url(url) or url in blocked_urls:
                continue
            meal_title = str(meal.get("strMeal") or "")
            meal_ings = " ".join(
                str(meal.get(f"strIngredient{idx}") or "") for idx in range(1, 9)
            )
            score = _score_candidate(
                title_tokens,
                recipe_all_tokens,
                meal_title,
                candidate_extra=meal_ings,
                candidate_url=url,
            )
            if best is None or score > best.score:
                best = ImageCandidate(url=url, score=score, source="themealdb")
        return best

    async def _filter_mealdb_by_ingredient(
        self,
        client: httpx.AsyncClient,
        recipe: GeneratedRecipeOutput,
        title_tokens: set[str],
        recipe_all_tokens: set[str],
        blocked_urls: set[str],
    ) -> ImageCandidate | None:
        if not recipe.ingredients:
            return None
        primary = "_".join(_tokenize(recipe.ingredients[0].name)[:2])
        if not primary:
            return None
        try:
            response = await client.get(THEMEALDB_FILTER_URL, params={"i": primary})
            response.raise_for_status()
            meals = response.json().get("meals") or []
        except (httpx.HTTPError, ValueError):
            return None

        best: ImageCandidate | None = None
        for meal in meals[:12]:
            if not isinstance(meal, dict):
                continue
            url = meal.get("strMealThumb")
            if not _is_valid_food_image_url(url) or url in blocked_urls:
                continue
            meal_title = str(meal.get("strMeal") or "")
            score = _score_candidate(
                title_tokens, recipe_all_tokens, meal_title, candidate_url=url
            )
            if best is None or score > best.score:
                best = ImageCandidate(url=url, score=score, source="themealdb_filter")
        return best

    async def _search_openverse(
        self,
        client: httpx.AsyncClient,
        query: str,
        title_tokens: set[str],
        recipe_all_tokens: set[str],
        blocked_urls: set[str],
    ) -> ImageCandidate | None:
        try:
            response = await client.get(
                OPENVERSE_IMAGES_URL,
                params={"q": query, "page_size": 8, "extension": "jpg"},
            )
            response.raise_for_status()
            results = response.json().get("results") or []
        except (httpx.HTTPError, ValueError):
            return None

        best: ImageCandidate | None = None
        for item in results:
            if not isinstance(item, dict):
                continue
            url = item.get("url")
            if not _is_valid_food_image_url(url) or url in blocked_urls:
                continue
            title = str(item.get("title") or "")
            raw_tags = item.get("tags") or []
            tags_text = " ".join(
                str(tag.get("name") or "") for tag in raw_tags if isinstance(tag, dict)
            )
            score = _score_candidate(
                title_tokens,
                recipe_all_tokens,
                title,
                candidate_extra=tags_text,
                candidate_url=url,
            )
            if best is None or score > best.score:
                best = ImageCandidate(url=url, score=score, source="openverse")
        return best

    async def _search_wikipedia(
        self,
        client: httpx.AsyncClient,
        query: str,
        title_tokens: set[str],
        recipe_all_tokens: set[str],
        blocked_urls: set[str],
    ) -> ImageCandidate | None:
        try:
            response = await client.get(
                WIKIPEDIA_API_URL,
                params={
                    "action": "query",
                    "format": "json",
                    "generator": "search",
                    "gsrsearch": query,
                    "gsrlimit": 5,
                    "prop": "pageimages|description",
                    "piprop": "thumbnail",
                    "pithumbsize": 900,
                },
            )
            response.raise_for_status()
            pages = (response.json().get("query") or {}).get("pages") or {}
        except (httpx.HTTPError, ValueError):
            return None

        best: ImageCandidate | None = None
        for page in pages.values():
            if not isinstance(page, dict):
                continue
            thumb = (page.get("thumbnail") or {}).get("source")
            if not _is_valid_food_image_url(thumb) or thumb in blocked_urls:
                continue

            page_title = str(page.get("title") or "")
            desc = str(page.get("description") or "").lower()
            if any(bad in desc for bad in NON_FOOD_WIKI_TERMS):
                continue

            combined_tokens = _normalize_token_set(_tokenize(f"{page_title} {desc}"))
            has_food_hint = bool(combined_tokens & FOOD_WIKI_HINT_TERMS)
            score = _score_candidate(
                title_tokens,
                recipe_all_tokens,
                page_title,
                desc,
                candidate_url=thumb,
            )
            if not has_food_hint and score < 0.7:
                continue

            if best is None or score > best.score:
                best = ImageCandidate(url=thumb, score=score, source="wikipedia")
        return best

    async def _search_wikimedia_commons(
        self,
        client: httpx.AsyncClient,
        query: str,
        title_tokens: set[str],
        recipe_all_tokens: set[str],
        blocked_urls: set[str],
    ) -> ImageCandidate | None:
        try:
            response = await client.get(
                WIKIMEDIA_COMMONS_API_URL,
                params={
                    "action": "query",
                    "format": "json",
                    "generator": "search",
                    "gsrnamespace": 6,
                    "gsrsearch": query,
                    "gsrlimit": 6,
                    "prop": "imageinfo",
                    "iiprop": "url|mime",
                    "iiurlwidth": 900,
                },
            )
            response.raise_for_status()
            pages = (response.json().get("query") or {}).get("pages") or {}
        except (httpx.HTTPError, ValueError):
            return None

        best: ImageCandidate | None = None
        for page in pages.values():
            if not isinstance(page, dict):
                continue
            info_list = page.get("imageinfo") or []
            if not info_list or not isinstance(info_list[0], dict):
                continue
            url = info_list[0].get("thumburl") or info_list[0].get("url")
            if not _is_valid_food_image_url(url) or url in blocked_urls:
                continue

            file_title = str(page.get("title") or "").removeprefix("File:").replace("_", " ")
            score = _score_candidate(
                title_tokens, recipe_all_tokens, file_title, candidate_url=url
            )
            if best is None or score > best.score:
                best = ImageCandidate(url=url, score=score, source="wikimedia_commons")
        return best

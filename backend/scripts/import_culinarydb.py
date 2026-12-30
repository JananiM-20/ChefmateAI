"""CLI importer for loading the CulinaryDB CSV dataset into Supabase PostgreSQL.

Usage:
  python scripts/import_culinarydb.py --zip path/to/CulinaryDB.zip --dry-run
  python scripts/import_culinarydb.py --zip path/to/CulinaryDB.zip
  python scripts/import_culinarydb.py --dir path/to/extracted_csvs
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import io
import logging
import sys
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import Settings, get_settings  # noqa: E402
from app.db.supabase_rest import SupabaseRestClient  # noqa: E402
from app.services.ingredient_normalizer import (  # noqa: E402
    normalize_ingredient_text,
    split_culinarydb_list,
)

logger = logging.getLogger("import_culinarydb")

RECIPE_FILE = "01_Recipe_Details.csv"
INGREDIENTS_FILE = "02_Ingredients.csv"
COMPOUND_FILE = "03_Compound_Ingredients.csv"
RECIPE_INGREDIENTS_FILE = "04_Recipe-Ingredients_Aliases.csv"

REQUIRED_COLUMNS: dict[str, set[str]] = {
    RECIPE_FILE: {"Recipe ID", "Title", "Source", "Cuisine"},
    INGREDIENTS_FILE: {"Aliased Ingredient Name", "Ingredient Synonyms", "Entity ID", "Category"},
    COMPOUND_FILE: {
        "Compound Ingredient Name",
        "Compound Ingredient Synonyms",
        "entity_id",
        "Contituent Ingredients",
        "Category",
    },
    RECIPE_INGREDIENTS_FILE: {
        "Recipe ID",
        "Original Ingredient Name",
        "Aliased Ingredient Name",
        "Entity ID",
    },
}


@dataclass
class TableImportStats:
    """Per-table validation and persistence statistics."""

    parsed: int = 0
    inserted: int = 0
    updated: int = 0
    skipped: int = 0
    invalid: int = 0


@dataclass
class CulinaryDbParsedData:
    """Validated, normalized, deduplicated CulinaryDB records ready for batch upsert."""

    ingredients: list[dict[str, Any]] = field(default_factory=list)
    aliases: list[dict[str, Any]] = field(default_factory=list)
    recipes: list[dict[str, Any]] = field(default_factory=list)
    recipe_ingredients: list[dict[str, Any]] = field(default_factory=list)
    stats: dict[str, TableImportStats] = field(
        default_factory=lambda: {
            "culinarydb_ingredients": TableImportStats(),
            "culinarydb_ingredient_aliases": TableImportStats(),
            "culinarydb_recipes": TableImportStats(),
            "culinarydb_recipe_ingredients": TableImportStats(),
        }
    )


def _open_csv_rows(source_path: Path, filename: str) -> list[dict[str, str]]:
    if source_path.is_file() and source_path.suffix.lower() == ".zip":
        with zipfile.ZipFile(source_path) as zf:
            matching = [name for name in zf.namelist() if Path(name).name == filename]
            if not matching:
                raise FileNotFoundError(f"Missing {filename} inside archive {source_path}")
            text = zf.read(matching[0]).decode("utf-8-sig", errors="replace")
    elif source_path.is_dir():
        csv_path = source_path / filename
        if not csv_path.exists():
            raise FileNotFoundError(f"Missing {csv_path}")
        text = csv_path.read_text(encoding="utf-8-sig", errors="replace")
    else:
        raise FileNotFoundError(f"Dataset source must be a .zip file or directory: {source_path}")

    reader = csv.DictReader(io.StringIO(text))
    actual_cols = set(reader.fieldnames or [])
    missing_cols = REQUIRED_COLUMNS[filename] - actual_cols
    if missing_cols:
        raise ValueError(
            f"{filename} is missing required column(s): {', '.join(sorted(missing_cols))}"
        )
    return list(reader)


def _parse_int(raw: str | None) -> int | None:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned.isdigit():
        return None
    return int(cleaned)


def load_and_prepare_culinarydb(source_path: Path) -> CulinaryDbParsedData:
    """Read all 4 CulinaryDB CSVs, validate schemas/foreign keys, normalize, and deduplicate."""
    parsed = CulinaryDbParsedData()
    ing_stats = parsed.stats["culinarydb_ingredients"]
    alias_stats = parsed.stats["culinarydb_ingredient_aliases"]
    recipe_stats = parsed.stats["culinarydb_recipes"]
    link_stats = parsed.stats["culinarydb_recipe_ingredients"]

    ingredients_by_id: dict[int, dict[str, Any]] = {}
    alias_map: dict[tuple[str, int], dict[str, Any]] = {}

    def register_alias(raw_alias: str, entity_id: int, source: str) -> None:
        norm = normalize_ingredient_text(raw_alias)
        if not norm:
            return
        key = (norm, entity_id)
        if key in alias_map:
            return
        alias_map[key] = {
            "normalized_alias": norm,
            "entity_id": entity_id,
            "sample_raw_alias": " ".join(raw_alias.strip().split())[:160],
            "alias_source": source,
        }

    # 1. Load 02_Ingredients.csv
    for row in _open_csv_rows(source_path, INGREDIENTS_FILE):
        ing_stats.parsed += 1
        entity_id = _parse_int(row.get("Entity ID"))
        canonical = " ".join((row.get("Aliased Ingredient Name") or "").strip().split())
        if entity_id is None or not canonical:
            ing_stats.invalid += 1
            continue

        synonyms = split_culinarydb_list(row.get("Ingredient Synonyms") or "", ";")
        ingredients_by_id[entity_id] = {
            "entity_id": entity_id,
            "canonical_name": canonical,
            "normalized_name": normalize_ingredient_text(canonical),
            "category": (row.get("Category") or "").strip() or None,
            "is_compound": False,
            "synonyms": synonyms,
            "constituent_ingredients": [],
        }
        register_alias(canonical, entity_id, "canonical")
        for syn in synonyms:
            register_alias(syn, entity_id, "synonym")

    # 2. Load 03_Compound_Ingredients.csv (entity_id lowercase + typo 'Contituent Ingredients')
    for row in _open_csv_rows(source_path, COMPOUND_FILE):
        ing_stats.parsed += 1
        entity_id = _parse_int(row.get("entity_id"))
        canonical = " ".join((row.get("Compound Ingredient Name") or "").strip().split())
        if entity_id is None or not canonical or entity_id in ingredients_by_id:
            ing_stats.invalid += 1
            continue

        synonyms = split_culinarydb_list(row.get("Compound Ingredient Synonyms") or "", ";")
        constituents = split_culinarydb_list(row.get("Contituent Ingredients") or "", ",")
        ingredients_by_id[entity_id] = {
            "entity_id": entity_id,
            "canonical_name": canonical,
            "normalized_name": normalize_ingredient_text(canonical),
            "category": (row.get("Category") or "").strip() or None,
            "is_compound": True,
            "synonyms": synonyms,
            "constituent_ingredients": constituents,
        }
        register_alias(canonical, entity_id, "canonical")
        for syn in synonyms:
            register_alias(syn, entity_id, "synonym")

    # 3. Load 01_Recipe_Details.csv
    recipes_by_id: dict[int, dict[str, Any]] = {}
    for row in _open_csv_rows(source_path, RECIPE_FILE):
        recipe_stats.parsed += 1
        recipe_id = _parse_int(row.get("Recipe ID"))
        title = " ".join((row.get("Title") or "").strip().split())
        if recipe_id is None or not title:
            recipe_stats.invalid += 1
            continue
        if recipe_id in recipes_by_id:
            recipe_stats.skipped += 1
            continue

        cuisine = " ".join((row.get("Cuisine") or "").strip().split()) or None
        source = " ".join((row.get("Source") or "").strip().split()) or None
        recipes_by_id[recipe_id] = {
            "recipe_id": recipe_id,
            "title": title,
            "source": source,
            "cuisine": cuisine,
            "cuisine_normalized": cuisine.lower() if cuisine else None,
            "ingredient_count": 0,
        }

    # 4. Load & deduplicate 04_Recipe-Ingredients_Aliases.csv
    links_by_pair: dict[tuple[int, int], dict[str, Any]] = {}
    seen_orig_by_pair: dict[tuple[int, int], set[str]] = {}
    recipe_ingredient_counts: dict[int, int] = {}

    for row in _open_csv_rows(source_path, RECIPE_INGREDIENTS_FILE):
        link_stats.parsed += 1
        recipe_id = _parse_int(row.get("Recipe ID"))
        entity_id = _parse_int(row.get("Entity ID"))
        orig_name = " ".join((row.get("Original Ingredient Name") or "").strip().split())
        aliased_name = " ".join((row.get("Aliased Ingredient Name") or "").strip().split())

        if (
            recipe_id is None
            or entity_id is None
            or recipe_id not in recipes_by_id
            or entity_id not in ingredients_by_id
        ):
            link_stats.invalid += 1
            continue

        if orig_name:
            register_alias(orig_name, entity_id, "recipe_alias")
        if aliased_name:
            register_alias(aliased_name, entity_id, "recipe_alias")

        pair = (recipe_id, entity_id)
        if pair in links_by_pair:
            link_stats.skipped += 1
            if orig_name and orig_name not in seen_orig_by_pair[pair]:
                seen_orig_by_pair[pair].add(orig_name)
                links_by_pair[pair]["original_names"].append(orig_name)
            continue

        seen_orig_by_pair[pair] = {orig_name} if orig_name else set()
        links_by_pair[pair] = {
            "recipe_id": recipe_id,
            "entity_id": entity_id,
            "original_names": [orig_name] if orig_name else [],
            "aliased_name": aliased_name or None,
        }
        recipe_ingredient_counts[recipe_id] = recipe_ingredient_counts.get(recipe_id, 0) + 1

    for recipe_id, count in recipe_ingredient_counts.items():
        recipes_by_id[recipe_id]["ingredient_count"] = count

    parsed.ingredients = [ingredients_by_id[k] for k in sorted(ingredients_by_id)]
    parsed.aliases = list(alias_map.values())
    alias_stats.parsed = len(parsed.aliases)
    parsed.recipes = [recipes_by_id[k] for k in sorted(recipes_by_id)]
    parsed.recipe_ingredients = list(links_by_pair.values())
    return parsed


async def _with_retry(coro_factory: Any, context: str, attempts: int = 4) -> Any:
    for attempt in range(1, attempts + 1):
        try:
            return await coro_factory()
        except httpx.HTTPError as exc:
            if attempt == attempts:
                raise
            delay = 1.0 * (2 ** (attempt - 1))
            logger.warning(
                "Transient HTTP error on %s (attempt %d/%d): %s; retrying in %.1fs",
                context,
                attempt,
                attempts,
                type(exc).__name__,
                delay,
            )
            await asyncio.sleep(delay)


async def _upsert_batches(
    client: SupabaseRestClient,
    table: str,
    rows: list[dict[str, Any]],
    on_conflict: str,
    pk_column: str | None,
    batch_size: int,
    stats: TableImportStats,
    dry_run: bool,
) -> None:
    if dry_run:
        stats.inserted = len(rows)
        return

    total_batches = (len(rows) + batch_size - 1) // batch_size
    for batch_idx, start in enumerate(range(0, len(rows), batch_size), start=1):
        chunk = rows[start : start + batch_size]
        existing_count = 0
        if pk_column is not None:
            keys = [row[pk_column] for row in chunk]
            existing_rows = await _with_retry(
                lambda k=keys: client.select_in_admin(table, pk_column, k, select=pk_column),
                context=f"{table}:select_in:{batch_idx}",
            )
            existing_count = len(existing_rows)

        await _with_retry(
            lambda c=chunk: client.upsert_batch_admin(table, c, on_conflict=on_conflict),
            context=f"{table}:upsert:{batch_idx}",
        )
        stats.updated += existing_count
        stats.inserted += max(len(chunk) - existing_count, 0)
        if batch_idx == total_batches or batch_idx % 25 == 0:
            logger.info(
                "%s: processed %d/%d rows (batch %d/%d)",
                table,
                min(start + len(chunk), len(rows)),
                len(rows),
                batch_idx,
                total_batches,
            )


async def import_culinarydb(
    source_path: Path,
    settings: Settings | None = None,
    client: SupabaseRestClient | None = None,
    batch_size: int = 1000,
    dry_run: bool = False,
) -> CulinaryDbParsedData:
    """Validate, normalize, and import CulinaryDB in idempotent batches."""
    parsed = load_and_prepare_culinarydb(source_path)

    if not dry_run:
        resolved_settings = settings or get_settings()
        if not resolved_settings.supabase_url or not resolved_settings.supabase_service_role_key:
            raise RuntimeError(
                "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in backend/.env "
                "for live CulinaryDB import."
            )
        active_client = client or SupabaseRestClient(resolved_settings)
    else:
        active_client = client  # type: ignore[assignment]

    await _upsert_batches(
        active_client,
        "culinarydb_ingredients",
        parsed.ingredients,
        on_conflict="entity_id",
        pk_column="entity_id",
        batch_size=min(batch_size, 500),
        stats=parsed.stats["culinarydb_ingredients"],
        dry_run=dry_run,
    )
    await _upsert_batches(
        active_client,
        "culinarydb_ingredient_aliases",
        parsed.aliases,
        on_conflict="normalized_alias,entity_id",
        pk_column=None,
        batch_size=min(batch_size, 1000),
        stats=parsed.stats["culinarydb_ingredient_aliases"],
        dry_run=dry_run,
    )
    await _upsert_batches(
        active_client,
        "culinarydb_recipes",
        parsed.recipes,
        on_conflict="recipe_id",
        pk_column="recipe_id",
        batch_size=batch_size,
        stats=parsed.stats["culinarydb_recipes"],
        dry_run=dry_run,
    )
    await _upsert_batches(
        active_client,
        "culinarydb_recipe_ingredients",
        parsed.recipe_ingredients,
        on_conflict="recipe_id,entity_id",
        pk_column=None,
        batch_size=batch_size,
        stats=parsed.stats["culinarydb_recipe_ingredients"],
        dry_run=dry_run,
    )
    return parsed


def _build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Import CulinaryDB CSVs into Supabase reference tables in batches."
    )
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--zip", type=Path, help="Path to CulinaryDB.zip archive.")
    group.add_argument("--dir", type=Path, help="Directory containing the 4 CulinaryDB CSV files.")
    parser.add_argument(
        "--batch-size",
        type=int,
        default=1000,
        help="Rows per Supabase upsert request (default: 1000).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Parse, validate, normalize, and print statistics without writing to Supabase.",
    )
    return parser


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    args = _build_arg_parser().parse_args()
    source_path: Path = args.zip or args.dir
    batch_size = max(50, min(args.batch_size, 5000))

    result = asyncio.run(
        import_culinarydb(
            source_path=source_path,
            batch_size=batch_size,
            dry_run=args.dry_run,
        )
    )
    mode = "DRY RUN" if args.dry_run else "LIVE IMPORT"
    print(f"CulinaryDB {mode} summary:")
    for table, stat in result.stats.items():
        print(
            f"  {table}: parsed={stat.parsed}, inserted={stat.inserted}, "
            f"updated={stat.updated}, skipped_duplicates={stat.skipped}, invalid={stat.invalid}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

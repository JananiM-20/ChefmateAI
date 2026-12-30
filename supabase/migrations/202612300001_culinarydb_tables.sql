-- Chefora (ChefMate.AI) - Additive CulinaryDB Reference Schema & Retrieval RPC
-- Preserves all existing tables, RLS policies, user data, and storage configuration.
-- CulinaryDB dataset attribution: CC BY-NC-SA 3.0 (non-commercial research/academic licence).

-- 1. CulinaryDB canonical & compound ingredients (02_Ingredients.csv + 03_Compound_Ingredients.csv)
CREATE TABLE IF NOT EXISTS public.culinarydb_ingredients (
  entity_id integer PRIMARY KEY,
  canonical_name text NOT NULL,
  normalized_name text NOT NULL,
  category text,
  is_compound boolean NOT NULL DEFAULT false,
  synonyms text[] NOT NULL DEFAULT '{}',
  constituent_ingredients text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_culinarydb_ingredients_normalized_name
  ON public.culinarydb_ingredients (normalized_name);

-- 2. Normalized alias lookup mapping synonyms & raw recipe aliases to entity_id
CREATE TABLE IF NOT EXISTS public.culinarydb_ingredient_aliases (
  normalized_alias text NOT NULL,
  entity_id integer NOT NULL REFERENCES public.culinarydb_ingredients(entity_id) ON DELETE CASCADE,
  sample_raw_alias text,
  alias_source text NOT NULL
    CHECK (alias_source IN ('canonical', 'synonym', 'recipe_alias', 'compound_constituent')),
  PRIMARY KEY (normalized_alias, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_culinarydb_aliases_entity_id
  ON public.culinarydb_ingredient_aliases (entity_id);

-- 3. CulinaryDB recipe metadata (01_Recipe_Details.csv)
CREATE TABLE IF NOT EXISTS public.culinarydb_recipes (
  recipe_id integer PRIMARY KEY,
  title text NOT NULL,
  source text,
  cuisine text,
  cuisine_normalized text,
  ingredient_count integer NOT NULL DEFAULT 0 CHECK (ingredient_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_culinarydb_recipes_cuisine_norm
  ON public.culinarydb_recipes (cuisine_normalized);

-- 4. Deduplicated recipe <-> ingredient mapping (04_Recipe-Ingredients_Aliases.csv)
CREATE TABLE IF NOT EXISTS public.culinarydb_recipe_ingredients (
  recipe_id integer NOT NULL REFERENCES public.culinarydb_recipes(recipe_id) ON DELETE CASCADE,
  entity_id integer NOT NULL REFERENCES public.culinarydb_ingredients(entity_id) ON DELETE CASCADE,
  original_names text[] NOT NULL DEFAULT '{}',
  aliased_name text,
  PRIMARY KEY (recipe_id, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_culinarydb_recipe_ingredients_entity_recipe
  ON public.culinarydb_recipe_ingredients (entity_id, recipe_id);

-- 5. Enable RLS: read-only reference data for authenticated users; writes reserved for service_role
ALTER TABLE public.culinarydb_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.culinarydb_ingredient_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.culinarydb_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.culinarydb_recipe_ingredients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "culinarydb_ingredients_select_authenticated" ON public.culinarydb_ingredients;
CREATE POLICY "culinarydb_ingredients_select_authenticated"
  ON public.culinarydb_ingredients FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "culinarydb_ingredient_aliases_select_authenticated" ON public.culinarydb_ingredient_aliases;
CREATE POLICY "culinarydb_ingredient_aliases_select_authenticated"
  ON public.culinarydb_ingredient_aliases FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "culinarydb_recipes_select_authenticated" ON public.culinarydb_recipes;
CREATE POLICY "culinarydb_recipes_select_authenticated"
  ON public.culinarydb_recipes FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "culinarydb_recipe_ingredients_select_authenticated" ON public.culinarydb_recipe_ingredients;
CREATE POLICY "culinarydb_recipe_ingredients_select_authenticated"
  ON public.culinarydb_recipe_ingredients FOR SELECT
  TO authenticated
  USING (true);

-- Explicit PostgreSQL privileges
GRANT SELECT ON TABLE
  public.culinarydb_ingredients,
  public.culinarydb_ingredient_aliases,
  public.culinarydb_recipes,
  public.culinarydb_recipe_ingredients
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.culinarydb_ingredients,
  public.culinarydb_ingredient_aliases,
  public.culinarydb_recipes,
  public.culinarydb_recipe_ingredients
TO service_role;

-- 6. Parameterized, SECURITY INVOKER recipe candidate retrieval RPC
CREATE OR REPLACE FUNCTION public.match_culinarydb_recipes(
  p_entity_ids integer[],
  p_preferred_cuisines text[] DEFAULT '{}'::text[],
  p_excluded_entity_ids integer[] DEFAULT '{}'::integer[],
  p_limit integer DEFAULT 6
)
RETURNS TABLE (
  recipe_id integer,
  title text,
  cuisine text,
  source text,
  ingredient_count integer,
  matched_count integer,
  missing_count integer,
  match_score double precision,
  matched_ingredients text[],
  missing_ingredients text[]
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH params AS (
    SELECT
      COALESCE(p_entity_ids, '{}'::integer[]) AS target_ids,
      COALESCE(p_preferred_cuisines, '{}'::text[]) AS pref_cuisines,
      COALESCE(p_excluded_entity_ids, '{}'::integer[]) AS excl_ids,
      LEAST(GREATEST(COALESCE(p_limit, 6), 1), 20) AS max_rows
  ),
  matched_per_recipe AS (
    SELECT
      cri.recipe_id,
      COUNT(DISTINCT cri.entity_id)::integer AS matched_count,
      ARRAY_AGG(DISTINCT cri.entity_id) AS matched_entity_ids
    FROM public.culinarydb_recipe_ingredients cri
    CROSS JOIN params p
    WHERE cri.entity_id = ANY(p.target_ids)
    GROUP BY cri.recipe_id
  ),
  ranked AS (
    SELECT
      r.recipe_id,
      r.title,
      r.cuisine,
      r.source,
      r.ingredient_count,
      m.matched_count,
      GREATEST(r.ingredient_count - m.matched_count, 0)::integer AS missing_count,
      m.matched_entity_ids,
      (
        (m.matched_count::double precision * 2.5)
        + ((m.matched_count::double precision / GREATEST(r.ingredient_count, 1)::double precision) * 4.0)
        + (
          CASE
            WHEN COALESCE(array_length(p.pref_cuisines, 1), 0) > 0
              AND r.cuisine_normalized = ANY(p.pref_cuisines)
            THEN 1.5
            ELSE 0.0
          END
        )
        - (LEAST(GREATEST(r.ingredient_count - m.matched_count, 0), 15)::double precision * 0.25)
      ) AS match_score
    FROM matched_per_recipe m
    JOIN public.culinarydb_recipes r ON r.recipe_id = m.recipe_id
    CROSS JOIN params p
    WHERE r.ingredient_count > 0
      AND NOT EXISTS (
        SELECT 1
        FROM public.culinarydb_recipe_ingredients ex
        WHERE ex.recipe_id = r.recipe_id
          AND ex.entity_id = ANY(p.excl_ids)
      )
    ORDER BY match_score DESC, m.matched_count DESC, missing_count ASC, r.recipe_id ASC
    LIMIT (SELECT max_rows FROM params)
  )
  SELECT
    rk.recipe_id,
    rk.title,
    rk.cuisine,
    rk.source,
    rk.ingredient_count,
    rk.matched_count,
    rk.missing_count,
    rk.match_score,
    COALESCE(
      ARRAY(
        SELECT ci.canonical_name
        FROM public.culinarydb_recipe_ingredients cri
        JOIN public.culinarydb_ingredients ci ON ci.entity_id = cri.entity_id
        WHERE cri.recipe_id = rk.recipe_id
          AND cri.entity_id = ANY(rk.matched_entity_ids)
        ORDER BY ci.canonical_name
      ),
      '{}'::text[]
    ) AS matched_ingredients,
    COALESCE(
      ARRAY(
        SELECT ci.canonical_name
        FROM public.culinarydb_recipe_ingredients cri
        JOIN public.culinarydb_ingredients ci ON ci.entity_id = cri.entity_id
        WHERE cri.recipe_id = rk.recipe_id
          AND NOT (cri.entity_id = ANY(rk.matched_entity_ids))
        ORDER BY ci.canonical_name
      ),
      '{}'::text[]
    ) AS missing_ingredients
  FROM ranked rk
  ORDER BY rk.match_score DESC, rk.matched_count DESC, rk.missing_count ASC, rk.recipe_id ASC;
$$;

REVOKE ALL ON FUNCTION public.match_culinarydb_recipes(integer[], text[], integer[], integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_culinarydb_recipes(integer[], text[], integer[], integer)
  TO authenticated, service_role;

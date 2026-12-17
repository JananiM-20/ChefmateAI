-- Chefora (ChefMate.AI) - Phase 1 Initial Schema
-- Tables: profiles, user_preferences, ingredient_scans, recipes, nutrition_cache

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Automatically keep updated_at current on row updates
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. User profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  display_name text,
  onboarding_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. User dietary, allergy, and cooking preferences (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  dietary_preferences text[] NOT NULL DEFAULT '{}',
  allergies text[] NOT NULL DEFAULT '{}',
  cooking_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  default_servings integer NOT NULL DEFAULT 2 CHECK (default_servings >= 1 AND default_servings <= 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision profile + preferences rows on new Supabase Auth user
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'display_name', NEW.raw_user_meta_data ->> 'full_name')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 3. Ingredient photo scans (populated in Phase 2)
CREATE TABLE IF NOT EXISTS public.ingredient_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  image_storage_path text NOT NULL,
  detected_ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  confirmed_ingredients jsonb,
  status text NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'detected', 'confirmed', 'failed')),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ingredient_scans_user_created
  ON public.ingredient_scans (user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_ingredient_scans_updated_at ON public.ingredient_scans;
CREATE TRIGGER trg_ingredient_scans_updated_at
  BEFORE UPDATE ON public.ingredient_scans
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Generated & saved recipes (populated in Phase 4+)
CREATE TABLE IF NOT EXISTS public.recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scan_id uuid REFERENCES public.ingredient_scans(id) ON DELETE SET NULL,
  parent_recipe_id uuid REFERENCES public.recipes(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  servings integer NOT NULL DEFAULT 2 CHECK (servings >= 1 AND servings <= 50),
  prep_time_minutes integer NOT NULL DEFAULT 0 CHECK (prep_time_minutes >= 0),
  cook_time_minutes integer NOT NULL DEFAULT 0 CHECK (cook_time_minutes >= 0),
  ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  instructions jsonb NOT NULL DEFAULT '[]'::jsonb,
  nutrition_per_serving jsonb,
  nutrition_reliability text NOT NULL DEFAULT 'unavailable'
    CHECK (nutrition_reliability IN ('high', 'partial', 'unavailable')),
  nutrition_coverage_ratio numeric(4, 3)
    CHECK (nutrition_coverage_ratio IS NULL OR (nutrition_coverage_ratio >= 0 AND nutrition_coverage_ratio <= 1)),
  rag_source_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_favorite boolean NOT NULL DEFAULT false,
  favorited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recipes_user_created
  ON public.recipes (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_recipes_user_favorite
  ON public.recipes (user_id, is_favorite, favorited_at DESC)
  WHERE is_favorite = true;

CREATE INDEX IF NOT EXISTS idx_recipes_scan_id
  ON public.recipes (scan_id);

DROP TRIGGER IF EXISTS trg_recipes_updated_at ON public.recipes;
CREATE TRIGGER trg_recipes_updated_at
  BEFORE UPDATE ON public.recipes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Structured nutrition lookup cache (populated in Phase 4)
CREATE TABLE IF NOT EXISTS public.nutrition_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  normalized_name text NOT NULL UNIQUE,
  fdc_id bigint,
  source text NOT NULL DEFAULT 'usda_fdc',
  per_100g jsonb NOT NULL,
  portion_weights jsonb NOT NULL DEFAULT '{}'::jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_nutrition_cache_fdc_id
  ON public.nutrition_cache (fdc_id);

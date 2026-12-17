-- Chefora (ChefMate.AI) - Phase 1 Row Level Security & Private Storage Policies

-- Enable RLS on all application tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredient_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_cache ENABLE ROW LEVEL SECURITY;

-- profiles policies (strict owner-only access)
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- user_preferences policies (strict owner-only access)
DROP POLICY IF EXISTS "user_preferences_select_own" ON public.user_preferences;
CREATE POLICY "user_preferences_select_own"
  ON public.user_preferences FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_preferences_insert_own" ON public.user_preferences;
CREATE POLICY "user_preferences_insert_own"
  ON public.user_preferences FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_preferences_update_own" ON public.user_preferences;
CREATE POLICY "user_preferences_update_own"
  ON public.user_preferences FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ingredient_scans policies (strict owner-only access)
DROP POLICY IF EXISTS "ingredient_scans_select_own" ON public.ingredient_scans;
CREATE POLICY "ingredient_scans_select_own"
  ON public.ingredient_scans FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "ingredient_scans_insert_own" ON public.ingredient_scans;
CREATE POLICY "ingredient_scans_insert_own"
  ON public.ingredient_scans FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ingredient_scans_update_own" ON public.ingredient_scans;
CREATE POLICY "ingredient_scans_update_own"
  ON public.ingredient_scans FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ingredient_scans_delete_own" ON public.ingredient_scans;
CREATE POLICY "ingredient_scans_delete_own"
  ON public.ingredient_scans FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- recipes policies (strict owner-only access)
DROP POLICY IF EXISTS "recipes_select_own" ON public.recipes;
CREATE POLICY "recipes_select_own"
  ON public.recipes FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "recipes_insert_own" ON public.recipes;
CREATE POLICY "recipes_insert_own"
  ON public.recipes FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "recipes_update_own" ON public.recipes;
CREATE POLICY "recipes_update_own"
  ON public.recipes FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "recipes_delete_own" ON public.recipes;
CREATE POLICY "recipes_delete_own"
  ON public.recipes FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- nutrition_cache policies (authenticated read-only; backend service role manages writes)
DROP POLICY IF EXISTS "nutrition_cache_select_authenticated" ON public.nutrition_cache;
CREATE POLICY "nutrition_cache_select_authenticated"
  ON public.nutrition_cache FOR SELECT
  TO authenticated
  USING (true);

-- Private storage bucket for user ingredient photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ingredient-photos',
  'ingredient-photos',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS policies: users may only access files under <auth.uid()>/...
DROP POLICY IF EXISTS "ingredient_photos_select_own" ON storage.objects;
CREATE POLICY "ingredient_photos_select_own"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'ingredient-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "ingredient_photos_insert_own" ON storage.objects;
CREATE POLICY "ingredient_photos_insert_own"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'ingredient-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "ingredient_photos_update_own" ON storage.objects;
CREATE POLICY "ingredient_photos_update_own"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'ingredient-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'ingredient-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "ingredient_photos_delete_own" ON storage.objects;
CREATE POLICY "ingredient_photos_delete_own"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'ingredient-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

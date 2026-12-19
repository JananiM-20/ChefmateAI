-- Chefora (ChefMate.AI) - Grant PostgreSQL schema and table privileges
-- Preserves all existing RLS policies and private storage configuration.

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Authenticated user privileges (row access remains restricted by RLS policies)
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.user_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ingredient_scans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.recipes TO authenticated;
GRANT SELECT ON TABLE public.nutrition_cache TO authenticated;

-- Backend service_role privileges
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.user_preferences,
  public.ingredient_scans,
  public.recipes,
  public.nutrition_cache
TO service_role;

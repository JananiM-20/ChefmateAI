-- Chefora (ChefMate.AI) - Add recipe generation metadata columns to public.recipes
-- Backward-compatible: preserves all existing rows, constraints, indexes, and RLS policies.

ALTER TABLE public.recipes
  ADD COLUMN IF NOT EXISTS difficulty text NOT NULL DEFAULT 'medium'
    CHECK (difficulty IN ('easy', 'medium', 'hard')),
  ADD COLUMN IF NOT EXISTS missing_ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS substitutions jsonb NOT NULL DEFAULT '[]'::jsonb;

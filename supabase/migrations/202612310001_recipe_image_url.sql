-- Chefora (ChefMate.AI) - Persist optional recipe image URLs on public.recipes
-- Backward-compatible: nullable column preserves all existing rows, constraints, and RLS policies.

ALTER TABLE public.recipes
  ADD COLUMN IF NOT EXISTS image_url text;

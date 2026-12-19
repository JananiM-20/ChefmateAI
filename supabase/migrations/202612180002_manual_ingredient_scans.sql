-- Chefora (ChefMate.AI) - Allow manual-only ingredient scans without an uploaded photo
-- Backward-compatible: preserves all existing rows, constraints, indexes, and RLS policies.

ALTER TABLE public.ingredient_scans
  ALTER COLUMN image_storage_path DROP NOT NULL;

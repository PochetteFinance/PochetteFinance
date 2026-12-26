-- Multi-category budgets: add category_ids JSONB array and migrate existing single category_id values.
ALTER TABLE public.budgets
  ADD COLUMN IF NOT EXISTS category_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.budgets
SET category_ids = jsonb_build_array(category_id)
WHERE category_id IS NOT NULL
  AND (category_ids IS NULL OR jsonb_array_length(category_ids) = 0);

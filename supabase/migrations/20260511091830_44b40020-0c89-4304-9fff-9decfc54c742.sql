ALTER TYPE public.measurement_unit ADD VALUE IF NOT EXISTS 'Gram';
ALTER TYPE public.measurement_unit ADD VALUE IF NOT EXISTS 'Bunch';
ALTER TYPE public.measurement_unit ADD VALUE IF NOT EXISTS 'Tray';
ALTER TYPE public.measurement_unit ADD VALUE IF NOT EXISTS 'Box';

UPDATE public.master_products mp
SET category_id = NULL
WHERE mp.category_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.categories c
    WHERE c.id = mp.category_id
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'master_products_category_id_fkey'
      AND conrelid = 'public.master_products'::regclass
  ) THEN
    ALTER TABLE public.master_products
      ADD CONSTRAINT master_products_category_id_fkey
      FOREIGN KEY (category_id)
      REFERENCES public.categories(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_master_products_category_id ON public.master_products(category_id);

UPDATE public.vendors v
SET assigned_categories = COALESCE(
  (
    SELECT array_agg(cat_id)
    FROM unnest(v.assigned_categories) AS cat_id
    JOIN public.categories c ON c.id = cat_id
  ),
  '{}'::uuid[]
)
WHERE v.vendor_type = 'specialized';

WITH active_categories AS (
  SELECT COALESCE(array_agg(c.id ORDER BY c.sort_order, c.created_at), '{}'::uuid[]) AS ids
  FROM public.categories c
  WHERE c.is_active = true
)
UPDATE public.vendors v
SET assigned_categories = active_categories.ids
FROM active_categories
WHERE v.vendor_type = 'specialized'
  AND COALESCE(array_length(v.assigned_categories, 1), 0) = 0;

DROP TABLE IF EXISTS public.vendor_service_zones;

CREATE VIEW public.vendor_service_zones AS
SELECT
  (
    substr(h, 1, 8) || '-' ||
    substr(h, 9, 4) || '-' ||
    substr(h, 13, 4) || '-' ||
    substr(h, 17, 4) || '-' ||
    substr(h, 21, 12)
  )::uuid AS id,
  source.vendor_id,
  source.neighborhood_id,
  source.created_at
FROM (
  SELECT
    md5(concat_ws(':', n.vendor_id::text, n.id::text)) AS h,
    n.vendor_id,
    n.id AS neighborhood_id,
    n.updated_at AS created_at
  FROM public.neighborhoods n
  WHERE n.vendor_id IS NOT NULL
) AS source;

REVOKE INSERT, UPDATE, DELETE ON public.vendor_service_zones FROM authenticated, anon;
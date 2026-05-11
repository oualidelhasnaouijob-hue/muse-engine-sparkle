ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT;

ALTER TABLE public.vendors
  ADD COLUMN IF NOT EXISTS vendor_type TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS assigned_categories UUID[] NOT NULL DEFAULT '{}'::uuid[];

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.master_products
  ADD COLUMN IF NOT EXISTS name_fr TEXT,
  ADD COLUMN IF NOT EXISTS name_ar TEXT,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS popularity_score INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_master_products_category_id ON public.master_products(category_id);
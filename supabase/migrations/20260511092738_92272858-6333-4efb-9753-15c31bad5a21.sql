ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS parent_order_id uuid,
  ADD COLUMN IF NOT EXISTS is_parent_order boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_parent_order_id_fkey'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_parent_order_id_fkey
      FOREIGN KEY (parent_order_id)
      REFERENCES public.orders(id)
      ON DELETE CASCADE;
  END IF;
END $$;

ALTER TABLE public.orders
  ALTER COLUMN vendor_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_parent_order_id ON public.orders(parent_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_is_parent_order ON public.orders(is_parent_order);
CREATE INDEX IF NOT EXISTS idx_orders_customer_parent_lookup ON public.orders(customer_phone, parent_order_id, created_at DESC);

UPDATE public.orders
SET is_parent_order = false
WHERE is_parent_order IS DISTINCT FROM false;
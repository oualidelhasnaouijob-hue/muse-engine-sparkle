ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view active categories" ON public.categories;
CREATE POLICY "Authenticated users can view active categories"
ON public.categories
AS PERMISSIVE
FOR SELECT
TO authenticated
USING (is_active = true);

DROP POLICY IF EXISTS "Authenticated users can view active master products" ON public.master_products;
CREATE POLICY "Authenticated users can view active master products"
ON public.master_products
AS PERMISSIVE
FOR SELECT
TO authenticated
USING (is_active = true);
DROP POLICY IF EXISTS "Authenticated users can view active master products" ON public.master_products;
CREATE POLICY "Allow authenticated read"
ON public.master_products
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated users can view active categories" ON public.categories;
CREATE POLICY "Allow authenticated read"
ON public.categories
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Vendors view own vendor record" ON public.vendors;
CREATE POLICY "Vendors read own vendor record by auth id or phone"
ON public.vendors
FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR phone_number = COALESCE(auth.jwt() ->> 'phone', auth.jwt() ->> 'phone_number')
);
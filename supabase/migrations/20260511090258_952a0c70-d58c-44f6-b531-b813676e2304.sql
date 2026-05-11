INSERT INTO storage.buckets (id, name, public)
VALUES ('products', 'products', true)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public;

DROP POLICY IF EXISTS "Public read products bucket" ON storage.objects;
CREATE POLICY "Public read products bucket"
ON storage.objects
FOR SELECT
USING (bucket_id = 'products');

DROP POLICY IF EXISTS "Authenticated upload products bucket" ON storage.objects;
CREATE POLICY "Authenticated upload products bucket"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'products');

DROP POLICY IF EXISTS "Authenticated update own products bucket" ON storage.objects;
CREATE POLICY "Authenticated update own products bucket"
ON storage.objects
FOR UPDATE
TO authenticated
USING (bucket_id = 'products' AND owner = auth.uid())
WITH CHECK (bucket_id = 'products' AND owner = auth.uid());

DROP POLICY IF EXISTS "Authenticated delete own products bucket" ON storage.objects;
CREATE POLICY "Authenticated delete own products bucket"
ON storage.objects
FOR DELETE
TO authenticated
USING (bucket_id = 'products' AND owner = auth.uid());
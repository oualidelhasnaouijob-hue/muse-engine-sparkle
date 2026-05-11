-- Ensure RLS is enabled on target tables
ALTER TABLE public.master_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;

-- Drop all existing policies on master_products
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'master_products'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.master_products', p.policyname);
  END LOOP;
END $$;

-- Drop all existing policies on categories
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'categories'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.categories', p.policyname);
  END LOOP;
END $$;

-- Drop all existing policies on vendors
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'vendors'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.vendors', p.policyname);
  END LOOP;
END $$;

-- Recreate clean read policy: master_products visible to any authenticated user
CREATE POLICY "Authenticated users can read master products"
ON public.master_products
FOR SELECT
TO authenticated
USING (true);

-- Recreate clean read policy: categories visible to any authenticated user
CREATE POLICY "Authenticated users can read categories"
ON public.categories
FOR SELECT
TO authenticated
USING (true);

-- Recreate vendor self-read policy by auth user id OR phone in token
CREATE POLICY "Vendor can read own profile by user id or phone"
ON public.vendors
FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR phone_number = COALESCE(auth.jwt() ->> 'phone', auth.jwt() ->> 'phone_number')
);

-- Keep admin full access policy on vendors if function exists
DO $$
BEGIN
  IF to_regprocedure('public.is_admin_user()') IS NOT NULL THEN
    CREATE POLICY "Admins full access vendors"
    ON public.vendors
    FOR ALL
    TO authenticated
    USING (public.is_admin_user())
    WITH CHECK (public.is_admin_user());
  END IF;
END $$;
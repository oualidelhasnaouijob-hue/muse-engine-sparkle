CREATE TABLE IF NOT EXISTS public.admin_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_number TEXT NOT NULL UNIQUE,
  user_id UUID UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_identities ENABLE ROW LEVEL SECURITY;

INSERT INTO public.admin_identities (phone_number, is_active)
VALUES ('+212605377941', true)
ON CONFLICT (phone_number) DO NOTHING;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS admin_identities_touch_updated_at ON public.admin_identities;
CREATE TRIGGER admin_identities_touch_updated_at
BEFORE UPDATE ON public.admin_identities
FOR EACH ROW
EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND ur.role = _role
  );
$$;

CREATE OR REPLACE FUNCTION public.current_vendor_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.id
  FROM public.vendors v
  WHERE v.user_id = auth.uid()
  ORDER BY v.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_cyclist_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id
  FROM public.cyclists c
  WHERE c.user_id = auth.uid()
  ORDER BY c.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1
      FROM public.admin_identities ai
      WHERE ai.user_id = auth.uid()
        AND ai.is_active = true
    );
$$;

DROP POLICY IF EXISTS "Admin identities self read" ON public.admin_identities;
CREATE POLICY "Admin identities self read"
ON public.admin_identities
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins manage admin identities" ON public.admin_identities;
CREATE POLICY "Admins manage admin identities"
ON public.admin_identities
FOR ALL
TO authenticated
USING (public.is_admin_user())
WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;
CREATE POLICY "Users can view own roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (user_id = auth.uid() OR public.is_admin_user());

DROP POLICY IF EXISTS "Admins manage user roles" ON public.user_roles;
CREATE POLICY "Admins manage user roles"
ON public.user_roles
FOR ALL
TO authenticated
USING (public.is_admin_user())
WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Admins full access vendors" ON public.vendors;
CREATE POLICY "Admins full access vendors"
ON public.vendors
FOR ALL
TO authenticated
USING (public.is_admin_user())
WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Vendors view own vendor record" ON public.vendors;
CREATE POLICY "Vendors view own vendor record"
ON public.vendors
FOR SELECT
TO authenticated
USING (id = public.current_vendor_id());

DROP POLICY IF EXISTS "Vendors update own vendor record" ON public.vendors;
CREATE POLICY "Vendors update own vendor record"
ON public.vendors
FOR UPDATE
TO authenticated
USING (id = public.current_vendor_id())
WITH CHECK (id = public.current_vendor_id());

DROP POLICY IF EXISTS "Admins full access cyclists" ON public.cyclists;
CREATE POLICY "Admins full access cyclists"
ON public.cyclists
FOR ALL
TO authenticated
USING (public.is_admin_user())
WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Cyclists view own profile" ON public.cyclists;
CREATE POLICY "Cyclists view own profile"
ON public.cyclists
FOR SELECT
TO authenticated
USING (id = public.current_cyclist_id());

DROP POLICY IF EXISTS "Cyclists update own profile" ON public.cyclists;
CREATE POLICY "Cyclists update own profile"
ON public.cyclists
FOR UPDATE
TO authenticated
USING (id = public.current_cyclist_id())
WITH CHECK (id = public.current_cyclist_id());

DROP POLICY IF EXISTS "Admins full access cyclist coverage" ON public.cyclist_coverage;
CREATE POLICY "Admins full access cyclist coverage"
ON public.cyclist_coverage
FOR ALL
TO authenticated
USING (public.is_admin_user())
WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Cyclists view own coverage" ON public.cyclist_coverage;
CREATE POLICY "Cyclists view own coverage"
ON public.cyclist_coverage
FOR SELECT
TO authenticated
USING (cyclist_id = public.current_cyclist_id());

DROP POLICY IF EXISTS "Admins full access orders" ON public.orders;
CREATE POLICY "Admins full access orders"
ON public.orders
FOR ALL
TO authenticated
USING (public.is_admin_user())
WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Vendors view own orders" ON public.orders;
CREATE POLICY "Vendors view own orders"
ON public.orders
FOR SELECT
TO authenticated
USING (vendor_id = public.current_vendor_id());

DROP POLICY IF EXISTS "Vendors update own orders" ON public.orders;
CREATE POLICY "Vendors update own orders"
ON public.orders
FOR UPDATE
TO authenticated
USING (vendor_id = public.current_vendor_id())
WITH CHECK (vendor_id = public.current_vendor_id());

DROP POLICY IF EXISTS "Cyclists read active runs in zone" ON public.orders;
CREATE POLICY "Cyclists read active runs in zone"
ON public.orders
FOR SELECT
TO authenticated
USING (
  cyclist_id = public.current_cyclist_id()
  OR (
    status IN ('ready'::public.order_status, 'delivering'::public.order_status)
    AND EXISTS (
      SELECT 1
      FROM public.cyclist_coverage cc
      WHERE cc.cyclist_id = public.current_cyclist_id()
        AND cc.neighborhood_id = orders.neighborhood_id
    )
  )
);

DROP POLICY IF EXISTS "Cyclists claim and progress assigned orders" ON public.orders;
CREATE POLICY "Cyclists claim and progress assigned orders"
ON public.orders
FOR UPDATE
TO authenticated
USING (
  cyclist_id = public.current_cyclist_id()
  OR (
    status = 'ready'::public.order_status
    AND cyclist_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.cyclist_coverage cc
      WHERE cc.cyclist_id = public.current_cyclist_id()
        AND cc.neighborhood_id = orders.neighborhood_id
    )
  )
)
WITH CHECK (
  cyclist_id = public.current_cyclist_id()
  AND (
    status = 'delivering'::public.order_status
    OR status = 'delivered'::public.order_status
  )
);
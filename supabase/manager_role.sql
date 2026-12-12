-- =========================================================================
-- Mount Kenya Water Distributors - Manager Role & Permissions
-- =========================================================================
-- Run this script in the Supabase Dashboard SQL Editor (Dashboard > SQL Editor)
-- after running vehicle_assignments.sql and activity_logs.sql.
-- Adds the 'manager' role with operational admin rights scoped to assigned
-- vehicles, while reserving user/role/vehicle/settings/audit control for
-- the main 'admin' role.
-- =========================================================================

-- 1. Update profiles.role CHECK constraint to allow 'manager' and 'viewer'
DO $$
DECLARE
  c_name TEXT;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'public.profiles'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%role%';

  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', c_name);
  END IF;
END $$;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin', 'manager', 'owner', 'broker', 'driver', 'conductor', 'viewer'));

-- 2. Manager trips access (scoped to assigned vehicles)
DROP POLICY IF EXISTS "Manager assigned vehicle trips" ON public.trips;
CREATE POLICY "Manager assigned vehicle trips"
ON public.trips
FOR ALL
USING (
  public.user_role() = 'manager'
  AND public.user_has_vehicle_access(lorry)
)
WITH CHECK (
  public.user_role() = 'manager'
  AND public.user_has_vehicle_access(lorry)
);

-- 3. Manager maintenance access (scoped to assigned vehicles)
DROP POLICY IF EXISTS "Manager assigned vehicle maintenance" ON public.maintenance;
CREATE POLICY "Manager assigned vehicle maintenance"
ON public.maintenance
FOR ALL
USING (
  public.user_role() = 'manager'
  AND public.user_has_vehicle_access(lorry)
)
WITH CHECK (
  public.user_role() = 'manager'
  AND public.user_has_vehicle_access(lorry)
);

-- 4. Operational tables: allow manager alongside admin/owner
DROP POLICY IF EXISTS "Admin write access locations" ON public.locations;
CREATE POLICY "Admin write access locations"
ON public.locations
FOR ALL
USING (public.user_role() IN ('admin', 'manager', 'owner'))
WITH CHECK (public.user_role() IN ('admin', 'manager', 'owner'));

DROP POLICY IF EXISTS "Admin write access personnel" ON public.personnel;
CREATE POLICY "Admin write access personnel"
ON public.personnel
FOR ALL
USING (public.user_role() IN ('admin', 'manager', 'owner'))
WITH CHECK (public.user_role() IN ('admin', 'manager', 'owner'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'payment_records') THEN
    EXECUTE 'DROP POLICY IF EXISTS "Admin full access payment_records" ON public.payment_records';
    EXECUTE 'CREATE POLICY "Admin full access payment_records" ON public.payment_records FOR ALL USING (public.user_role() IN (''admin'', ''manager'', ''owner'')) WITH CHECK (public.user_role() IN (''admin'', ''manager'', ''owner''))';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'financial_deductions') THEN
    EXECUTE 'DROP POLICY IF EXISTS "Admin full access financial_deductions" ON public.financial_deductions';
    EXECUTE 'CREATE POLICY "Admin full access financial_deductions" ON public.financial_deductions FOR ALL USING (public.user_role() IN (''admin'', ''manager'', ''owner'')) WITH CHECK (public.user_role() IN (''admin'', ''manager'', ''owner''))';
  END IF;
END $$;

-- 5. Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';

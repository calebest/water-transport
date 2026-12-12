-- =========================================================================
-- Mount Kenya Water Distributors - User Vehicle Assignment & Access Control
-- =========================================================================
-- Run this script in the Supabase Dashboard SQL Editor (Dashboard > SQL Editor)
-- to add assigned_vehicles to public.profiles and enforce vehicle-level
-- Row Level Security (RLS) for non-admin users.
-- =========================================================================

-- 1. Add assigned_vehicles column to public.profiles (array of vehicle IDs)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS assigned_vehicles TEXT[] NOT NULL DEFAULT '{}'::text[];

CREATE INDEX IF NOT EXISTS idx_profiles_assigned_vehicles
  ON public.profiles USING GIN (assigned_vehicles);

-- 2. Helper functions for vehicle access checks
CREATE OR REPLACE FUNCTION public.user_assigned_vehicles()
RETURNS TEXT[] AS $$
  SELECT COALESCE(
    (SELECT assigned_vehicles FROM public.profiles WHERE id = auth.uid() LIMIT 1),
    '{}'::text[]
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.user_has_vehicle_id_access(vid TEXT)
RETURNS BOOLEAN AS $$
  SELECT
    public.user_role() = 'admin'
    OR (vid IS NOT NULL AND vid = ANY(public.user_assigned_vehicles()));
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.user_has_vehicle_access(vehicle_plate TEXT)
RETURNS BOOLEAN AS $$
  SELECT
    public.user_role() = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.vehicles v
      WHERE v.plate = vehicle_plate
        AND v.id = ANY(public.user_assigned_vehicles())
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- 3. Protect role & assigned_vehicles so only main admin can modify them
CREATE OR REPLACE FUNCTION public.protect_profile_admin_fields()
RETURNS TRIGGER AS $$
BEGIN
  -- Allow service_role / SQL editor (auth.uid() IS NULL) or main admin
  IF auth.uid() IS NOT NULL AND public.user_role() IS DISTINCT FROM 'admin' THEN
    NEW.role := OLD.role;
    NEW.assigned_vehicles := OLD.assigned_vehicles;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_protect_profile_admin_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_admin_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_admin_fields();

-- 4. Update RLS on public.vehicles
DROP POLICY IF EXISTS "Read access for authenticated users on vehicles" ON public.vehicles;
CREATE POLICY "Read access for assigned vehicles"
ON public.vehicles
FOR SELECT
USING (
  public.user_role() = 'admin'
  OR id = ANY(public.user_assigned_vehicles())
);

DROP POLICY IF EXISTS "Admin write access vehicles" ON public.vehicles;
CREATE POLICY "Admin write access vehicles"
ON public.vehicles
FOR ALL
USING (public.user_role() = 'admin')
WITH CHECK (public.user_role() = 'admin');

-- 5. Update RLS on public.trips
DROP POLICY IF EXISTS "Admin full access trips" ON public.trips;
CREATE POLICY "Admin full access trips"
ON public.trips
FOR ALL
USING (public.user_role() = 'admin')
WITH CHECK (public.user_role() = 'admin');

DROP POLICY IF EXISTS "Owner assigned vehicle trips" ON public.trips;
CREATE POLICY "Owner assigned vehicle trips"
ON public.trips
FOR ALL
USING (
  public.user_role() = 'owner'
  AND public.user_has_vehicle_access(lorry)
)
WITH CHECK (
  public.user_role() = 'owner'
  AND public.user_has_vehicle_access(lorry)
);

DROP POLICY IF EXISTS "Broker read trips" ON public.trips;
CREATE POLICY "Broker read trips"
ON public.trips
FOR SELECT
USING (
  public.user_role() = 'broker'
  AND public.user_has_vehicle_access(lorry)
);

DROP POLICY IF EXISTS "Personnel insert trips" ON public.trips;
CREATE POLICY "Personnel insert trips"
ON public.trips
FOR INSERT
WITH CHECK (
  public.user_role() IN ('driver', 'conductor')
  AND public.user_has_vehicle_access(lorry)
);

DROP POLICY IF EXISTS "Personnel read own trips" ON public.trips;
CREATE POLICY "Personnel read assigned vehicle trips"
ON public.trips
FOR SELECT
USING (
  public.user_role() IN ('driver', 'conductor')
  AND public.user_has_vehicle_access(lorry)
);

DROP POLICY IF EXISTS "Personnel update own trips" ON public.trips;
CREATE POLICY "Personnel update assigned vehicle trips"
ON public.trips
FOR UPDATE
USING (
  public.user_role() IN ('driver', 'conductor')
  AND public.user_has_vehicle_access(lorry)
)
WITH CHECK (
  public.user_role() IN ('driver', 'conductor')
  AND public.user_has_vehicle_access(lorry)
);

-- 6. Update RLS on public.maintenance
DROP POLICY IF EXISTS "Read access for assigned vehicle maintenance" ON public.maintenance;
CREATE POLICY "Read access for assigned vehicle maintenance"
ON public.maintenance
FOR SELECT
USING (
  public.user_role() = 'admin'
  OR public.user_has_vehicle_access(lorry)
);

-- 7. Update RLS on public.daily_mileage (if table exists)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'daily_mileage'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS "Authenticated users view daily_mileage" ON public.daily_mileage';
    EXECUTE 'CREATE POLICY "Authenticated users view daily_mileage" ON public.daily_mileage FOR SELECT USING (
      public.user_role() = ''admin''
      OR public.user_has_vehicle_access(vehicle_plate)
      OR public.user_has_vehicle_id_access(vehicle_id)
    )';

    EXECUTE 'DROP POLICY IF EXISTS "Authenticated users insert daily_mileage" ON public.daily_mileage';
    EXECUTE 'CREATE POLICY "Authenticated users insert daily_mileage" ON public.daily_mileage FOR INSERT WITH CHECK (
      public.user_role() = ''admin''
      OR public.user_has_vehicle_access(vehicle_plate)
      OR public.user_has_vehicle_id_access(vehicle_id)
    )';

    EXECUTE 'DROP POLICY IF EXISTS "Authorized users update daily_mileage" ON public.daily_mileage';
    EXECUTE 'CREATE POLICY "Authorized users update daily_mileage" ON public.daily_mileage FOR UPDATE USING (
      public.user_role() = ''admin''
      OR public.user_has_vehicle_access(vehicle_plate)
      OR public.user_has_vehicle_id_access(vehicle_id)
    ) WITH CHECK (
      public.user_role() = ''admin''
      OR public.user_has_vehicle_access(vehicle_plate)
      OR public.user_has_vehicle_id_access(vehicle_id)
    )';
  END IF;
END $$;

-- 8. Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';

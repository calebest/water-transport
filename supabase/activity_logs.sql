-- =========================================================================
-- Mount Kenya Water Distributors - Activity & Change Audit Logs
-- =========================================================================
-- Run this script in the Supabase Dashboard SQL Editor (Dashboard > SQL Editor)
-- to provision the activity_logs table so admin can inspect all changes and
-- edits made by drivers, conductors, and other staff.
-- =========================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id TEXT PRIMARY KEY DEFAULT uuid_generate_v4()::text,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name TEXT DEFAULT '',
  actor_role TEXT DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  vehicle_plate TEXT,
  summary TEXT NOT NULL,
  before_data JSONB,
  after_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON public.activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_vehicle_plate ON public.activity_logs (vehicle_plate);
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor_id ON public.activity_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity ON public.activity_logs (entity_type, entity_id);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Only main admin can read audit logs
DROP POLICY IF EXISTS "Admin read activity_logs" ON public.activity_logs;
CREATE POLICY "Admin read activity_logs"
ON public.activity_logs
FOR SELECT
USING (public.user_role() = 'admin');

-- Authenticated users can insert audit logs for their own actions
DROP POLICY IF EXISTS "Authenticated insert activity_logs" ON public.activity_logs;
CREATE POLICY "Authenticated insert activity_logs"
ON public.activity_logs
FOR INSERT
WITH CHECK (
  auth.role() = 'authenticated'
  AND (actor_id IS NULL OR actor_id = auth.uid())
);

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- ELITE TRACK — OBJ3 POSTGRESQL UNIFIED STORAGE MIGRATION (2026-12-08)
-- ============================================================================
-- Eliminates Obj3 local SQLite split-brain by storing discovery provenance,
-- discovery run history, source health, and notification delivery logs in
-- Supabase PostgreSQL alongside institutional user & opportunity records.
--
-- DEPENDENCIES:
--   Requires supabase/schema.sql and 20261206_security_rls_hardening.sql
--
-- SAFETY:
--   - Additive and non-destructive: no tables dropped, no existing rows deleted.
--   - Prepared locally ONLY; execute manually in Supabase SQL Editor.
-- ============================================================================

-- 1. Extend public.opportunities with idempotent external key & metadata
ALTER TABLE IF EXISTS public.opportunities
  ADD COLUMN IF NOT EXISTS external_key TEXT,
  ADD COLUMN IF NOT EXISTS platform TEXT,
  ADD COLUMN IF NOT EXISTS event_status TEXT DEFAULT 'Upcoming',
  ADD COLUMN IF NOT EXISTS official_event_url TEXT,
  ADD COLUMN IF NOT EXISTS prize_or_perk TEXT,
  ADD COLUMN IF NOT EXISTS event_mode TEXT DEFAULT 'online',
  ADD COLUMN IF NOT EXISTS contest_rating_type TEXT DEFAULT 'Unknown',
  ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS approval_stage TEXT DEFAULT 'Fetched';

CREATE UNIQUE INDEX IF NOT EXISTS idx_opportunities_external_key
  ON public.opportunities(external_key)
  WHERE external_key IS NOT NULL;

-- 2. Discovery Sources Health & Toggle Table
CREATE TABLE IF NOT EXISTS public.discovery_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('hackathon', 'contest')),
  base_url TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  integration_status TEXT NOT NULL DEFAULT 'Active' CHECK (
    integration_status IN ('Active', 'Temporarily unavailable', 'Configuration required', 'Unsupported')
  ),
  last_successful_fetch TIMESTAMPTZ,
  last_fetch_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Discovery Run History Table
CREATE TABLE IF NOT EXISTS public.discovery_runs (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES public.discovery_sources(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'partial', 'failed')),
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  events_found INTEGER NOT NULL DEFAULT 0,
  events_created INTEGER NOT NULL DEFAULT 0,
  events_updated INTEGER NOT NULL DEFAULT 0,
  errors TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_discovery_runs_started_at
  ON public.discovery_runs(started_at DESC);

-- 4. Obj3 Notification Delivery Audit Logs
CREATE TABLE IF NOT EXISTS public.obj3_notification_logs (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT,
  student_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'in_app')),
  notification_type TEXT NOT NULL,
  message_content TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'queued' CHECK (
    delivery_status IN ('queued', 'sent', 'delivered', 'read', 'failed')
  ),
  provider_message_id TEXT,
  failure_reason TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_obj3_notif_status
  ON public.obj3_notification_logs(delivery_status, created_at DESC);

-- 5. Strict Least-Privilege RLS (Super Admin & Leadership Read; Service Role Sync)
ALTER TABLE public.discovery_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discovery_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.obj3_notification_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Discovery sources read leadership" ON public.discovery_sources;
CREATE POLICY "Discovery sources read leadership"
  ON public.discovery_sources FOR SELECT TO authenticated
  USING (public.is_institutional_staff());

DROP POLICY IF EXISTS "Discovery sources manage super_admin" ON public.discovery_sources;
CREATE POLICY "Discovery sources manage super_admin"
  ON public.discovery_sources FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Discovery runs read leadership" ON public.discovery_runs;
CREATE POLICY "Discovery runs read leadership"
  ON public.discovery_runs FOR SELECT TO authenticated
  USING (public.is_institutional_staff());

DROP POLICY IF EXISTS "Obj3 notification logs read super_admin" ON public.obj3_notification_logs;
CREATE POLICY "Obj3 notification logs read super_admin"
  ON public.obj3_notification_logs FOR SELECT TO authenticated
  USING (public.is_super_admin());

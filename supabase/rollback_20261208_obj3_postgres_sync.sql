-- ============================================================================
-- ROLLBACK FOR 20261208_obj3_postgres_sync.sql
-- ============================================================================
-- Removes newly added Obj3 PostgreSQL sync tables and additive columns on
-- public.opportunities while preserving existing core institutional tables.
-- ============================================================================

DROP POLICY IF EXISTS "Obj3 notification logs read super_admin" ON public.obj3_notification_logs;
DROP POLICY IF EXISTS "Discovery runs read leadership" ON public.discovery_runs;
DROP POLICY IF EXISTS "Discovery sources manage super_admin" ON public.discovery_sources;
DROP POLICY IF EXISTS "Discovery sources read leadership" ON public.discovery_sources;

DROP INDEX IF EXISTS idx_pg_obj3_notif_status;
DROP INDEX IF EXISTS idx_pg_discovery_runs_started_at;
DROP INDEX IF EXISTS idx_opportunities_external_key;

DROP TABLE IF EXISTS public.obj3_notification_logs;
DROP TABLE IF EXISTS public.discovery_runs;
DROP TABLE IF EXISTS public.discovery_sources;

ALTER TABLE IF EXISTS public.opportunities
  DROP COLUMN IF EXISTS external_key,
  DROP COLUMN IF EXISTS platform,
  DROP COLUMN IF EXISTS event_status,
  DROP COLUMN IF EXISTS official_event_url,
  DROP COLUMN IF EXISTS prize_or_perk,
  DROP COLUMN IF EXISTS event_mode,
  DROP COLUMN IF EXISTS contest_rating_type,
  DROP COLUMN IF EXISTS tags,
  DROP COLUMN IF EXISTS approval_stage;

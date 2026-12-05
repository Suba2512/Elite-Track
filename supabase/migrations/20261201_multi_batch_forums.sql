-- ============================================================================
-- ELITE TRACK — MULTI-BATCH & FORUM ISOLATION MIGRATION
-- Run in Supabase SQL Editor to separate current and upcoming student batches/forums
-- ============================================================================

-- 1. Cohorts / Forums Registry Table
CREATE TABLE IF NOT EXISTS public.cohorts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    batch_year TEXT NOT NULL,
    forum_name TEXT NOT NULL DEFAULT 'Elite Placement Forum',
    department_scope TEXT DEFAULT 'All',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (batch_year, forum_name)
);

-- Seed initial institutional cohorts (Active 2025-2029 & Upcoming Junior Batches)
INSERT INTO public.cohorts (name, batch_year, forum_name, department_scope, is_active) VALUES
  ('Elite Placement Forum · Batch 2029', '2025 - 2029', 'Elite Placement Forum', 'All', TRUE),
  ('Elite Placement Forum · Batch 2030', '2026 - 2030', 'Elite Placement Forum', 'All', TRUE),
  ('Junior Coding Forum · Batch 2030', '2026 - 2030', 'Junior Coding Forum', 'All', TRUE),
  ('Elite Placement Forum · Batch 2031', '2027 - 2031', 'Elite Placement Forum', 'All', TRUE),
  ('Junior Coding Forum · Batch 2031', '2027 - 2031', 'Junior Coding Forum', 'All', TRUE)
ON CONFLICT (batch_year, forum_name) DO NOTHING;

-- 2. Extend public.approved_users with optional batch_year & forum_name
ALTER TABLE IF EXISTS public.approved_users ADD COLUMN IF NOT EXISTS batch_year TEXT;
ALTER TABLE IF EXISTS public.approved_users ADD COLUMN IF NOT EXISTS forum_name TEXT;

-- 3. Extend public.profiles with forum_name & cohort_id (default batch: 2025 - 2029)
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS batch_year TEXT DEFAULT '2025 - 2029';
ALTER TABLE IF EXISTS public.profiles ALTER COLUMN batch_year SET DEFAULT '2025 - 2029';
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS forum_name TEXT DEFAULT 'Elite Placement Forum';
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES public.cohorts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_batch_forum ON public.profiles(batch_year, forum_name);
CREATE INDEX IF NOT EXISTS idx_profiles_cohort_id ON public.profiles(cohort_id);

-- 4. Extend public.commands (Directives) for Batch & Forum targeting
ALTER TABLE IF EXISTS public.commands ADD COLUMN IF NOT EXISTS target_department TEXT;
ALTER TABLE IF EXISTS public.commands ADD COLUMN IF NOT EXISTS target_student_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE IF EXISTS public.commands ADD COLUMN IF NOT EXISTS target_batch_year TEXT DEFAULT 'All';
ALTER TABLE IF EXISTS public.commands ADD COLUMN IF NOT EXISTS target_forum_name TEXT DEFAULT 'All';

CREATE INDEX IF NOT EXISTS idx_commands_target_batch ON public.commands(target_batch_year, target_forum_name);

-- 5. Backfill batch_year cleanly from roll_no prefix for existing profiles
UPDATE public.profiles
SET batch_year = CASE
  WHEN roll_no ~ '^24' THEN '2024 - 2028'
  WHEN roll_no ~ '^25' THEN '2025 - 2029'
  WHEN roll_no ~ '^26' THEN '2026 - 2030'
  WHEN roll_no ~ '^27' THEN '2027 - 2031'
  WHEN roll_no ~ '^28' THEN '2028 - 2032'
  ELSE COALESCE(NULLIF(batch_year, ''), '2025 - 2029')
END
WHERE role = 'student' AND (batch_year IS NULL OR batch_year = '' OR batch_year = '2022 - 2026');

-- 6. RLS for cohorts table
ALTER TABLE public.cohorts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users view cohorts" ON public.cohorts;
CREATE POLICY "Authenticated users view cohorts"
ON public.cohorts FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Faculty and admins manage cohorts" ON public.cohorts;
CREATE POLICY "Faculty and admins manage cohorts"
ON public.cohorts FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

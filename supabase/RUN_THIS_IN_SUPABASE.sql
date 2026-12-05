-- ============================================================================
-- ELITE TRACK — COMPLETE PRODUCTION MIGRATION & RBAC SCRIPT (v3.4 FIXED)
-- Run this script in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Target: https://supabase.com/dashboard/project/vgxrznebpoayrhsdmkup/sql/new
-- ============================================================================

-- 1. EXTEND USER_ROLE ENUM (Must be top-level standalone statements in PostgreSQL)
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'hod';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'principal';

-- 2. CREATE SUPPORTING ENUMS SAFELY
DO $$ BEGIN
  CREATE TYPE contest_platform AS ENUM ('LeetCode', 'Codeforces', 'CodeChef');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE contest_status AS ENUM ('upcoming', 'ongoing', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE reminder_channel AS ENUM ('in_app', 'email');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE achievement_status AS ENUM ('pending_verification', 'verified', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. ENSURE APPROVED_USERS HAS DEPARTMENT, BATCH_YEAR & FORUM_NAME COLUMNS
ALTER TABLE IF EXISTS public.approved_users ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE IF EXISTS public.approved_users ADD COLUMN IF NOT EXISTS batch_year TEXT;
ALTER TABLE IF EXISTS public.approved_users ADD COLUMN IF NOT EXISTS forum_name TEXT;

-- 4. COHORTS / FORUMS REGISTRY & PROFILES INSTITUTIONAL FIELDS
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

INSERT INTO public.cohorts (name, batch_year, forum_name, department_scope, is_active) VALUES
  ('Elite Placement Forum · Batch 2029', '2025 - 2029', 'Elite Placement Forum', 'All', TRUE),
  ('Elite Placement Forum · Batch 2030', '2026 - 2030', 'Elite Placement Forum', 'All', TRUE),
  ('Junior Coding Forum · Batch 2030', '2026 - 2030', 'Junior Coding Forum', 'All', TRUE),
  ('Elite Placement Forum · Batch 2031', '2027 - 2031', 'Elite Placement Forum', 'All', TRUE),
  ('Junior Coding Forum · Batch 2031', '2027 - 2031', 'Junior Coding Forum', 'All', TRUE)
ON CONFLICT (batch_year, forum_name) DO NOTHING;

ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS degree TEXT DEFAULT 'B.E.';
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS batch_year TEXT DEFAULT '2025 - 2029';
ALTER TABLE IF EXISTS public.profiles ALTER COLUMN batch_year SET DEFAULT '2025 - 2029';
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS forum_name TEXT DEFAULT 'Elite Placement Forum';
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES public.cohorts(id) ON DELETE SET NULL;
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS academic_cgpa NUMERIC DEFAULT 0;
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS technical_achievements TEXT;
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS whatsapp_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS roll_no TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_batch_forum ON public.profiles(batch_year, forum_name);

-- Ensure commands can scope by department, batch_year, and forum_name
ALTER TABLE IF EXISTS public.commands ADD COLUMN IF NOT EXISTS target_department TEXT;
ALTER TABLE IF EXISTS public.commands ADD COLUMN IF NOT EXISTS target_student_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE IF EXISTS public.commands ADD COLUMN IF NOT EXISTS target_batch_year TEXT DEFAULT 'All';
ALTER TABLE IF EXISTS public.commands ADD COLUMN IF NOT EXISTS target_forum_name TEXT DEFAULT 'All';

-- 5. ACADEMIC RECORDS (Semester GPA, CGPA & Academic Standing)
CREATE TABLE IF NOT EXISTS public.academic_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
    gpa NUMERIC(4, 2) NOT NULL DEFAULT 0.00,
    cgpa NUMERIC(4, 2) NOT NULL DEFAULT 0.00,
    standing TEXT NOT NULL DEFAULT 'Good Standing' CHECK (standing IN ('Good Standing', 'Academic Probation', 'Distinction', 'Dean''s List')),
    arrears_count INTEGER NOT NULL DEFAULT 0,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (student_id, semester)
);

CREATE INDEX IF NOT EXISTS idx_academic_student ON public.academic_records(student_id);

-- 6. STUDENT SKILLS MATRIX
CREATE TABLE IF NOT EXISTS public.student_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    skill_name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('Core Programming', 'Web & Cloud', 'AI & Data Science', 'Systems & Networking', 'Tools & DevOps')),
    proficiency TEXT NOT NULL CHECK (proficiency IN ('Beginner', 'Intermediate', 'Advanced', 'Proficient')),
    verified_by_mentor BOOLEAN NOT NULL DEFAULT FALSE,
    verifier_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (student_id, skill_name)
);

CREATE INDEX IF NOT EXISTS idx_skills_student ON public.student_skills(student_id);

-- 7. STUDENT PROJECTS
CREATE TABLE IF NOT EXISTS public.student_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    tech_stack TEXT[] NOT NULL DEFAULT '{}',
    github_url TEXT,
    demo_url TEXT,
    verified_by_mentor BOOLEAN NOT NULL DEFAULT FALSE,
    verifier_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_student ON public.student_projects(student_id);

-- 8. STUDENT CERTIFICATIONS
CREATE TABLE IF NOT EXISTS public.student_certifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    issuing_org TEXT NOT NULL,
    issue_date DATE,
    expiry_date DATE,
    credential_id TEXT,
    credential_url TEXT,
    verified_by_mentor BOOLEAN NOT NULL DEFAULT FALSE,
    verifier_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_certs_student ON public.student_certifications(student_id);

-- 9. STUDENT ACHIEVEMENTS
CREATE TABLE IF NOT EXISTS public.student_achievements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('Hackathon', 'Competitive Programming', 'Paper / Research', 'Project Exhibition', 'Honor / Award')),
    event_name TEXT NOT NULL,
    month_year TEXT NOT NULL,
    date_achieved DATE,
    proof_url TEXT,
    description TEXT,
    status achievement_status NOT NULL DEFAULT 'pending_verification',
    verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    verification_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_achieve_student ON public.student_achievements(student_id);
CREATE INDEX IF NOT EXISTS idx_achieve_status ON public.student_achievements(status);

-- 10. CONTESTS CALENDAR (LeetCode, Codeforces, CodeChef)
CREATE TABLE IF NOT EXISTS public.contests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_id TEXT NOT NULL,
    platform contest_platform NOT NULL,
    title TEXT NOT NULL,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 7200,
    official_url TEXT NOT NULL,
    status contest_status NOT NULL DEFAULT 'upcoming',
    rating_type TEXT NOT NULL DEFAULT 'Rated',
    last_synced_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (platform, external_id)
);

CREATE INDEX IF NOT EXISTS idx_contests_status ON public.contests(status);
CREATE INDEX IF NOT EXISTS idx_contests_start ON public.contests(start_time);
CREATE INDEX IF NOT EXISTS idx_contests_platform ON public.contests(platform);

-- 11. CONTEST REMINDERS
CREATE TABLE IF NOT EXISTS public.contest_reminders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    contest_id UUID NOT NULL REFERENCES public.contests(id) ON DELETE CASCADE,
    reminder_offset_minutes INTEGER NOT NULL CHECK (reminder_offset_minutes IN (10, 30, 60, 1440)),
    channel reminder_channel NOT NULL DEFAULT 'in_app',
    scheduled_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'cancelled')),
    delivered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (student_id, contest_id, reminder_offset_minutes, channel)
);

CREATE INDEX IF NOT EXISTS idx_reminders_pending ON public.contest_reminders(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_reminders_student ON public.contest_reminders(student_id);

-- 12. OPPORTUNITY AUDIT TRAIL
CREATE TABLE IF NOT EXISTS public.opportunity_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id UUID NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
    verified_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('approved', 'rejected', 'corrections_requested')),
    notes TEXT,
    verified_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_opp_verif_opp ON public.opportunity_verifications(opportunity_id);

-- 13. SYSTEM NOTIFICATIONS TABLE (Safely ensure all columns exist)
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE IF EXISTS public.notifications ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'announcement';
ALTER TABLE IF EXISTS public.notifications ADD COLUMN IF NOT EXISTS reference_id TEXT;
ALTER TABLE IF EXISTS public.notifications ADD COLUMN IF NOT EXISTS action_tab TEXT;
ALTER TABLE IF EXISTS public.notifications ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE IF EXISTS public.notifications ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_notif_recipient ON public.notifications(recipient_id, is_read);

-- 14. PRE-SEED INSTITUTIONAL ALLOWLIST (BSP Mam is CSE, HODs, Principal, Super Admin)
INSERT INTO public.approved_users (email, role, department, notes) VALUES
  ('smslgr2512@gmail.com', 'super_admin', 'Administration', 'Lead Developer & Root Super Admin'),
  ('principal@nec.edu.in', 'principal', 'Administration', 'Principal & Institutional Head'),
  ('deanrd@nec.edu.in', 'faculty', 'Research & Development', 'Dean R&D'),
  ('hodcse@nec.edu.in', 'hod', 'Computer Science & Engineering', 'HOD - Computer Science & Engineering'),
  ('hodai@nec.edu.in', 'hod', 'Artificial Intelligence & Data Science', 'HOD - Artificial Intelligence & Data Science'),
  ('hodit@nec.edu.in', 'hod', 'Information Technology', 'HOD - Information Technology'),
  ('bsp@nec.edu.in', 'faculty', 'Computer Science & Engineering', 'Faculty - Computer Science & Engineering (BSP Mam)'),
  ('anithait@nec.edu.in', 'faculty', 'Information Technology', 'Faculty - Information Technology'),
  ('rampriya-aids@nec.edu.in', 'faculty', 'Artificial Intelligence & Data Science', 'Faculty - Artificial Intelligence & Data Science'),
  ('naskat@nec.edu.in', 'faculty', 'Artificial Intelligence & Data Science', 'Faculty - Artificial Intelligence & Data Science'),
  ('ganesh@uniqshift.com', 'faculty', 'Computer Science & Engineering', 'Lead Placement Mentor')
ON CONFLICT (email) DO UPDATE SET
  role = EXCLUDED.role,
  department = EXCLUDED.department,
  notes = EXCLUDED.notes;

-- 15. AUTH TRIGGER FOR DYNAMIC GOOGLE OAUTH PROFILE PROVISIONING
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
  v_approved public.approved_users%ROWTYPE;
  v_role public.profiles.role%TYPE := 'student';
  v_name TEXT;
  v_dept TEXT := 'Computer Science & Engineering';
  v_batch TEXT := '2025 - 2029';
  v_forum TEXT := 'Elite Placement Forum';
BEGIN
  -- Extract real full name dynamically from Google OAuth account metadata
  v_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    initcap(split_part(NEW.email, '@', 1))
  );

  -- 1. Check if the user email is pre-registered in institutional allowlist
  SELECT * INTO v_approved
  FROM public.approved_users
  WHERE LOWER(email) = LOWER(NEW.email);

  IF FOUND THEN
    v_role := v_approved.role;
    v_dept := COALESCE(v_approved.department, 'Administration');
    v_batch := COALESCE(v_approved.batch_year, '2025 - 2029');
    v_forum := COALESCE(v_approved.forum_name, 'Elite Placement Forum');
  ELSE
    -- Standard student registration (detect batch from email prefix if numeric, e.g. 25cse001@...)
    v_role := 'student';
    v_dept := COALESCE(NEW.raw_user_meta_data->>'department', 'Computer Science & Engineering');
    v_batch := COALESCE(
      NEW.raw_user_meta_data->>'batch_year',
      CASE
        WHEN split_part(NEW.email, '@', 1) ~ '^24' THEN '2024 - 2028'
        WHEN split_part(NEW.email, '@', 1) ~ '^25' THEN '2025 - 2029'
        WHEN split_part(NEW.email, '@', 1) ~ '^26' THEN '2026 - 2030'
        WHEN split_part(NEW.email, '@', 1) ~ '^27' THEN '2027 - 2031'
        WHEN split_part(NEW.email, '@', 1) ~ '^28' THEN '2028 - 2032'
        ELSE '2025 - 2029'
      END
    );
    v_forum := COALESCE(NEW.raw_user_meta_data->>'forum_name', 'Elite Placement Forum');
  END IF;

  -- 2. Insert or update the profile row in public.profiles with real Google name
  INSERT INTO public.profiles (
    id, email, role, full_name, avatar_url, department, batch_year, forum_name,
    onboarding_completed, whatsapp_opt_in, created_at, updated_at
  ) VALUES (
    NEW.id,
    LOWER(NEW.email),
    v_role,
    v_name,
    NEW.raw_user_meta_data->>'avatar_url',
    v_dept,
    v_batch,
    v_forum,
    CASE WHEN v_role IN ('faculty', 'hod', 'principal', 'super_admin') THEN TRUE ELSE FALSE END,
    FALSE,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
    department = COALESCE(public.profiles.department, EXCLUDED.department),
    updated_at = NOW();

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_auth_user_created ON auth.users;
CREATE TRIGGER trg_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 16. HELPER FUNCTIONS FOR RLS ENFORCEMENT
CREATE OR REPLACE FUNCTION public.get_auth_role()
RETURNS user_role AS $$
DECLARE
  v_role user_role;
BEGIN
  SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();
  RETURN COALESCE(v_role, 'student'::user_role);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.get_auth_department()
RETURNS TEXT AS $$
DECLARE
  v_dept TEXT;
BEGIN
  SELECT department INTO v_dept FROM public.profiles WHERE id = auth.uid();
  RETURN COALESCE(v_dept, '');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 17. ROW LEVEL SECURITY POLICIES
ALTER TABLE public.academic_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_certifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contest_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Academic Records
DROP POLICY IF EXISTS "Students read own academic records" ON public.academic_records;
CREATE POLICY "Students read own academic records"
ON public.academic_records FOR SELECT
TO authenticated
USING (student_id = auth.uid() OR public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

-- Contests
DROP POLICY IF EXISTS "Authenticated users view contest calendar" ON public.contests;
CREATE POLICY "Authenticated users view contest calendar"
ON public.contests FOR SELECT
TO authenticated
USING (true);

-- Contest Reminders
DROP POLICY IF EXISTS "Students manage own contest reminders" ON public.contest_reminders;
CREATE POLICY "Students manage own contest reminders"
ON public.contest_reminders FOR ALL
TO authenticated
USING (student_id = auth.uid())
WITH CHECK (student_id = auth.uid());

-- Notifications
DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
ON public.notifications FOR SELECT
TO authenticated
USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
ON public.notifications FOR UPDATE
TO authenticated
USING (recipient_id = auth.uid())
WITH CHECK (recipient_id = auth.uid());

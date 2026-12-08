-- ============================================================================
-- ELITE TRACK — PHASE 2.1 SECURITY & LEAST-PRIVILEGE RLS HARDENING MIGRATION
-- Timestamp: 2026-12-06 (Revised Phase 2.1 Remediation)
-- IMPORTANT: DO NOT EXECUTE BLINDLY IN PRODUCTION WITHOUT REVIEW.
--            Non-destructive migration: no DROP TABLE, no DELETE of user rows,
--            and preserves Super Admin (smslgr2512@gmail.com) and all existing accounts.
-- ============================================================================

-- 1. NORMALIZATION & STRICT ROLE AUTHORIZATION HELPERS
CREATE OR REPLACE FUNCTION public.normalize_dept_key(p_dept TEXT)
RETURNS TEXT AS $$
DECLARE
  v_clean TEXT;
BEGIN
  v_clean := LOWER(REGEXP_REPLACE(COALESCE(p_dept, ''), '[^a-zA-Z0-9]', '', 'g'));
  IF v_clean = '' THEN
    RETURN '';
  ELSIF v_clean IN ('cse', 'computerscience', 'computerscienceengineering', 'computerscienceandengineering') THEN
    RETURN 'cse';
  ELSIF v_clean IN ('it', 'infotech', 'informationtechnology') THEN
    RETURN 'it';
  ELSIF v_clean IN ('aids', 'ai', 'aidsengineering', 'artificialintelligencedatascience', 'artificialintelligenceanddatascience') THEN
    RETURN 'aids';
  END IF;
  RETURN v_clean;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Legacy-compatible mentor/admin helper: strictly scoped to Faculty & Super Admin.
-- Never widened to HOD/Principal so legacy schema write policies cannot leak privilege.
CREATE OR REPLACE FUNCTION public.is_faculty_or_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('faculty', 'super_admin')
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_faculty_mentor()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('faculty', 'super_admin')
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_hod()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'hod'
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_principal()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'principal'
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_institutional_staff()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('faculty', 'hod', 'principal', 'super_admin')
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'super_admin'
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.get_auth_department()
RETURNS TEXT AS $$
  SELECT department FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

-- Enforces branch isolation for HODs while allowing Faculty/Principal/Super Admin cohort visibility
CREATE OR REPLACE FUNCTION public.can_access_student(p_student_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  v_caller_role user_role;
  v_caller_dept TEXT;
  v_student_dept TEXT;
BEGIN
  IF auth.uid() IS NULL OR p_student_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF p_student_id = auth.uid() THEN
    RETURN TRUE;
  END IF;

  SELECT role, department INTO v_caller_role, v_caller_dept
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role IN ('faculty', 'principal', 'super_admin') THEN
    RETURN TRUE;
  END IF;

  IF v_caller_role = 'hod' THEN
    SELECT department INTO v_student_dept
    FROM public.profiles
    WHERE id = p_student_id;

    RETURN public.normalize_dept_key(v_caller_dept) <> ''
       AND public.normalize_dept_key(v_caller_dept) = public.normalize_dept_key(v_student_dept);
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 2. PREVENT PRIVILEGE ESCALATION ON AUTH & PROFILE INSERT / UPDATE
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
  v_approved public.approved_users%ROWTYPE;
  v_role public.profiles.role%TYPE := 'student';
  v_name TEXT;
  v_dept TEXT := 'Computer Science & Engineering';
  v_batch TEXT := '2025 - 2029';
  v_forum TEXT := 'Elite Placement Forum';
  v_email_verified BOOLEAN := FALSE;
BEGIN
  v_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    initcap(split_part(NEW.email, '@', 1))
  );

  v_email_verified := (
    NEW.email_confirmed_at IS NOT NULL
    OR COALESCE(LOWER(NEW.raw_user_meta_data->>'email_verified'), 'false') = 'true'
  );

  SELECT * INTO v_approved
  FROM public.approved_users
  WHERE LOWER(email) = LOWER(TRIM(NEW.email));

  -- Institutional allowlist privilege resolution only takes effect for verified emails
  IF FOUND AND v_email_verified THEN
    v_role := v_approved.role;
    v_dept := COALESCE(v_approved.department, 'Administration');
    v_batch := COALESCE(v_approved.batch_year, '2025 - 2029');
    v_forum := COALESCE(v_approved.forum_name, 'Elite Placement Forum');
  ELSE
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

  INSERT INTO public.profiles (
    id, email, role, full_name, avatar_url, roll_no, department, batch_year, forum_name,
    onboarding_completed, whatsapp_opt_in
  ) VALUES (
    NEW.id,
    LOWER(TRIM(NEW.email)),
    v_role,
    v_name,
    NEW.raw_user_meta_data->>'avatar_url',
    NULL,
    v_dept,
    v_batch,
    v_forum,
    CASE WHEN v_role IN ('faculty', 'hod', 'principal', 'super_admin') THEN TRUE ELSE FALSE END,
    FALSE
  )
  ON CONFLICT (id) DO UPDATE SET
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
    department = COALESCE(public.profiles.department, EXCLUDED.department),
    updated_at = NOW();

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.check_student_profile_insert()
RETURNS TRIGGER AS $$
DECLARE
  v_auth_email TEXT;
  v_auth_confirmed BOOLEAN := FALSE;
  v_approved_role user_role;
  v_approved_dept TEXT;
BEGIN
  -- Trusted backend/service_role triggers preserve explicit server assignment
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_super_admin() AND NEW.id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Access Denied: Profile ID must match authenticated user ID';
  END IF;

  -- Retrieve trusted email and confirmation status strictly from auth.users
  SELECT email, (email_confirmed_at IS NOT NULL)
  INTO v_auth_email, v_auth_confirmed
  FROM auth.users
  WHERE id = auth.uid();

  IF v_auth_email IS NULL OR TRIM(v_auth_email) = '' THEN
    RAISE EXCEPTION 'Access Denied: Authenticated user record lacks a valid email';
  END IF;

  IF NOT public.is_super_admin() AND LOWER(TRIM(COALESCE(NEW.email, ''))) IS DISTINCT FROM LOWER(TRIM(v_auth_email)) THEN
    RAISE EXCEPTION 'Access Denied: Profile email must match authenticated user email';
  END IF;

  IF NOT public.is_super_admin() THEN
    NEW.email := LOWER(TRIM(v_auth_email));
  END IF;

  SELECT role, department INTO v_approved_role, v_approved_dept
  FROM public.approved_users
  WHERE LOWER(email) = LOWER(TRIM(v_auth_email));

  IF public.is_super_admin() THEN
    RETURN NEW;
  ELSIF COALESCE(v_auth_confirmed, FALSE) THEN
    NEW.role := COALESCE(v_approved_role, 'student'::user_role);
    IF v_approved_dept IS NOT NULL AND v_approved_dept <> '' THEN
      NEW.department := v_approved_dept;
    END IF;
  ELSE
    NEW.role := 'student'::user_role;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_student_profile_insert ON public.profiles;
CREATE TRIGGER trg_protect_student_profile_insert
BEFORE INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.check_student_profile_insert();

CREATE OR REPLACE FUNCTION public.check_student_profile_update()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Access Denied: Only Super Admin can change account roles';
    END IF;
    IF LOWER(TRIM(COALESCE(NEW.email, ''))) IS DISTINCT FROM LOWER(TRIM(COALESCE(OLD.email, ''))) THEN
      RAISE EXCEPTION 'Access Denied: Account email cannot be altered';
    END IF;
    NEW.email := OLD.email;

    IF NOT public.is_faculty_mentor() AND OLD.onboarding_completed = TRUE THEN
      IF NEW.onboarding_completed IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Access Denied: Onboarding completion status cannot be reverted';
      END IF;
      IF NULLIF(UPPER(TRIM(COALESCE(NEW.roll_no, ''))), '') IS DISTINCT FROM NULLIF(UPPER(TRIM(COALESCE(OLD.roll_no, ''))), '') OR
         public.normalize_dept_key(NEW.department) IS DISTINCT FROM public.normalize_dept_key(OLD.department) OR
         NULLIF(LOWER(REGEXP_REPLACE(COALESCE(NEW.academic_year, ''), '\s+', '', 'g')), '') IS DISTINCT FROM NULLIF(LOWER(REGEXP_REPLACE(COALESCE(OLD.academic_year, ''), '\s+', '', 'g')), '') OR
         NULLIF(REGEXP_REPLACE(COALESCE(NEW.batch_year, ''), '\s+', '', 'g'), '') IS DISTINCT FROM NULLIF(REGEXP_REPLACE(COALESCE(OLD.batch_year, ''), '\s+', '', 'g'), '') OR
         NULLIF(LOWER(REGEXP_REPLACE(TRIM(COALESCE(NEW.forum_name, '')), '\s+', ' ', 'g')), '') IS DISTINCT FROM NULLIF(LOWER(REGEXP_REPLACE(TRIM(COALESCE(OLD.forum_name, '')), '\s+', ' ', 'g')), '') THEN
        RAISE EXCEPTION 'Access Denied: Academic identity and cohort fields cannot be modified after onboarding';
      END IF;

      -- Preserve canonical stored identity strings when unchanged up to whitespace/casing/aliases
      NEW.roll_no := OLD.roll_no;
      NEW.department := OLD.department;
      NEW.academic_year := OLD.academic_year;
      NEW.batch_year := OLD.batch_year;
      NEW.forum_name := OLD.forum_name;
    END IF;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_student_profile ON public.profiles;
CREATE TRIGGER trg_protect_student_profile
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.check_student_profile_update();

-- 3. STRICT CODING METRICS INTEGRITY & PORTFOLIO PROTECTION
-- Clients (including students) can NEVER insert or mutate verified coding metrics directly.
-- Trusted server-side sync workers using Supabase service_role (auth.uid() IS NULL) write verified stats.
CREATE OR REPLACE FUNCTION public.check_coding_profile_update()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_faculty_mentor() THEN
    IF TG_OP = 'INSERT' THEN
      -- Strip client-supplied numbers and auto_verified flags on client insert
      NEW.verification_status := CASE
        WHEN LOWER(COALESCE(NEW.platform, '')) = 'other' THEN 'self_reported'
        ELSE 'pending_verification'
      END;
      NEW.total_solved := 0;
      NEW.easy_solved := 0;
      NEW.medium_solved := 0;
      NEW.hard_solved := 0;
      NEW.rating := NULL;
      NEW.global_rank := NULL;
      NEW.repos_count := 0;
      NEW.contributions_count := 0;
      NEW.last_attempted_sync_at := NULL;
      NEW.last_successful_sync_at := NULL;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
        RAISE EXCEPTION 'Access Denied: Verification status is managed exclusively by server verification workers';
      END IF;
      IF NEW.total_solved IS DISTINCT FROM OLD.total_solved OR
         NEW.easy_solved IS DISTINCT FROM OLD.easy_solved OR
         NEW.medium_solved IS DISTINCT FROM OLD.medium_solved OR
         NEW.hard_solved IS DISTINCT FROM OLD.hard_solved OR
         NEW.rating IS DISTINCT FROM OLD.rating OR
         NEW.global_rank IS DISTINCT FROM OLD.global_rank OR
         NEW.repos_count IS DISTINCT FROM OLD.repos_count OR
         NEW.contributions_count IS DISTINCT FROM OLD.contributions_count OR
         NEW.last_attempted_sync_at IS DISTINCT FROM OLD.last_attempted_sync_at OR
         NEW.last_successful_sync_at IS DISTINCT FROM OLD.last_successful_sync_at THEN
        RAISE EXCEPTION 'Access Denied: Coding platform metrics cannot be written from client requests';
      END IF;
      -- Swapping handle/URL on standard platforms invalidates prior server verification and clears stale metrics
      IF LOWER(COALESCE(NEW.platform, '')) <> 'other'
         AND NEW.handle_or_url IS DISTINCT FROM OLD.handle_or_url THEN
        NEW.verification_status := 'pending_verification';
        NEW.total_solved := 0;
        NEW.easy_solved := 0;
        NEW.medium_solved := 0;
        NEW.hard_solved := 0;
        NEW.rating := NULL;
        NEW.global_rank := NULL;
        NEW.repos_count := 0;
        NEW.contributions_count := 0;
        NEW.last_attempted_sync_at := NULL;
        NEW.last_successful_sync_at := NULL;
      END IF;
    END IF;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_coding_profile ON public.coding_profiles;
CREATE TRIGGER trg_protect_coding_profile
BEFORE INSERT OR UPDATE ON public.coding_profiles
FOR EACH ROW EXECUTE FUNCTION public.check_coding_profile_update();

CREATE OR REPLACE FUNCTION public.check_participation_verification()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_faculty_mentor() THEN
    IF TG_OP = 'UPDATE' THEN
      IF NEW.student_id IS DISTINCT FROM OLD.student_id THEN
        RAISE EXCEPTION 'Access Denied: Participation ownership cannot be reassigned';
      END IF;
      IF NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id OR
         NEW.participation_type IS DISTINCT FROM OLD.participation_type THEN
        RAISE EXCEPTION 'Access Denied: Opportunity link and category cannot be altered after creation';
      END IF;
    END IF;
    IF NEW.status = 'winner' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'winner') THEN
      RAISE EXCEPTION 'Access Denied: Winner status can only be granted by faculty';
    END IF;
    IF (TG_OP = 'INSERT' AND (NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL)) OR
       (TG_OP = 'UPDATE' AND (NEW.verified_by IS DISTINCT FROM OLD.verified_by OR NEW.verified_at IS DISTINCT FROM OLD.verified_at)) THEN
      RAISE EXCEPTION 'Access Denied: Verification metadata is restricted to faculty';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_participation ON public.opportunity_participations;
CREATE TRIGGER trg_protect_participation
BEFORE INSERT OR UPDATE ON public.opportunity_participations
FOR EACH ROW EXECUTE FUNCTION public.check_participation_verification();

CREATE OR REPLACE FUNCTION public.protect_mentor_verified_portfolio()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_faculty_mentor() THEN
    NEW.verified_by_mentor := FALSE;
    NEW.verifier_id := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_student_skills ON public.student_skills;
CREATE TRIGGER trg_protect_student_skills
BEFORE INSERT OR UPDATE ON public.student_skills
FOR EACH ROW EXECUTE FUNCTION public.protect_mentor_verified_portfolio();

DROP TRIGGER IF EXISTS trg_protect_student_projects ON public.student_projects;
CREATE TRIGGER trg_protect_student_projects
BEFORE INSERT OR UPDATE ON public.student_projects
FOR EACH ROW EXECUTE FUNCTION public.protect_mentor_verified_portfolio();

DROP TRIGGER IF EXISTS trg_protect_student_certs ON public.student_certifications;
CREATE TRIGGER trg_protect_student_certs
BEFORE INSERT OR UPDATE ON public.student_certifications
FOR EACH ROW EXECUTE FUNCTION public.protect_mentor_verified_portfolio();

-- 4. CONTROLLED SERVER-SIDE ALLOWLIST & ROLE PROVISIONING RPC (SUPER ADMIN ONLY)
CREATE OR REPLACE FUNCTION public.admin_manage_approved_user(
  p_action TEXT,
  p_email TEXT,
  p_role user_role DEFAULT 'faculty',
  p_department TEXT DEFAULT 'Computer Science & Engineering',
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_clean_email TEXT := LOWER(TRIM(p_email));
  v_target_profile UUID;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only Super Admin can manage institutional allowlist roles';
  END IF;

  IF v_clean_email = '' OR POSITION('@' IN v_clean_email) = 0 THEN
    RAISE EXCEPTION 'Validation Failed: Invalid email address';
  END IF;

  IF p_action = 'upsert' THEN
    INSERT INTO public.approved_users (email, role, department, notes)
    VALUES (v_clean_email, p_role, p_department, p_notes)
    ON CONFLICT (email) DO UPDATE SET
      role = EXCLUDED.role,
      department = EXCLUDED.department,
      notes = COALESCE(EXCLUDED.notes, public.approved_users.notes);

    SELECT id INTO v_target_profile FROM public.profiles WHERE LOWER(email) = v_clean_email;
    IF v_target_profile IS NOT NULL THEN
      UPDATE public.profiles
      SET role = p_role,
          department = COALESCE(NULLIF(p_department, ''), department),
          onboarding_completed = CASE WHEN p_role IN ('faculty', 'hod', 'principal', 'super_admin') THEN TRUE ELSE onboarding_completed END,
          updated_at = NOW()
      WHERE id = v_target_profile;
    END IF;
  ELSIF p_action = 'revoke' THEN
    IF EXISTS (SELECT 1 FROM public.profiles WHERE LOWER(email) = v_clean_email AND id = auth.uid()) THEN
      RAISE EXCEPTION 'Safety Guard: Super Admin cannot revoke own active account';
    END IF;
    DELETE FROM public.approved_users WHERE LOWER(email) = v_clean_email;
  ELSE
    RAISE EXCEPTION 'Unsupported action: %', p_action;
  END IF;

  INSERT INTO public.super_admin_audit_logs (admin_id, action, target_type, details)
  VALUES (
    auth.uid(),
    'approved_users_' || p_action,
    'approved_users',
    jsonb_build_object('email', v_clean_email, 'role', p_role, 'department', p_department)
  );

  RETURN jsonb_build_object('status', 'ok', 'email', v_clean_email, 'role', p_role);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.admin_manage_approved_user FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_manage_approved_user TO authenticated, service_role;

-- 5. LEAST-PRIVILEGE & DEPARTMENT-SCOPED RLS POLICIES

-- profiles
DROP POLICY IF EXISTS "Profiles read" ON public.profiles;
CREATE POLICY "Profiles read" ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.can_access_student(id));

DROP POLICY IF EXISTS "Profiles insert" ON public.profiles;
CREATE POLICY "Profiles insert" ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Profiles update" ON public.profiles;
CREATE POLICY "Profiles update" ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_super_admin())
  WITH CHECK (auth.uid() = id OR public.is_super_admin());

-- coding_profiles (HOD & Principal are read-only via can_access_student; students cannot DELETE verified rows)
DROP POLICY IF EXISTS "Coding profiles read" ON public.coding_profiles;
CREATE POLICY "Coding profiles read" ON public.coding_profiles FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Coding profiles insert" ON public.coding_profiles;
CREATE POLICY "Coding profiles insert" ON public.coding_profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = student_id OR public.is_faculty_mentor());

DROP POLICY IF EXISTS "Coding profiles update" ON public.coding_profiles;
CREATE POLICY "Coding profiles update" ON public.coding_profiles FOR UPDATE TO authenticated
  USING (auth.uid() = student_id OR public.is_faculty_mentor())
  WITH CHECK (auth.uid() = student_id OR public.is_faculty_mentor());

DROP POLICY IF EXISTS "Coding profiles delete" ON public.coding_profiles;
CREATE POLICY "Coding profiles delete" ON public.coding_profiles FOR DELETE TO authenticated
  USING (
    (auth.uid() = student_id AND verification_status <> 'auto_verified')
    OR public.is_faculty_mentor()
  );

-- Telemetry tables: enforce department isolation for HODs instead of global bypass
DROP POLICY IF EXISTS "Coverage windows read" ON public.platform_coverage_windows;
CREATE POLICY "Coverage windows read" ON public.platform_coverage_windows FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Submissions read" ON public.coding_submissions;
CREATE POLICY "Submissions read" ON public.coding_submissions FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Daily activity read" ON public.daily_activity;
CREATE POLICY "Daily activity read" ON public.daily_activity FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Streaks read" ON public.student_streaks;
CREATE POLICY "Streaks read" ON public.student_streaks FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Sync jobs read" ON public.platform_sync_jobs;
CREATE POLICY "Sync jobs read" ON public.platform_sync_jobs FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Sync logs read" ON public.platform_sync_logs;
CREATE POLICY "Sync logs read" ON public.platform_sync_logs FOR SELECT TO authenticated
  USING (public.is_faculty_mentor() OR public.is_principal());

DROP POLICY IF EXISTS "Metric snapshots read" ON public.metric_snapshots;
CREATE POLICY "Metric snapshots read" ON public.metric_snapshots FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Student activity logs read" ON public.student_activity_logs;
CREATE POLICY "Student activity logs read" ON public.student_activity_logs FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

-- academic_records
DROP POLICY IF EXISTS "Students read own academic records" ON public.academic_records;
CREATE POLICY "Students read own academic records" ON public.academic_records FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Faculty manage academic records" ON public.academic_records;
CREATE POLICY "Faculty manage academic records" ON public.academic_records FOR ALL TO authenticated
  USING (public.is_faculty_mentor())
  WITH CHECK (public.is_faculty_mentor());

-- student_skills
DROP POLICY IF EXISTS "Student skills read" ON public.student_skills;
CREATE POLICY "Student skills read" ON public.student_skills FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Student skills insert own" ON public.student_skills;
CREATE POLICY "Student skills insert own" ON public.student_skills FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_faculty_mentor());

DROP POLICY IF EXISTS "Student skills update" ON public.student_skills;
CREATE POLICY "Student skills update" ON public.student_skills FOR UPDATE TO authenticated
  USING (student_id = auth.uid() OR public.is_faculty_mentor())
  WITH CHECK (student_id = auth.uid() OR public.is_faculty_mentor());

DROP POLICY IF EXISTS "Student skills delete" ON public.student_skills;
CREATE POLICY "Student skills delete" ON public.student_skills FOR DELETE TO authenticated
  USING (student_id = auth.uid() OR public.is_faculty_mentor());

-- student_projects
DROP POLICY IF EXISTS "Student projects read" ON public.student_projects;
CREATE POLICY "Student projects read" ON public.student_projects FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Student projects write" ON public.student_projects;
CREATE POLICY "Student projects write" ON public.student_projects FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_faculty_mentor());

DROP POLICY IF EXISTS "Student projects update" ON public.student_projects;
CREATE POLICY "Student projects update" ON public.student_projects FOR UPDATE TO authenticated
  USING (student_id = auth.uid() OR public.is_faculty_mentor())
  WITH CHECK (student_id = auth.uid() OR public.is_faculty_mentor());

DROP POLICY IF EXISTS "Student projects delete" ON public.student_projects;
CREATE POLICY "Student projects delete" ON public.student_projects FOR DELETE TO authenticated
  USING (student_id = auth.uid() OR public.is_faculty_mentor());

-- student_certifications
DROP POLICY IF EXISTS "Student certs read" ON public.student_certifications;
CREATE POLICY "Student certs read" ON public.student_certifications FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Student certs insert" ON public.student_certifications;
CREATE POLICY "Student certs insert" ON public.student_certifications FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_faculty_mentor());

DROP POLICY IF EXISTS "Student certs update" ON public.student_certifications;
CREATE POLICY "Student certs update" ON public.student_certifications FOR UPDATE TO authenticated
  USING (student_id = auth.uid() OR public.is_faculty_mentor())
  WITH CHECK (student_id = auth.uid() OR public.is_faculty_mentor());

DROP POLICY IF EXISTS "Student certs delete" ON public.student_certifications;
CREATE POLICY "Student certs delete" ON public.student_certifications FOR DELETE TO authenticated
  USING (student_id = auth.uid() OR public.is_faculty_mentor());

-- student_achievements
DROP POLICY IF EXISTS "Student achievements read" ON public.student_achievements;
CREATE POLICY "Student achievements read" ON public.student_achievements FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Student achievements submit" ON public.student_achievements;
CREATE POLICY "Student achievements submit" ON public.student_achievements FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() AND status = 'pending_verification' AND verified_by IS NULL);

DROP POLICY IF EXISTS "Student achievements edit pending" ON public.student_achievements;
CREATE POLICY "Student achievements edit pending" ON public.student_achievements FOR UPDATE TO authenticated
  USING (student_id = auth.uid() AND status = 'pending_verification')
  WITH CHECK (student_id = auth.uid() AND status = 'pending_verification' AND verified_by IS NULL);

DROP POLICY IF EXISTS "Faculty review achievements" ON public.student_achievements;
CREATE POLICY "Faculty review achievements" ON public.student_achievements FOR ALL TO authenticated
  USING (public.is_faculty_mentor())
  WITH CHECK (public.is_faculty_mentor());

-- opportunities & opportunity_verifications
DROP POLICY IF EXISTS "Opportunities read" ON public.opportunities;
CREATE POLICY "Opportunities read" ON public.opportunities FOR SELECT TO authenticated
  USING (public.is_institutional_staff() OR status = 'approved');

DROP POLICY IF EXISTS "Opportunities faculty write" ON public.opportunities;
CREATE POLICY "Opportunities faculty write" ON public.opportunities FOR ALL TO authenticated
  USING (public.is_faculty_mentor())
  WITH CHECK (public.is_faculty_mentor());

DROP POLICY IF EXISTS "Opp verifications read" ON public.opportunity_verifications;
CREATE POLICY "Opp verifications read" ON public.opportunity_verifications FOR SELECT TO authenticated
  USING (public.is_institutional_staff());

DROP POLICY IF EXISTS "Opp verifications faculty write" ON public.opportunity_verifications;
CREATE POLICY "Opp verifications faculty write" ON public.opportunity_verifications FOR INSERT TO authenticated
  WITH CHECK (public.is_faculty_mentor() AND verified_by = auth.uid());

-- opportunity_participations (department-scoped reads; student self-ownership with WITH CHECK; faculty verify only)
DROP POLICY IF EXISTS "Participations read" ON public.opportunity_participations;
CREATE POLICY "Participations read" ON public.opportunity_participations FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Participations student insert" ON public.opportunity_participations;
CREATE POLICY "Participations student insert" ON public.opportunity_participations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "Participations student update" ON public.opportunity_participations;
CREATE POLICY "Participations student update" ON public.opportunity_participations FOR UPDATE TO authenticated
  USING (auth.uid() = student_id)
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "Participations faculty manage" ON public.opportunity_participations;
CREATE POLICY "Participations faculty manage" ON public.opportunity_participations FOR ALL TO authenticated
  USING (public.is_faculty_mentor())
  WITH CHECK (public.is_faculty_mentor());

-- commands, command_assignments & command_comments
DROP POLICY IF EXISTS "Commands read" ON public.commands;
CREATE POLICY "Commands read" ON public.commands FOR SELECT TO authenticated
  USING (
    public.is_faculty_mentor()
    OR public.is_principal()
    OR (public.is_hod() AND (
      target_type = 'all'
      OR (target_type = 'department' AND target_department IS NOT NULL AND public.normalize_dept_key(target_department) = public.normalize_dept_key(public.get_auth_department()))
      OR (target_student_id IS NOT NULL AND public.can_access_student(target_student_id))
      OR EXISTS (
        SELECT 1 FROM public.command_assignments ca
        WHERE ca.command_id = commands.id AND public.can_access_student(ca.student_id)
      )
    ))
    OR target_type = 'all'
    OR target_student_id = auth.uid()
    OR (target_type = 'department' AND target_department IS NOT NULL AND public.normalize_dept_key(target_department) = public.normalize_dept_key(public.get_auth_department()))
    OR EXISTS (SELECT 1 FROM public.command_assignments ca WHERE ca.command_id = commands.id AND ca.student_id = auth.uid())
  );

DROP POLICY IF EXISTS "Commands faculty write" ON public.commands;
CREATE POLICY "Commands faculty write" ON public.commands FOR ALL TO authenticated
  USING (public.is_faculty_mentor())
  WITH CHECK (public.is_faculty_mentor());

DROP POLICY IF EXISTS "Commands hod write" ON public.commands;
CREATE POLICY "Commands hod write" ON public.commands FOR INSERT TO authenticated
  WITH CHECK (
    public.is_hod()
    AND assigned_by = auth.uid()
    AND (
      (
        target_type = 'department'
        AND target_department IS NOT NULL
        AND public.normalize_dept_key(target_department) = public.normalize_dept_key(public.get_auth_department())
        AND target_student_id IS NULL
      )
      OR (
        target_type IN ('individual', 'selected')
        AND target_student_id IS NOT NULL
        AND public.can_access_student(target_student_id)
        AND (target_department IS NULL OR public.normalize_dept_key(target_department) = public.normalize_dept_key(public.get_auth_department()))
      )
    )
  );

DROP POLICY IF EXISTS "Assignments read" ON public.command_assignments;
CREATE POLICY "Assignments read" ON public.command_assignments FOR SELECT TO authenticated
  USING (public.can_access_student(student_id));

DROP POLICY IF EXISTS "Assignments student insert" ON public.command_assignments;
CREATE POLICY "Assignments student insert" ON public.command_assignments FOR INSERT TO authenticated
  WITH CHECK (
    (auth.uid() = student_id AND EXISTS (
      SELECT 1 FROM public.commands c
      WHERE c.id = command_id
        AND (c.target_type = 'all' OR c.target_student_id = auth.uid() OR (c.target_type = 'department' AND public.normalize_dept_key(c.target_department) = public.normalize_dept_key(public.get_auth_department())))
    ))
    OR public.is_faculty_mentor()
    OR (public.is_hod() AND public.can_access_student(student_id))
  );

DROP POLICY IF EXISTS "Assignments student update" ON public.command_assignments;
CREATE POLICY "Assignments student update" ON public.command_assignments FOR UPDATE TO authenticated
  USING (auth.uid() = student_id)
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "Assignments faculty write" ON public.command_assignments;
CREATE POLICY "Assignments faculty write" ON public.command_assignments FOR ALL TO authenticated
  USING (public.is_faculty_mentor())
  WITH CHECK (public.is_faculty_mentor());

DROP POLICY IF EXISTS "Comments read" ON public.command_comments;
CREATE POLICY "Comments read" ON public.command_comments FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.command_assignments ca
      WHERE ca.id = assignment_id AND public.can_access_student(ca.student_id)
    )
  );

DROP POLICY IF EXISTS "Comments insert" ON public.command_comments;
CREATE POLICY "Comments insert" ON public.command_comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid() AND (
      public.is_faculty_mentor() OR
      EXISTS (
        SELECT 1 FROM public.command_assignments ca
        WHERE ca.id = assignment_id AND public.can_access_student(ca.student_id)
      )
    )
  );

-- announcements & report_exports
DROP POLICY IF EXISTS "Announcements read" ON public.announcements;
CREATE POLICY "Announcements read" ON public.announcements FOR SELECT TO authenticated
  USING (
    public.is_institutional_staff()
    OR (target_audience IN ('all', 'students') AND (scheduled_for IS NULL OR scheduled_for <= NOW()))
  );

DROP POLICY IF EXISTS "Announcements faculty write" ON public.announcements;
CREATE POLICY "Announcements faculty write" ON public.announcements FOR ALL TO authenticated
  USING (public.is_faculty_mentor() OR (public.is_hod() AND author_id = auth.uid()))
  WITH CHECK (public.is_faculty_mentor() OR (public.is_hod() AND author_id = auth.uid()));

DROP POLICY IF EXISTS "Report exports faculty manage" ON public.report_exports;
CREATE POLICY "Report exports faculty manage" ON public.report_exports FOR ALL TO authenticated
  USING (public.is_super_admin() OR (public.is_institutional_staff() AND exported_by = auth.uid()))
  WITH CHECK (public.is_super_admin() OR (public.is_institutional_staff() AND exported_by = auth.uid()));

-- notifications: deduplicate overlapping baseline/hotfix policies into canonical least-privilege set
DROP POLICY IF EXISTS "Notifications read" ON public.notifications;
DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Notifications read" ON public.notifications FOR SELECT TO authenticated
  USING (auth.uid() = recipient_id);

DROP POLICY IF EXISTS "Notifications update read status" ON public.notifications;
DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Notifications update read status" ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = recipient_id)
  WITH CHECK (auth.uid() = recipient_id);

DROP POLICY IF EXISTS "Notifications faculty insert" ON public.notifications;
CREATE POLICY "Notifications faculty insert" ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (
    public.is_faculty_mentor()
    OR (public.is_hod() AND public.can_access_student(recipient_id))
  );

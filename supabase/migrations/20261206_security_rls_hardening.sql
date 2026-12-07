-- ============================================================================
-- ELITE TRACK — PHASE 2 SECURITY & LEAST-PRIVILEGE RLS HARDENING MIGRATION
-- Timestamp: 2026-12-06
-- IMPORTANT: REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
--            This script is non-destructive (no DROP TABLE, no DELETE of user rows)
--            and preserves existing Super Admin (smslgr2512@gmail.com), Faculty,
--            HOD, Principal, and Student accounts.
-- ============================================================================

-- 1. NORMALIZATION & ROLE AUTHORIZATION HELPERS
CREATE OR REPLACE FUNCTION public.normalize_dept_key(p_dept TEXT)
RETURNS TEXT AS $$
DECLARE
  v_clean TEXT;
BEGIN
  v_clean := LOWER(REGEXP_REPLACE(COALESCE(p_dept, ''), '[^a-zA-Z0-9]', '', 'g'));
  IF v_clean = '' THEN
    RETURN '';
  ELSIF v_clean LIKE '%cse%' OR v_clean LIKE '%computerscience%' THEN
    RETURN 'cse';
  ELSIF v_clean = 'it' OR v_clean LIKE '%informationtechnology%' THEN
    RETURN 'it';
  ELSIF v_clean LIKE '%aids%' OR v_clean LIKE '%artificialintelligence%' OR v_clean LIKE '%datascience%' THEN
    RETURN 'aids';
  END IF;
  RETURN v_clean;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION public.is_faculty_or_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('faculty', 'hod', 'principal', 'super_admin')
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

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'super_admin'
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

-- Enforces branch isolation for HODs while allowing Faculty/Principal/Super Admin cohort visibility
CREATE OR REPLACE FUNCTION public.can_access_student(p_student_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  v_caller_role user_role;
  v_caller_dept TEXT;
  v_student_dept TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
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

-- 2. PREVENT PRIVILEGE ESCALATION ON PROFILE INSERT & UPDATE
CREATE OR REPLACE FUNCTION public.check_student_profile_insert()
RETURNS TRIGGER AS $$
DECLARE
  v_approved_role user_role;
  v_approved_dept TEXT;
BEGIN
  -- Trusted backend/trigger or Super Admin preserves explicit assignment
  IF auth.uid() IS NULL OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  -- Direct client inserts can NEVER assign privileged roles; derive solely from approved_users or 'student'
  SELECT role, department INTO v_approved_role, v_approved_dept
  FROM public.approved_users
  WHERE LOWER(email) = LOWER(NEW.email);

  NEW.role := COALESCE(v_approved_role, 'student'::user_role);
  IF v_approved_dept IS NOT NULL AND v_approved_dept <> '' THEN
    NEW.department := v_approved_dept;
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
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Access Denied: Account email cannot be altered';
    END IF;
    IF NOT public.is_faculty_mentor() AND OLD.onboarding_completed = TRUE AND (
       NEW.roll_no IS DISTINCT FROM OLD.roll_no OR
       NEW.department IS DISTINCT FROM OLD.department OR
       NEW.academic_year IS DISTINCT FROM OLD.academic_year) THEN
      RAISE EXCEPTION 'Access Denied: Academic identity fields cannot be modified after onboarding';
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

-- 3. PROTECT CODING VERIFICATION BADGES, PORTFOLIO VERIFICATION & PARTICIPATIONS
-- Prevents students from self-granting 'auto_verified' badges or altering verified records,
-- while preserving client self-reported handle onboarding until server sync worker takes over.
CREATE OR REPLACE FUNCTION public.check_coding_profile_update()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_faculty_mentor() THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.verification_status = 'auto_verified' THEN
        NEW.verification_status := 'pending_verification';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.verification_status = 'auto_verified' AND OLD.verification_status IS DISTINCT FROM 'auto_verified' THEN
        RAISE EXCEPTION 'Access Denied: Auto-verified badge can only be assigned by backend verification workers';
      END IF;
      IF OLD.verification_status = 'auto_verified' AND (
         NEW.total_solved IS DISTINCT FROM OLD.total_solved OR
         NEW.easy_solved IS DISTINCT FROM OLD.easy_solved OR
         NEW.medium_solved IS DISTINCT FROM OLD.medium_solved OR
         NEW.hard_solved IS DISTINCT FROM OLD.hard_solved OR
         NEW.rating IS DISTINCT FROM OLD.rating OR
         NEW.global_rank IS DISTINCT FROM OLD.global_rank OR
         NEW.repos_count IS DISTINCT FROM OLD.repos_count OR
         NEW.contributions_count IS DISTINCT FROM OLD.contributions_count) THEN
        RAISE EXCEPTION 'Access Denied: Verified platform metrics cannot be manually overwritten';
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

-- Prevent students from marking their own skills/projects/certifications as mentor-verified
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

    -- Sync existing profile row if user already registered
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

-- 5. LEAST-PRIVILEGE RLS POLICIES FOR PROFILES, COMMANDS & MISSING TABLES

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

-- coding_profiles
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

-- opportunity_verifications & opportunities
DROP POLICY IF EXISTS "Opp verifications read" ON public.opportunity_verifications;
CREATE POLICY "Opp verifications read" ON public.opportunity_verifications FOR SELECT TO authenticated
  USING (public.is_faculty_or_admin());

DROP POLICY IF EXISTS "Opp verifications faculty write" ON public.opportunity_verifications;
CREATE POLICY "Opp verifications faculty write" ON public.opportunity_verifications FOR INSERT TO authenticated
  WITH CHECK (public.is_faculty_mentor() AND verified_by = auth.uid());

-- commands & command_assignments (allow students to view & reply cleanly to directives scoped to them)
DROP POLICY IF EXISTS "Commands read" ON public.commands;
CREATE POLICY "Commands read" ON public.commands FOR SELECT TO authenticated
  USING (
    public.is_faculty_or_admin()
    OR target_type = 'all'
    OR target_student_id = auth.uid()
    OR (target_type = 'department' AND public.normalize_dept_key(target_department) = public.normalize_dept_key(public.get_auth_department()))
    OR EXISTS (SELECT 1 FROM public.command_assignments ca WHERE ca.command_id = commands.id AND ca.student_id = auth.uid())
  );

DROP POLICY IF EXISTS "Commands faculty write" ON public.commands;
CREATE POLICY "Commands faculty write" ON public.commands FOR ALL TO authenticated
  USING (public.is_faculty_or_admin())
  WITH CHECK (public.is_faculty_or_admin());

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
    OR public.is_faculty_or_admin()
  );

DROP POLICY IF EXISTS "Assignments student update" ON public.command_assignments;
CREATE POLICY "Assignments student update" ON public.command_assignments FOR UPDATE TO authenticated
  USING (auth.uid() = student_id)
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "Assignments faculty write" ON public.command_assignments;
CREATE POLICY "Assignments faculty write" ON public.command_assignments FOR ALL TO authenticated
  USING (public.is_faculty_mentor())
  WITH CHECK (public.is_faculty_mentor());

-- notifications (only faculty/leadership can insert; recipients can only read/update their own)
DROP POLICY IF EXISTS "Notifications faculty insert" ON public.notifications;
CREATE POLICY "Notifications faculty insert" ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (public.is_faculty_or_admin());

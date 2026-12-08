-- ============================================================================
-- ROLLBACK SCRIPT FOR 20261206_security_rls_hardening.sql (Phase 2.2)
-- Safe execution order:
--   1. Drop Phase 2.x policies and triggers FIRST (before dropping functions).
--   2. Restore baseline triggers, handle_new_auth_user() (with batch_year/forum_name),
--      is_faculty_or_admin(), and pre-existing get_auth_department(), then drop Phase 2.x helpers.
--   3. Recreate baseline schema.sql policies (including Participations student policies)
--      plus safe non-locking policies for extension tables.
--
-- NON-REVERSIBLE DATA NOTE:
--   DDL rollback restores policies, triggers, and functions only. Existing rows modified
--   earlier (e.g., approved_users updates via admin_manage_approved_user, coding_profiles
--   status transitions, or super_admin_audit_logs entries) are preserved and must be
--   reviewed/reverted manually if needed.
-- ============================================================================

-- STEP 1: DROP DEPENDENT POLICIES & TRIGGERS BEFORE FUNCTIONS
DROP TRIGGER IF EXISTS trg_protect_student_profile_insert ON public.profiles;
DROP TRIGGER IF EXISTS trg_protect_student_skills ON public.student_skills;
DROP TRIGGER IF EXISTS trg_protect_student_projects ON public.student_projects;
DROP TRIGGER IF EXISTS trg_protect_student_certs ON public.student_certifications;

-- Drop hardened policies that depend on Phase 2.1 helpers (can_access_student, is_faculty_mentor, is_hod, is_principal, is_institutional_staff, get_auth_department, normalize_dept_key)
DROP POLICY IF EXISTS "Profiles read" ON public.profiles;
DROP POLICY IF EXISTS "Profiles insert" ON public.profiles;
DROP POLICY IF EXISTS "Profiles update" ON public.profiles;

DROP POLICY IF EXISTS "Coding profiles read" ON public.coding_profiles;
DROP POLICY IF EXISTS "Coding profiles insert" ON public.coding_profiles;
DROP POLICY IF EXISTS "Coding profiles update" ON public.coding_profiles;
DROP POLICY IF EXISTS "Coding profiles delete" ON public.coding_profiles;

DROP POLICY IF EXISTS "Coverage windows read" ON public.platform_coverage_windows;
DROP POLICY IF EXISTS "Submissions read" ON public.coding_submissions;
DROP POLICY IF EXISTS "Daily activity read" ON public.daily_activity;
DROP POLICY IF EXISTS "Streaks read" ON public.student_streaks;
DROP POLICY IF EXISTS "Sync jobs read" ON public.platform_sync_jobs;
DROP POLICY IF EXISTS "Sync logs read" ON public.platform_sync_logs;
DROP POLICY IF EXISTS "Metric snapshots read" ON public.metric_snapshots;
DROP POLICY IF EXISTS "Student activity logs read" ON public.student_activity_logs;

DROP POLICY IF EXISTS "Students read own academic records" ON public.academic_records;
DROP POLICY IF EXISTS "Faculty manage academic records" ON public.academic_records;

DROP POLICY IF EXISTS "Student skills read" ON public.student_skills;
DROP POLICY IF EXISTS "Student skills insert own" ON public.student_skills;
DROP POLICY IF EXISTS "Student skills update" ON public.student_skills;
DROP POLICY IF EXISTS "Student skills delete" ON public.student_skills;

DROP POLICY IF EXISTS "Student projects read" ON public.student_projects;
DROP POLICY IF EXISTS "Student projects write" ON public.student_projects;
DROP POLICY IF EXISTS "Student projects update" ON public.student_projects;
DROP POLICY IF EXISTS "Student projects delete" ON public.student_projects;

DROP POLICY IF EXISTS "Student certs read" ON public.student_certifications;
DROP POLICY IF EXISTS "Student certs insert" ON public.student_certifications;
DROP POLICY IF EXISTS "Student certs update" ON public.student_certifications;
DROP POLICY IF EXISTS "Student certs delete" ON public.student_certifications;

DROP POLICY IF EXISTS "Student achievements read" ON public.student_achievements;
DROP POLICY IF EXISTS "Student achievements submit" ON public.student_achievements;
DROP POLICY IF EXISTS "Student achievements edit pending" ON public.student_achievements;
DROP POLICY IF EXISTS "Faculty review achievements" ON public.student_achievements;

DROP POLICY IF EXISTS "Opportunities read" ON public.opportunities;
DROP POLICY IF EXISTS "Opportunities faculty write" ON public.opportunities;
DROP POLICY IF EXISTS "Opp verifications read" ON public.opportunity_verifications;
DROP POLICY IF EXISTS "Opp verifications faculty write" ON public.opportunity_verifications;

DROP POLICY IF EXISTS "Participations read" ON public.opportunity_participations;
DROP POLICY IF EXISTS "Participations student insert" ON public.opportunity_participations;
DROP POLICY IF EXISTS "Participations student update" ON public.opportunity_participations;
DROP POLICY IF EXISTS "Participations faculty manage" ON public.opportunity_participations;

DROP POLICY IF EXISTS "Commands read" ON public.commands;
DROP POLICY IF EXISTS "Commands faculty write" ON public.commands;
DROP POLICY IF EXISTS "Commands hod write" ON public.commands;
DROP POLICY IF EXISTS "Assignments read" ON public.command_assignments;
DROP POLICY IF EXISTS "Assignments student insert" ON public.command_assignments;
DROP POLICY IF EXISTS "Assignments student update" ON public.command_assignments;
DROP POLICY IF EXISTS "Assignments faculty write" ON public.command_assignments;
DROP POLICY IF EXISTS "Comments read" ON public.command_comments;
DROP POLICY IF EXISTS "Comments insert" ON public.command_comments;

DROP POLICY IF EXISTS "Announcements read" ON public.announcements;
DROP POLICY IF EXISTS "Announcements faculty write" ON public.announcements;
DROP POLICY IF EXISTS "Report exports faculty manage" ON public.report_exports;

DROP POLICY IF EXISTS "Notifications read" ON public.notifications;
DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Notifications update read status" ON public.notifications;
DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Notifications faculty insert" ON public.notifications;

-- STEP 2: RESTORE BASELINE HELPERS & TRIGGERS, THEN DROP PHASE 2.1 FUNCTIONS
CREATE OR REPLACE FUNCTION public.is_faculty_or_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('faculty', 'super_admin')
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.check_student_profile_update()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT public.is_faculty_or_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Access Denied: Students cannot modify their role';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Access Denied: Email is verified and immutable';
    END IF;
    IF OLD.onboarding_completed = TRUE AND (
       NEW.roll_no IS DISTINCT FROM OLD.roll_no OR
       NEW.department IS DISTINCT FROM OLD.department OR
       NEW.academic_year IS DISTINCT FROM OLD.academic_year) THEN
      RAISE EXCEPTION 'Access Denied: Academic identity fields cannot be modified after onboarding';
    END IF;
  END IF;
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_student_profile ON public.profiles;
CREATE TRIGGER trg_protect_student_profile
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.check_student_profile_update();

CREATE OR REPLACE FUNCTION public.check_coding_profile_update()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT public.is_faculty_or_admin() THEN
    IF NEW.total_solved IS DISTINCT FROM OLD.total_solved OR
       NEW.easy_solved IS DISTINCT FROM OLD.easy_solved OR
       NEW.medium_solved IS DISTINCT FROM OLD.medium_solved OR
       NEW.hard_solved IS DISTINCT FROM OLD.hard_solved OR
       NEW.rating IS DISTINCT FROM OLD.rating OR
       NEW.global_rank IS DISTINCT FROM OLD.global_rank OR
       NEW.repos_count IS DISTINCT FROM OLD.repos_count OR
       NEW.contributions_count IS DISTINCT FROM OLD.contributions_count OR
       NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
      RAISE EXCEPTION 'Access Denied: Metrics and verification status are updated exclusively by server-side workers';
    END IF;
  END IF;
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_coding_profile ON public.coding_profiles;
CREATE TRIGGER trg_protect_coding_profile
BEFORE UPDATE ON public.coding_profiles
FOR EACH ROW EXECUTE FUNCTION public.check_coding_profile_update();

CREATE OR REPLACE FUNCTION public.check_participation_verification()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT public.is_faculty_or_admin() THEN
    IF NEW.status = 'winner' AND OLD.status != 'winner' THEN
      RAISE EXCEPTION 'Access Denied: Winner status can only be granted by faculty';
    END IF;
    IF NEW.verified_by IS DISTINCT FROM OLD.verified_by OR
       NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
      RAISE EXCEPTION 'Access Denied: Verification timestamps are restricted to faculty';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_participation ON public.opportunity_participations;
CREATE TRIGGER trg_protect_participation
BEFORE UPDATE ON public.opportunity_participations
FOR EACH ROW EXECUTE FUNCTION public.check_participation_verification();

CREATE OR REPLACE FUNCTION public.get_auth_department()
RETURNS TEXT AS $$
DECLARE
  v_dept TEXT;
BEGIN
  SELECT department INTO v_dept FROM public.profiles WHERE id = auth.uid();
  RETURN COALESCE(v_dept, '');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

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
  v_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    initcap(split_part(NEW.email, '@', 1))
  );

  SELECT * INTO v_approved
  FROM public.approved_users
  WHERE LOWER(email) = LOWER(NEW.email);

  IF FOUND THEN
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
    LOWER(NEW.email),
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

-- Drop Phase 2.x functions safely now that all dependent triggers and policies are gone.
-- Pre-existing get_auth_department() from RUN_THIS_IN_SUPABASE.sql is preserved above.
DROP FUNCTION IF EXISTS public.check_student_profile_insert();
DROP FUNCTION IF EXISTS public.protect_mentor_verified_portfolio();
DROP FUNCTION IF EXISTS public.admin_manage_approved_user(TEXT, TEXT, user_role, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.can_access_student(UUID);
DROP FUNCTION IF EXISTS public.is_faculty_mentor();
DROP FUNCTION IF EXISTS public.is_hod();
DROP FUNCTION IF EXISTS public.is_principal();
DROP FUNCTION IF EXISTS public.is_institutional_staff();
DROP FUNCTION IF EXISTS public.normalize_dept_key(TEXT);

-- STEP 3: RESTORE BASELINE schema.sql POLICIES + SAFE FALLBACK POLICIES FOR RLS TABLES
CREATE POLICY "Profiles read" ON public.profiles FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = id);
CREATE POLICY "Profiles insert" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Profiles update" ON public.profiles FOR UPDATE USING (auth.uid() = id OR public.is_super_admin());

CREATE POLICY "Coding profiles read" ON public.coding_profiles FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Coding profiles insert" ON public.coding_profiles FOR INSERT WITH CHECK (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Coding profiles update" ON public.coding_profiles FOR UPDATE USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Coding profiles delete" ON public.coding_profiles FOR DELETE USING (auth.uid() = student_id OR public.is_faculty_or_admin());

CREATE POLICY "Coverage windows read" ON public.platform_coverage_windows FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Submissions read" ON public.coding_submissions FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Daily activity read" ON public.daily_activity FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Streaks read" ON public.student_streaks FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Sync jobs read" ON public.platform_sync_jobs FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Sync logs read" ON public.platform_sync_logs FOR SELECT USING (public.is_faculty_or_admin());
CREATE POLICY "Metric snapshots read" ON public.metric_snapshots FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Student activity logs read" ON public.student_activity_logs FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);

CREATE POLICY "Commands read" ON public.commands FOR SELECT USING (
  public.is_faculty_or_admin() OR target_type = 'all' OR
  EXISTS (SELECT 1 FROM public.command_assignments WHERE command_id = commands.id AND student_id = auth.uid())
);
CREATE POLICY "Commands faculty write" ON public.commands FOR ALL USING (public.is_faculty_or_admin());

CREATE POLICY "Assignments read" ON public.command_assignments FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Assignments student update" ON public.command_assignments FOR UPDATE USING (auth.uid() = student_id);
CREATE POLICY "Assignments faculty write" ON public.command_assignments FOR ALL USING (public.is_faculty_or_admin());

CREATE POLICY "Comments read" ON public.command_comments FOR SELECT USING (
  public.is_faculty_or_admin() OR
  EXISTS (SELECT 1 FROM public.command_assignments WHERE id = assignment_id AND student_id = auth.uid())
);
CREATE POLICY "Comments insert" ON public.command_comments FOR INSERT WITH CHECK (
  author_id = auth.uid() AND (
    public.is_faculty_or_admin() OR
    EXISTS (SELECT 1 FROM public.command_assignments WHERE id = assignment_id AND student_id = auth.uid())
  )
);

CREATE POLICY "Opportunities read" ON public.opportunities FOR SELECT USING (public.is_faculty_or_admin() OR status = 'approved');
CREATE POLICY "Opportunities faculty write" ON public.opportunities FOR ALL USING (public.is_faculty_or_admin());

CREATE POLICY "Participations read" ON public.opportunity_participations FOR SELECT USING (public.is_faculty_or_admin() OR auth.uid() = student_id);
CREATE POLICY "Participations student insert" ON public.opportunity_participations FOR INSERT WITH CHECK (auth.uid() = student_id);
CREATE POLICY "Participations student update" ON public.opportunity_participations FOR UPDATE USING (auth.uid() = student_id);
CREATE POLICY "Participations faculty manage" ON public.opportunity_participations FOR ALL USING (public.is_faculty_or_admin());

CREATE POLICY "Announcements read" ON public.announcements FOR SELECT USING (
  public.is_faculty_or_admin() OR
  (target_audience IN ('all', 'students') AND (scheduled_for IS NULL OR scheduled_for <= NOW()))
);
CREATE POLICY "Announcements faculty write" ON public.announcements FOR ALL USING (public.is_faculty_or_admin());
CREATE POLICY "Report exports faculty manage" ON public.report_exports FOR ALL USING (public.is_faculty_or_admin());

CREATE POLICY "Notifications read" ON public.notifications FOR SELECT USING (auth.uid() = recipient_id);
CREATE POLICY "Notifications update read status" ON public.notifications FOR UPDATE USING (auth.uid() = recipient_id) WITH CHECK (auth.uid() = recipient_id);

-- Non-locking least-privilege baseline fallback policies for extension tables (so RLS-enabled tables never stay at 0 policies)
CREATE POLICY "Students read own academic records" ON public.academic_records FOR SELECT USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Faculty manage academic records" ON public.academic_records FOR ALL USING (public.is_faculty_or_admin());

CREATE POLICY "Student skills read" ON public.student_skills FOR SELECT USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student skills insert own" ON public.student_skills FOR INSERT WITH CHECK (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student skills update" ON public.student_skills FOR UPDATE USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student skills delete" ON public.student_skills FOR DELETE USING (auth.uid() = student_id OR public.is_faculty_or_admin());

CREATE POLICY "Student projects read" ON public.student_projects FOR SELECT USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student projects write" ON public.student_projects FOR INSERT WITH CHECK (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student projects update" ON public.student_projects FOR UPDATE USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student projects delete" ON public.student_projects FOR DELETE USING (auth.uid() = student_id OR public.is_faculty_or_admin());

CREATE POLICY "Student certs read" ON public.student_certifications FOR SELECT USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student certs insert" ON public.student_certifications FOR INSERT WITH CHECK (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student certs update" ON public.student_certifications FOR UPDATE USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student certs delete" ON public.student_certifications FOR DELETE USING (auth.uid() = student_id OR public.is_faculty_or_admin());

CREATE POLICY "Student achievements read" ON public.student_achievements FOR SELECT USING (auth.uid() = student_id OR public.is_faculty_or_admin());
CREATE POLICY "Student achievements submit" ON public.student_achievements FOR INSERT WITH CHECK (auth.uid() = student_id);
CREATE POLICY "Faculty review achievements" ON public.student_achievements FOR ALL USING (public.is_faculty_or_admin());

CREATE POLICY "Opp verifications read" ON public.opportunity_verifications FOR SELECT USING (public.is_faculty_or_admin());
CREATE POLICY "Opp verifications faculty write" ON public.opportunity_verifications FOR INSERT WITH CHECK (public.is_faculty_or_admin());

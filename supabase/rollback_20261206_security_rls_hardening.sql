-- ============================================================================
-- ELITE TRACK — ROLLBACK FOR 20261206_security_rls_hardening.sql
-- Reverts triggers/functions/policies added in 20261206 without deleting data.
-- ============================================================================

DROP TRIGGER IF EXISTS trg_protect_student_profile_insert ON public.profiles;
DROP TRIGGER IF EXISTS trg_protect_student_skills ON public.student_skills;
DROP TRIGGER IF EXISTS trg_protect_student_projects ON public.student_projects;
DROP TRIGGER IF EXISTS trg_protect_student_certs ON public.student_certifications;

DROP FUNCTION IF EXISTS public.check_student_profile_insert();
DROP FUNCTION IF EXISTS public.protect_mentor_verified_portfolio();
DROP FUNCTION IF EXISTS public.admin_manage_approved_user(TEXT, TEXT, user_role, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.can_access_student(UUID);
DROP FUNCTION IF EXISTS public.is_faculty_mentor();
DROP FUNCTION IF EXISTS public.normalize_dept_key(TEXT);

-- Restore original trigger behavior (UPDATE only) from schema.sql
DROP TRIGGER IF EXISTS trg_protect_coding_profile ON public.coding_profiles;
CREATE TRIGGER trg_protect_coding_profile
BEFORE UPDATE ON public.coding_profiles
FOR EACH ROW EXECUTE FUNCTION public.check_coding_profile_update();

DROP TRIGGER IF EXISTS trg_protect_participation ON public.opportunity_participations;
CREATE TRIGGER trg_protect_participation
BEFORE UPDATE ON public.opportunity_participations
FOR EACH ROW EXECUTE FUNCTION public.check_participation_verification();

-- Remove newly added policies (keeps baseline tables intact)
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
DROP POLICY IF EXISTS "Opp verifications read" ON public.opportunity_verifications;
DROP POLICY IF EXISTS "Opp verifications faculty write" ON public.opportunity_verifications;
DROP POLICY IF EXISTS "Assignments student insert" ON public.command_assignments;
DROP POLICY IF EXISTS "Notifications faculty insert" ON public.notifications;

-- ============================================================================
-- ROLLBACK FOR 20261208_super_admin_governance.sql
-- ============================================================================
-- Safely reverts account activation additions while preserving existing
-- profiles, approved_users, and immutable super_admin_audit_logs records.
-- ============================================================================

REVOKE ALL ON FUNCTION public.admin_set_account_active FROM PUBLIC, authenticated, service_role;
DROP FUNCTION IF EXISTS public.admin_set_account_active(UUID, BOOLEAN, TEXT);

DROP TRIGGER IF EXISTS trg_protect_student_profile ON public.profiles;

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

CREATE TRIGGER trg_protect_student_profile
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.check_student_profile_update();

DROP INDEX IF EXISTS idx_profiles_is_active;
ALTER TABLE IF EXISTS public.profiles DROP COLUMN IF EXISTS is_active;

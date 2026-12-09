-- ============================================================================
-- ELITE TRACK — SUPER ADMIN GOVERNANCE ADDITIVE MIGRATION (2026-12-08)
-- ============================================================================
-- DEPENDENCIES:
--   Requires supabase/migrations/20261206_security_rls_hardening.sql
--   (defines public.is_super_admin(), public.is_faculty_mentor(),
--    public.normalize_dept_key(), and public.super_admin_audit_logs).
--
-- SAFETY:
--   - Additive and non-destructive: adds is_active BOOLEAN DEFAULT TRUE.
--   - All existing accounts remain active (TRUE).
--   - Protects existing super_admin accounts from deactivation or role downgrade.
--   - Prepared locally ONLY; review before executing in Supabase SQL Editor.
-- ============================================================================

-- 1. Account active-status support on public.profiles
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_profiles_is_active ON public.profiles(is_active);

-- 2. Extend profile update trigger to guard is_active and protect super_admin
CREATE OR REPLACE FUNCTION public.check_student_profile_update()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.role = 'super_admin' AND NEW.is_active IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Safety Guard: Super Admin account cannot be deactivated';
  END IF;

  IF OLD.role = 'super_admin' AND NEW.role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Safety Guard: Existing Super Admin account role cannot be downgraded';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Access Denied: Only Super Admin can change account roles';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Access Denied: Only Super Admin can activate or deactivate accounts';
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

DROP TRIGGER IF EXISTS trg_protect_student_profile ON public.profiles;
CREATE TRIGGER trg_protect_student_profile
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.check_student_profile_update();

-- 3. Super Admin RPC: Account activation & deactivation with immutable audit logging
CREATE OR REPLACE FUNCTION public.admin_set_account_active(
  p_user_id UUID,
  p_is_active BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_target public.profiles%ROWTYPE;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only Super Admin can manage account activation state';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Safety Guard: Super Admin cannot deactivate or alter own active status';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target account not found';
  END IF;

  IF v_target.role = 'super_admin' THEN
    RAISE EXCEPTION 'Safety Guard: Existing Super Admin account is protected';
  END IF;

  UPDATE public.profiles
  SET is_active = p_is_active,
      updated_at = NOW()
  WHERE id = p_user_id;

  INSERT INTO public.super_admin_audit_logs (admin_id, action, target_type, target_id, details)
  VALUES (
    auth.uid(),
    CASE WHEN p_is_active THEN 'user_account_activated' ELSE 'user_account_deactivated' END,
    'profiles',
    p_user_id,
    jsonb_build_object(
      'email', v_target.email,
      'role', v_target.role,
      'is_active', p_is_active,
      'reason', p_reason
    )
  );

  RETURN jsonb_build_object('status', 'ok', 'user_id', p_user_id, 'is_active', p_is_active);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.admin_set_account_active FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_account_active TO authenticated, service_role;

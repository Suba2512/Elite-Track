-- ============================================================================
-- ROLLBACK: Revert ganesh@uniqshift.com oversight allowlist & strict HOD dept check
-- ============================================================================

DELETE FROM public.approved_users WHERE LOWER(email) = 'ganesh@uniqshift.com';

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

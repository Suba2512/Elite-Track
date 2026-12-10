-- ============================================================================
-- ELITE TRACK — ELITE SQUAD OVERVIEW (GANESH SIR) & DEAN CLEAN PROFILE MIGRATION
-- Migration: 20261210_ganesh_placement_oversight.sql
--
-- Non-destructive & idempotent:
--   * Adds ganesh@uniqshift.com to public.approved_users under 'Elite Squad Overview'
--     with HOD-level oversight capabilities (no branch HOD title).
--   * Configures deanrd@nec.edu.in with display name 'Dean' and blank department.
--   * Preserves strict branch isolation for CSE/IT/AI&DS HODs in can_access_student(),
--     while permitting 'Elite Squad Overview' / Placement oversight access across cohorts.
-- ============================================================================

INSERT INTO public.approved_users (email, role, department, notes)
VALUES
  ('ganesh@uniqshift.com', 'hod', 'Elite Squad Overview', 'Elite Squad Overview'),
  ('deanrd@nec.edu.in', 'faculty', '', 'Dean')
ON CONFLICT (email) DO UPDATE SET
  role = EXCLUDED.role,
  department = EXCLUDED.department,
  notes = EXCLUDED.notes;

-- If ganesh@uniqshift.com already signed in earlier, align role & scope safely
UPDATE public.profiles
SET role = 'hod',
    department = 'Elite Squad Overview',
    onboarding_completed = TRUE
WHERE LOWER(email) = 'ganesh@uniqshift.com';

-- Align deanrd@nec.edu.in display name to 'Dean' (when still default/blank) and clear legacy R&D dept string
UPDATE public.profiles
SET department = '',
    full_name = CASE
      WHEN full_name IS NULL OR TRIM(full_name) = '' OR LOWER(TRIM(full_name)) = 'deanrd' THEN 'Dean'
      ELSE full_name
    END
WHERE LOWER(email) = 'deanrd@nec.edu.in';

-- Allow 'Elite Squad Overview' / Placement oversight across cohorts without relaxing branch HOD boundaries
CREATE OR REPLACE FUNCTION public.can_access_student(p_student_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  v_caller_role user_role;
  v_caller_dept TEXT;
  v_caller_dept_key TEXT;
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
    v_caller_dept_key := public.normalize_dept_key(v_caller_dept);
    IF v_caller_dept_key IN (
      'elitesquad',
      'elitesquadoverview',
      'placement',
      'placementtraining',
      'placementandtraining',
      'general',
      'administration'
    ) THEN
      RETURN TRUE;
    END IF;

    SELECT department INTO v_student_dept
    FROM public.profiles
    WHERE id = p_student_id;

    RETURN v_caller_dept_key <> ''
       AND v_caller_dept_key = public.normalize_dept_key(v_student_dept);
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

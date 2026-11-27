-- ====================================================================
-- ELITE TRACK — NON-DESTRUCTIVE ROLLBACK SCRIPT (v1.0)
-- Reverts Phase 1 triggers, procedures, and RLS policies safely.
-- IMPORTANT: This script NEVER drops tables or deletes user data.
-- ====================================================================

-- 1. DROP TRIGGERS
DROP TRIGGER IF EXISTS trg_auth_user_created ON auth.users;
DROP TRIGGER IF EXISTS trg_submission_atomic_ingest ON public.coding_submissions;
DROP TRIGGER IF EXISTS trg_protect_student_profile ON public.profiles;
DROP TRIGGER IF EXISTS trg_protect_coding_profile ON public.coding_profiles;
DROP TRIGGER IF EXISTS trg_protect_command_assignment ON public.command_assignments;
DROP TRIGGER IF EXISTS trg_protect_participation ON public.opportunity_participations;
DROP TRIGGER IF EXISTS trg_immutable_student_activity ON public.student_activity_logs;
DROP TRIGGER IF EXISTS trg_immutable_super_admin_audit ON public.super_admin_audit_logs;

-- 2. DROP FUNCTIONS & STORED PROCEDURES
DROP FUNCTION IF EXISTS public.handle_new_auth_user();
DROP FUNCTION IF EXISTS public.trg_process_submission_atomic();
DROP FUNCTION IF EXISTS public.resolve_daily_activity_for_student(UUID, DATE);
DROP FUNCTION IF EXISTS public.recalculate_student_streak(UUID);
DROP FUNCTION IF EXISTS public.create_command_transactional(TEXT, TEXT, TEXT, UUID[], TIMESTAMPTZ, JSONB);
DROP FUNCTION IF EXISTS public.register_problem_equivalence(TEXT, TEXT, platform_type, TEXT, platform_type, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.bootstrap_initial_super_admin(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.check_student_profile_update();
DROP FUNCTION IF EXISTS public.check_coding_profile_update();
DROP FUNCTION IF EXISTS public.check_command_assignment_update();
DROP FUNCTION IF EXISTS public.check_participation_verification();
DROP FUNCTION IF EXISTS public.prevent_audit_log_mutation();
DROP FUNCTION IF EXISTS public.is_faculty_or_admin();
DROP FUNCTION IF EXISTS public.is_super_admin();

-- 3. NOTE ON DATA PRESERVATION:
-- Tables are NOT dropped to prevent accidental data loss.
-- If full teardown of empty tables is ever explicitly required,
-- it must be approved and executed manually.

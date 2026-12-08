-- ============================================================================
-- ELITE TRACK — REVERSIBLE ROLLBACK SCRIPT FOR ASSESSMENT SYSTEM (v1)
-- Safe rollback: leaves existing profiles, cohorts, commands, and notifications untouched.
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_overall_elite_squad_leaderboard(TEXT, TEXT, DATE, DATE);
DROP FUNCTION IF EXISTS public.get_published_assessment_leaderboard(UUID);
DROP FUNCTION IF EXISTS public.record_assessment_result_tx(UUID, UUID, NUMERIC, INTEGER, TEXT, TEXT, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.import_assessment_results_tx(UUID, TEXT, TEXT, JSONB, INTEGER, INTEGER, INTEGER, JSONB);
DROP FUNCTION IF EXISTS public.prevent_assessment_audit_mutation();

DROP TABLE IF EXISTS public.assessment_result_audit_logs;
DROP TABLE IF EXISTS public.assessment_results;
DROP TABLE IF EXISTS public.assessment_import_batches;
DROP TABLE IF EXISTS public.assessment_participants;
DROP TABLE IF EXISTS public.assessments;
DROP TABLE IF EXISTS public.assessment_scoring_policies;

DROP INDEX IF EXISTS public.uq_notifications_dedup;

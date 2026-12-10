-- ============================================================================
-- ROLLBACK: Restore baseline staff write policies from 20261208_elite_squad_assessments.sql
-- ============================================================================

DROP POLICY IF EXISTS "Faculty insert scoring policies" ON public.assessment_scoring_policies;
DROP POLICY IF EXISTS "Faculty update scoring policies" ON public.assessment_scoring_policies;
DROP POLICY IF EXISTS "Faculty delete scoring policies" ON public.assessment_scoring_policies;
CREATE POLICY "Staff manage scoring policies"
ON public.assessment_scoring_policies FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

DROP POLICY IF EXISTS "Faculty insert assessments" ON public.assessments;
DROP POLICY IF EXISTS "Faculty update assessments" ON public.assessments;
DROP POLICY IF EXISTS "Faculty delete assessments" ON public.assessments;
CREATE POLICY "Staff manage assessments"
ON public.assessments FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

DROP POLICY IF EXISTS "Faculty insert assessment participants" ON public.assessment_participants;
DROP POLICY IF EXISTS "Faculty update assessment participants" ON public.assessment_participants;
DROP POLICY IF EXISTS "Faculty delete assessment participants" ON public.assessment_participants;
CREATE POLICY "Staff manage assessment participants"
ON public.assessment_participants FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

DROP POLICY IF EXISTS "Faculty insert assessment results" ON public.assessment_results;
DROP POLICY IF EXISTS "Faculty update assessment results" ON public.assessment_results;
DROP POLICY IF EXISTS "Faculty delete assessment results" ON public.assessment_results;
CREATE POLICY "Staff manage assessment results"
ON public.assessment_results FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

DROP POLICY IF EXISTS "Staff read import history" ON public.assessment_import_batches;
DROP POLICY IF EXISTS "Faculty write import history" ON public.assessment_import_batches;
CREATE POLICY "Staff view import history"
ON public.assessment_import_batches FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

DROP POLICY IF EXISTS "Staff insert result audit logs" ON public.assessment_result_audit_logs;
CREATE POLICY "Staff insert result audit logs"
ON public.assessment_result_audit_logs FOR INSERT
TO authenticated
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

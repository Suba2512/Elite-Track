-- ============================================================================
-- ELITE TRACK — FACULTY-ONLY ASSESSMENT WRITES & READ-ONLY HOD/PRINCIPAL OVERSIGHT
-- Migration: 20261210_assessments_faculty_only_writes.sql
--
-- Non-destructive & idempotent:
--   * HODs & Principal retain full read-only SELECT access to assessments, participants,
--     results, import history, and audit logs across departments + leaderboard RPCs.
--   * Only Faculty (`role = 'faculty'`) — plus Root Super Admin when inspecting via Preview —
--     can create, edit, publish, delete, or import/record assessment results and scoring policies.
-- ============================================================================

-- 1. Tighten Scoring Policies Writes to Faculty (and Super Admin Governance) Only
DROP POLICY IF EXISTS "Staff manage scoring policies" ON public.assessment_scoring_policies;
DROP POLICY IF EXISTS "Faculty insert scoring policies" ON public.assessment_scoring_policies;
DROP POLICY IF EXISTS "Faculty update scoring policies" ON public.assessment_scoring_policies;
DROP POLICY IF EXISTS "Faculty delete scoring policies" ON public.assessment_scoring_policies;

CREATE POLICY "Faculty insert scoring policies"
ON public.assessment_scoring_policies FOR INSERT
TO authenticated
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

CREATE POLICY "Faculty update scoring policies"
ON public.assessment_scoring_policies FOR UPDATE
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

CREATE POLICY "Faculty delete scoring policies"
ON public.assessment_scoring_policies FOR DELETE
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'super_admin'));

-- 2. Tighten Assessments Table Writes to Faculty Only (Preserve Staff SELECT Policy)
DROP POLICY IF EXISTS "Staff manage assessments" ON public.assessments;
DROP POLICY IF EXISTS "Faculty insert assessments" ON public.assessments;
DROP POLICY IF EXISTS "Faculty update assessments" ON public.assessments;
DROP POLICY IF EXISTS "Faculty delete assessments" ON public.assessments;

CREATE POLICY "Faculty insert assessments"
ON public.assessments FOR INSERT
TO authenticated
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

CREATE POLICY "Faculty update assessments"
ON public.assessments FOR UPDATE
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

CREATE POLICY "Faculty delete assessments"
ON public.assessments FOR DELETE
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'super_admin'));

-- 3. Tighten Participants Writes to Faculty Only
DROP POLICY IF EXISTS "Staff manage assessment participants" ON public.assessment_participants;
DROP POLICY IF EXISTS "Faculty insert assessment participants" ON public.assessment_participants;
DROP POLICY IF EXISTS "Faculty update assessment participants" ON public.assessment_participants;
DROP POLICY IF EXISTS "Faculty delete assessment participants" ON public.assessment_participants;

CREATE POLICY "Faculty insert assessment participants"
ON public.assessment_participants FOR INSERT
TO authenticated
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

CREATE POLICY "Faculty update assessment participants"
ON public.assessment_participants FOR UPDATE
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

CREATE POLICY "Faculty delete assessment participants"
ON public.assessment_participants FOR DELETE
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'super_admin'));

-- 4. Tighten Results Table Writes to Faculty Only (Preserve "Results read scoped by role and publication")
DROP POLICY IF EXISTS "Staff manage assessment results" ON public.assessment_results;
DROP POLICY IF EXISTS "Faculty insert assessment results" ON public.assessment_results;
DROP POLICY IF EXISTS "Faculty update assessment results" ON public.assessment_results;
DROP POLICY IF EXISTS "Faculty delete assessment results" ON public.assessment_results;

CREATE POLICY "Faculty insert assessment results"
ON public.assessment_results FOR INSERT
TO authenticated
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

CREATE POLICY "Faculty update assessment results"
ON public.assessment_results FOR UPDATE
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

CREATE POLICY "Faculty delete assessment results"
ON public.assessment_results FOR DELETE
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'super_admin'));

-- 5. Tighten Import Batches & Audit Log Inserts to Faculty Only (Keep Staff SELECT Oversight)
DROP POLICY IF EXISTS "Staff view import history" ON public.assessment_import_batches;
DROP POLICY IF EXISTS "Staff read import history" ON public.assessment_import_batches;
DROP POLICY IF EXISTS "Faculty write import history" ON public.assessment_import_batches;

CREATE POLICY "Staff read import history"
ON public.assessment_import_batches FOR SELECT
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

CREATE POLICY "Faculty write import history"
ON public.assessment_import_batches FOR INSERT
TO authenticated
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

DROP POLICY IF EXISTS "Staff insert result audit logs" ON public.assessment_result_audit_logs;
CREATE POLICY "Staff insert result audit logs"
ON public.assessment_result_audit_logs FOR INSERT
TO authenticated
WITH CHECK (public.get_auth_role() IN ('faculty', 'super_admin'));

-- 6. Tighten Transactional RPCs to Faculty Only
CREATE OR REPLACE FUNCTION public.import_assessment_results_tx(
  p_assessment_id UUID,
  p_file_name TEXT,
  p_source_platform TEXT,
  p_rows JSONB,
  p_total_rows INTEGER DEFAULT 0,
  p_unmatched_count INTEGER DEFAULT 0,
  p_invalid_count INTEGER DEFAULT 0,
  p_unmatched_rows JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB AS $$
DECLARE
  v_role user_role;
  v_assessment public.assessments%ROWTYPE;
  v_policy public.assessment_scoring_policies%ROWTYPE;
  v_batch_id UUID;
  v_row JSONB;
  v_student_id UUID;
  v_marks NUMERIC(8,2);
  v_attempt INTEGER;
  v_status TEXT;
  v_pct NUMERIC(6,2);
  v_norm_pts NUMERIC(8,2);
  v_submitted_at TIMESTAMPTZ;
  v_ext_id TEXT;
  v_imported_count INTEGER := 0;
  v_skipped_dup INTEGER := 0;
  v_result_id UUID;
BEGIN
  v_role := public.get_auth_role();
  IF v_role NOT IN ('faculty', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: Only faculty mentors may import assessment results.';
  END IF;

  SELECT * INTO v_assessment FROM public.assessments WHERE id = p_assessment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment not found.';
  END IF;

  SELECT * INTO v_policy
  FROM public.assessment_scoring_policies
  WHERE id = v_assessment.scoring_policy_id OR is_active = TRUE
  ORDER BY (id = v_assessment.scoring_policy_id) DESC, version_number DESC
  LIMIT 1;

  INSERT INTO public.assessment_import_batches (
    assessment_id, file_name, source_platform, total_rows,
    matched_count, imported_count, skipped_duplicate_count,
    unmatched_count, invalid_count, unmatched_rows, imported_by
  ) VALUES (
    p_assessment_id, COALESCE(p_file_name, 'import.csv'), COALESCE(p_source_platform, v_assessment.platform),
    GREATEST(p_total_rows, jsonb_array_length(COALESCE(p_rows, '[]'::jsonb))),
    jsonb_array_length(COALESCE(p_rows, '[]'::jsonb)), 0, 0,
    p_unmatched_count, p_invalid_count, COALESCE(p_unmatched_rows, '[]'::jsonb), auth.uid()
  )
  RETURNING id INTO v_batch_id;

  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) LOOP
    v_student_id := (v_row->>'student_id')::UUID;
    v_marks := (v_row->>'obtained_marks')::NUMERIC;
    v_attempt := COALESCE((v_row->>'attempt_number')::INTEGER, 1);
    v_status := COALESCE(NULLIF(v_row->>'completion_status', ''), 'Submitted');
    v_ext_id := v_row->>'external_identifier';
    v_submitted_at := COALESCE((v_row->>'submitted_at')::TIMESTAMPTZ, NOW());

    IF v_marks < 0 OR v_marks > v_assessment.max_marks THEN
      RAISE EXCEPTION 'Invalid marks % for student % (allowed 0 to %)', v_marks, v_student_id, v_assessment.max_marks;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.assessment_results
      WHERE assessment_id = p_assessment_id AND student_id = v_student_id AND attempt_number = v_attempt
    ) THEN
      v_skipped_dup := v_skipped_dup + 1;
      CONTINUE;
    END IF;

    v_pct := ROUND((v_marks / v_assessment.max_marks) * 100.0, 2);
    v_norm_pts := ROUND((v_pct / 100.0) * COALESCE(v_policy.normalized_scale, 100.0) * v_assessment.scoring_weight, 2);

    INSERT INTO public.assessment_participants (assessment_id, student_id, participation_state, assigned_by)
    VALUES (p_assessment_id, v_student_id, 'Submitted', auth.uid())
    ON CONFLICT (assessment_id, student_id) DO UPDATE SET
      participation_state = 'Submitted',
      updated_at = NOW();

    INSERT INTO public.assessment_results (
      assessment_id, student_id, attempt_number, obtained_marks, max_marks,
      percentage, normalized_points, policy_version, completion_status,
      submitted_at, external_identifier, import_source, import_batch_id, recorded_by
    ) VALUES (
      p_assessment_id, v_student_id, v_attempt, v_marks, v_assessment.max_marks,
      v_pct, v_norm_pts, COALESCE(v_policy.version_number, 1), v_status,
      v_submitted_at, v_ext_id, COALESCE(p_source_platform, v_assessment.platform), v_batch_id, auth.uid()
    )
    RETURNING id INTO v_result_id;

    INSERT INTO public.assessment_result_audit_logs (
      result_id, assessment_id, student_id, action, previous_marks, new_marks, reason, changed_by
    ) VALUES (
      v_result_id, p_assessment_id, v_student_id, 'imported', NULL, v_marks,
      'Bulk import via ' || COALESCE(p_file_name, 'file'), auth.uid()
    );

    v_imported_count := v_imported_count + 1;
  END LOOP;

  UPDATE public.assessment_import_batches
  SET imported_count = v_imported_count,
      skipped_duplicate_count = v_skipped_dup
  WHERE id = v_batch_id;

  IF v_imported_count > 0 AND v_assessment.status IN ('Scheduled', 'In Progress') THEN
    UPDATE public.assessments
    SET status = 'Completed',
        conducted_date = COALESCE(conducted_date, CURRENT_DATE),
        updated_at = NOW(),
        updated_by = auth.uid()
    WHERE id = p_assessment_id;
  END IF;

  RETURN jsonb_build_object(
    'batch_id', v_batch_id,
    'imported_count', v_imported_count,
    'skipped_duplicate_count', v_skipped_dup
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.record_assessment_result_tx(
  p_assessment_id UUID,
  p_student_id UUID,
  p_obtained_marks NUMERIC,
  p_attempt_number INTEGER DEFAULT 1,
  p_completion_status TEXT DEFAULT 'Submitted',
  p_faculty_comment TEXT DEFAULT NULL,
  p_correction_reason TEXT DEFAULT NULL,
  p_allow_correction BOOLEAN DEFAULT FALSE
)
RETURNS UUID AS $$
DECLARE
  v_role user_role;
  v_assessment public.assessments%ROWTYPE;
  v_policy public.assessment_scoring_policies%ROWTYPE;
  v_existing public.assessment_results%ROWTYPE;
  v_pct NUMERIC(6,2);
  v_norm_pts NUMERIC(8,2);
  v_result_id UUID;
BEGIN
  v_role := public.get_auth_role();
  IF v_role NOT IN ('faculty', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: Only faculty mentors may record or modify assessment scores.';
  END IF;

  SELECT * INTO v_assessment FROM public.assessments WHERE id = p_assessment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment not found.';
  END IF;

  IF p_obtained_marks < 0 OR p_obtained_marks > v_assessment.max_marks THEN
    RAISE EXCEPTION 'Score % exceeds valid range (0 to %).', p_obtained_marks, v_assessment.max_marks;
  END IF;

  SELECT * INTO v_policy
  FROM public.assessment_scoring_policies
  WHERE id = v_assessment.scoring_policy_id OR is_active = TRUE
  ORDER BY (id = v_assessment.scoring_policy_id) DESC, version_number DESC
  LIMIT 1;

  v_pct := ROUND((p_obtained_marks / v_assessment.max_marks) * 100.0, 2);
  v_norm_pts := ROUND((v_pct / 100.0) * COALESCE(v_policy.normalized_scale, 100.0) * v_assessment.scoring_weight, 2);

  SELECT * INTO v_existing
  FROM public.assessment_results
  WHERE assessment_id = p_assessment_id AND student_id = p_student_id AND attempt_number = p_attempt_number
  FOR UPDATE;

  IF FOUND THEN
    IF NOT p_allow_correction THEN
      RAISE EXCEPTION 'Result already exists for this student and attempt. Use explicit correction with a reason.';
    END IF;
    IF COALESCE(TRIM(p_correction_reason), '') = '' THEN
      RAISE EXCEPTION 'Correction reason is required to modify an existing result.';
    END IF;

    UPDATE public.assessment_results
    SET obtained_marks = p_obtained_marks,
        percentage = v_pct,
        normalized_points = v_norm_pts,
        completion_status = p_completion_status,
        faculty_comment = COALESCE(p_faculty_comment, faculty_comment),
        recorded_by = auth.uid(),
        updated_at = NOW()
    WHERE id = v_existing.id
    RETURNING id INTO v_result_id;

    INSERT INTO public.assessment_result_audit_logs (
      result_id, assessment_id, student_id, action, previous_marks, new_marks, reason, changed_by
    ) VALUES (
      v_result_id, p_assessment_id, p_student_id, 'corrected', v_existing.obtained_marks, p_obtained_marks,
      p_correction_reason, auth.uid()
    );
  ELSE
    INSERT INTO public.assessment_participants (assessment_id, student_id, participation_state, assigned_by)
    VALUES (p_assessment_id, p_student_id, 'Submitted', auth.uid())
    ON CONFLICT (assessment_id, student_id) DO UPDATE SET
      participation_state = 'Submitted',
      updated_at = NOW();

    INSERT INTO public.assessment_results (
      assessment_id, student_id, attempt_number, obtained_marks, max_marks,
      percentage, normalized_points, policy_version, completion_status,
      import_source, faculty_comment, recorded_by
    ) VALUES (
      p_assessment_id, p_student_id, p_attempt_number, p_obtained_marks, v_assessment.max_marks,
      v_pct, v_norm_pts, COALESCE(v_policy.version_number, 1), p_completion_status,
      'manual', p_faculty_comment, auth.uid()
    )
    RETURNING id INTO v_result_id;

    INSERT INTO public.assessment_result_audit_logs (
      result_id, assessment_id, student_id, action, previous_marks, new_marks, reason, changed_by
    ) VALUES (
      v_result_id, p_assessment_id, p_student_id, 'created', NULL, p_obtained_marks,
      COALESCE(NULLIF(TRIM(p_correction_reason), ''), 'Manual score recorded by staff'), auth.uid()
    );
  END IF;

  RETURN v_result_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

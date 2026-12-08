-- ============================================================================
-- ELITE TRACK — ELITE SQUAD ASSESSMENT & PERFORMANCE MANAGEMENT MIGRATION
-- Production-ready schema, RLS policies, audit logs, and transactional RPCs
-- Reuses existing: public.profiles, public.cohorts, public.notifications,
--                  public.get_auth_role(), public.get_auth_department()
-- ============================================================================

-- 1. Ensure notifications table supports 'assessment' type cleanly
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT con.conname INTO v_constraint_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'notifications'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%type%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I', v_constraint_name);
  END IF;

  ALTER TABLE public.notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN ('directive', 'opportunity', 'achievement', 'contest_reminder', 'announcement', 'assessment', 'whatsapp'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Unique index to prevent duplicate assessment notifications for the same recipient & event
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dedup
ON public.notifications (recipient_id, type, reference_id)
WHERE reference_id IS NOT NULL;

-- 2. Assessment Scoring Policy (Versioned cumulative scale rules)
CREATE TABLE IF NOT EXISTS public.assessment_scoring_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_number INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    normalized_scale NUMERIC(8,2) NOT NULL DEFAULT 100.00 CHECK (normalized_scale > 0),
    category_weights JSONB NOT NULL DEFAULT '{"Coding": 1.0, "Technical": 1.0, "Aptitude": 1.0, "Logical Reasoning": 1.0, "MCQ": 1.0, "Other": 1.0}'::jsonb,
    min_eligibility_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (min_eligibility_pct >= 0 AND min_eligibility_pct <= 100),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed ONLY the initial scoring policy rule (no seeded assessments or student results)
INSERT INTO public.assessment_scoring_policies (version_number, name, description, normalized_scale, is_active)
VALUES (
  1,
  'Normalized 100-Point Weighted Scale (v1)',
  'Converts each eligible assessment percentage to a 0-100 point scale multiplied by assessment weight. Unattempted and exempted states never count as zero.',
  100.00,
  TRUE
)
ON CONFLICT (version_number) DO NOTHING;

-- 3. Assessments Master Registry
CREATE TABLE IF NOT EXISTS public.assessments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL CHECK (category IN ('Coding', 'Technical', 'Aptitude', 'Logical Reasoning', 'MCQ', 'Other')),
    platform TEXT NOT NULL CHECK (platform IN ('HackerRank', 'Internal Elite Track Quiz', 'Other External Platform')),
    external_platform_name TEXT,
    external_url TEXT,
    max_marks NUMERIC(8,2) NOT NULL CHECK (max_marks > 0),
    passing_marks NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (passing_marks >= 0),
    scoring_weight NUMERIC(6,2) NOT NULL DEFAULT 1.00 CHECK (scoring_weight > 0),
    scoring_policy_id UUID REFERENCES public.assessment_scoring_policies(id) ON DELETE SET NULL,
    scoring_rules JSONB NOT NULL DEFAULT '{"tieBreak": ["percentage_desc", "marks_desc", "submitted_at_asc", "attempt_asc"]}'::jsonb,
    scheduled_date DATE NOT NULL,
    start_time TIMESTAMPTZ,
    end_time TIMESTAMPTZ,
    conducted_date DATE,
    duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes > 0),
    status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Scheduled', 'In Progress', 'Completed', 'Results Published')),
    results_published BOOLEAN NOT NULL DEFAULT FALSE,
    results_published_at TIMESTAMPTZ,
    target_batch_year TEXT NOT NULL DEFAULT 'All',
    target_forum_name TEXT NOT NULL DEFAULT 'All',
    target_department TEXT NOT NULL DEFAULT 'All',
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_passing_lte_max CHECK (passing_marks <= max_marks)
);

CREATE INDEX IF NOT EXISTS idx_assessments_status ON public.assessments(status);
CREATE INDEX IF NOT EXISTS idx_assessments_scheduled_date ON public.assessments(scheduled_date DESC);
CREATE INDEX IF NOT EXISTS idx_assessments_category_platform ON public.assessments(category, platform);
CREATE INDEX IF NOT EXISTS idx_assessments_batch_forum ON public.assessments(target_batch_year, target_forum_name);

-- 4. Assessment Participants (Reuses public.profiles — zero duplicate membership tables)
CREATE TABLE IF NOT EXISTS public.assessment_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id UUID NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    participation_state TEXT NOT NULL DEFAULT 'Assigned'
      CHECK (participation_state IN ('Assigned', 'Submitted', 'Absent', 'Exempted', 'Not Attempted')),
    exemption_reason TEXT,
    assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (assessment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_assess_part_assessment ON public.assessment_participants(assessment_id, participation_state);
CREATE INDEX IF NOT EXISTS idx_assess_part_student ON public.assessment_participants(student_id);

-- 5. Assessment Result Import History
CREATE TABLE IF NOT EXISTS public.assessment_import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id UUID NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    source_platform TEXT NOT NULL,
    total_rows INTEGER NOT NULL DEFAULT 0,
    matched_count INTEGER NOT NULL DEFAULT 0,
    imported_count INTEGER NOT NULL DEFAULT 0,
    skipped_duplicate_count INTEGER NOT NULL DEFAULT 0,
    unmatched_count INTEGER NOT NULL DEFAULT 0,
    invalid_count INTEGER NOT NULL DEFAULT 0,
    unmatched_rows JSONB NOT NULL DEFAULT '[]'::jsonb,
    imported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_batches_assessment ON public.assessment_import_batches(assessment_id, imported_at DESC);

-- 6. Assessment Results (Permanent, score-validated, normalized points frozen at write time)
CREATE TABLE IF NOT EXISTS public.assessment_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id UUID NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    attempt_number INTEGER NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
    obtained_marks NUMERIC(8,2) NOT NULL CHECK (obtained_marks >= 0),
    max_marks NUMERIC(8,2) NOT NULL CHECK (max_marks > 0),
    percentage NUMERIC(6,2) NOT NULL CHECK (percentage >= 0 AND percentage <= 100),
    normalized_points NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (normalized_points >= 0),
    policy_version INTEGER NOT NULL DEFAULT 1,
    completion_status TEXT NOT NULL DEFAULT 'Submitted'
      CHECK (completion_status IN ('Submitted', 'Partial', 'Disqualified')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    external_identifier TEXT,
    import_source TEXT NOT NULL DEFAULT 'manual',
    import_batch_id UUID REFERENCES public.assessment_import_batches(id) ON DELETE SET NULL,
    faculty_comment TEXT,
    recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (assessment_id, student_id, attempt_number),
    CONSTRAINT chk_result_marks_lte_max CHECK (obtained_marks <= max_marks)
);

CREATE INDEX IF NOT EXISTS idx_assess_results_assessment ON public.assessment_results(assessment_id, percentage DESC);
CREATE INDEX IF NOT EXISTS idx_assess_results_student ON public.assessment_results(student_id, submitted_at DESC);

-- 7. Result Correction & Import Audit Trail (Append-only)
CREATE TABLE IF NOT EXISTS public.assessment_result_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    result_id UUID REFERENCES public.assessment_results(id) ON DELETE SET NULL,
    assessment_id UUID NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('created', 'imported', 'corrected', 'deleted')),
    previous_marks NUMERIC(8,2),
    new_marks NUMERIC(8,2),
    reason TEXT NOT NULL DEFAULT '',
    changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_result_audit_assessment ON public.assessment_result_audit_logs(assessment_id, changed_at DESC);

-- Prevent modification of audit logs
CREATE OR REPLACE FUNCTION public.prevent_assessment_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit integrity violation: assessment_result_audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_assessment_audit ON public.assessment_result_audit_logs;
CREATE TRIGGER trg_immutable_assessment_audit
BEFORE UPDATE OR DELETE ON public.assessment_result_audit_logs
FOR EACH ROW EXECUTE FUNCTION public.prevent_assessment_audit_mutation();

-- 8. Row Level Security Policies (Strictly enforced via public.get_auth_role())
ALTER TABLE public.assessment_scoring_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_result_audit_logs ENABLE ROW LEVEL SECURITY;

-- Policies: Scoring Policies
DROP POLICY IF EXISTS "Authenticated users read scoring policies" ON public.assessment_scoring_policies;
CREATE POLICY "Authenticated users read scoring policies"
ON public.assessment_scoring_policies FOR SELECT
TO authenticated
USING (TRUE);

DROP POLICY IF EXISTS "Staff manage scoring policies" ON public.assessment_scoring_policies;
CREATE POLICY "Staff manage scoring policies"
ON public.assessment_scoring_policies FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

-- Policies: Assessments
DROP POLICY IF EXISTS "Staff read all assessments" ON public.assessments;
CREATE POLICY "Staff read all assessments"
ON public.assessments FOR SELECT
TO authenticated
USING (
  public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin')
  OR (
    status != 'Draft'
    AND EXISTS (
      SELECT 1 FROM public.assessment_participants ap
      WHERE ap.assessment_id = assessments.id
        AND ap.student_id = auth.uid()
    )
  )
);

DROP POLICY IF EXISTS "Staff manage assessments" ON public.assessments;
CREATE POLICY "Staff manage assessments"
ON public.assessments FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

-- Policies: Participants
DROP POLICY IF EXISTS "Participants read scoped by role" ON public.assessment_participants;
CREATE POLICY "Participants read scoped by role"
ON public.assessment_participants FOR SELECT
TO authenticated
USING (
  public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin')
  OR student_id = auth.uid()
);

DROP POLICY IF EXISTS "Staff manage assessment participants" ON public.assessment_participants;
CREATE POLICY "Staff manage assessment participants"
ON public.assessment_participants FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

-- Policies: Results (Students NEVER read unpublished results or other students' raw rows)
DROP POLICY IF EXISTS "Results read scoped by role and publication" ON public.assessment_results;
CREATE POLICY "Results read scoped by role and publication"
ON public.assessment_results FOR SELECT
TO authenticated
USING (
  public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin')
  OR (
    student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.assessments a
      WHERE a.id = assessment_results.assessment_id
        AND a.results_published = TRUE
    )
  )
);

DROP POLICY IF EXISTS "Staff manage assessment results" ON public.assessment_results;
CREATE POLICY "Staff manage assessment results"
ON public.assessment_results FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

-- Policies: Import Batches & Audit Logs (Staff only)
DROP POLICY IF EXISTS "Staff view import history" ON public.assessment_import_batches;
CREATE POLICY "Staff view import history"
ON public.assessment_import_batches FOR ALL
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'))
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

DROP POLICY IF EXISTS "Staff view result audit logs" ON public.assessment_result_audit_logs;
CREATE POLICY "Staff view result audit logs"
ON public.assessment_result_audit_logs FOR SELECT
TO authenticated
USING (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

DROP POLICY IF EXISTS "Staff insert result audit logs" ON public.assessment_result_audit_logs;
CREATE POLICY "Staff insert result audit logs"
ON public.assessment_result_audit_logs FOR INSERT
TO authenticated
WITH CHECK (public.get_auth_role() IN ('faculty', 'hod', 'principal', 'super_admin'));

-- 9. Transactional RPCs (Atomic imports, explicit corrections, and privacy-safe published leaderboards)

-- RPC A: Atomic Bulk Result Import with Duplicate Prevention & Audit Trail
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
  IF v_role NOT IN ('faculty', 'hod', 'principal', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: Authorized staff privileges required to import assessment results.';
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

    -- Ensure student is registered in assessment_participants as Submitted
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

-- RPC B: Record Single Result or Audited Correction (prevents silent overwrite)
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
  IF v_role NOT IN ('faculty', 'hod', 'principal', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: Authorized staff privileges required.';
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

-- RPC C: Privacy-Safe Published Individual Assessment Leaderboard
CREATE OR REPLACE FUNCTION public.get_published_assessment_leaderboard(p_assessment_id UUID)
RETURNS TABLE (
  rank BIGINT,
  student_id UUID,
  student_name TEXT,
  roll_no TEXT,
  department TEXT,
  batch_year TEXT,
  obtained_marks NUMERIC,
  max_marks NUMERIC,
  percentage NUMERIC,
  completion_status TEXT,
  submitted_at TIMESTAMPTZ,
  attempt_number INTEGER
) AS $$
DECLARE
  v_role user_role;
  v_published BOOLEAN;
BEGIN
  v_role := public.get_auth_role();
  SELECT results_published INTO v_published FROM public.assessments WHERE id = p_assessment_id;

  IF v_published IS NOT TRUE AND v_role NOT IN ('faculty', 'hod', 'principal', 'super_admin') THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    RANK() OVER (ORDER BY r.percentage DESC, r.obtained_marks DESC, r.submitted_at ASC, r.attempt_number ASC) AS rank,
    r.student_id,
    p.full_name AS student_name,
    COALESCE(p.roll_no, '—') AS roll_no,
    COALESCE(p.department, 'Engineering') AS department,
    COALESCE(p.batch_year, '2025 - 2029') AS batch_year,
    r.obtained_marks,
    r.max_marks,
    r.percentage,
    r.completion_status,
    r.submitted_at,
    r.attempt_number
  FROM public.assessment_results r
  JOIN public.profiles p ON p.id = r.student_id
  LEFT JOIN public.assessment_participants ap ON ap.assessment_id = r.assessment_id AND ap.student_id = r.student_id
  WHERE r.assessment_id = p_assessment_id
    AND COALESCE(ap.participation_state, 'Submitted') NOT IN ('Exempted', 'Absent', 'Assigned', 'Not Attempted')
  ORDER BY r.percentage DESC, r.obtained_marks DESC, r.submitted_at ASC, r.attempt_number ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- RPC D: Privacy-Safe Overall Elite Squad Cumulative Leaderboard (Normalized Weighted Points)
CREATE OR REPLACE FUNCTION public.get_overall_elite_squad_leaderboard(
  p_category TEXT DEFAULT NULL,
  p_batch_year TEXT DEFAULT NULL,
  p_date_from DATE DEFAULT NULL,
  p_date_to DATE DEFAULT NULL
)
RETURNS TABLE (
  rank BIGINT,
  student_id UUID,
  student_name TEXT,
  roll_no TEXT,
  department TEXT,
  batch_year TEXT,
  forum_name TEXT,
  assessments_attempted BIGINT,
  weighted_score NUMERIC,
  average_percentage NUMERIC
) AS $$
DECLARE
  v_role user_role;
  v_is_staff BOOLEAN;
BEGIN
  v_role := public.get_auth_role();
  v_is_staff := v_role IN ('faculty', 'hod', 'principal', 'super_admin');

  RETURN QUERY
  WITH eligible_results AS (
    SELECT
      r.student_id,
      r.normalized_points,
      r.percentage
    FROM public.assessment_results r
    JOIN public.assessments a ON a.id = r.assessment_id
    LEFT JOIN public.assessment_participants ap ON ap.assessment_id = r.assessment_id AND ap.student_id = r.student_id
    WHERE (v_is_staff OR a.results_published = TRUE)
      AND COALESCE(ap.participation_state, 'Submitted') NOT IN ('Exempted', 'Absent', 'Assigned', 'Not Attempted')
      AND (p_category IS NULL OR p_category = 'All' OR a.category = p_category)
      AND (p_date_from IS NULL OR COALESCE(a.conducted_date, a.scheduled_date) >= p_date_from)
      AND (p_date_to IS NULL OR COALESCE(a.conducted_date, a.scheduled_date) <= p_date_to)
  ),
  aggregated AS (
    SELECT
      er.student_id,
      COUNT(*)::BIGINT AS assessments_attempted,
      ROUND(SUM(er.normalized_points), 2) AS weighted_score,
      ROUND(AVG(er.percentage), 2) AS average_percentage
    FROM eligible_results er
    GROUP BY er.student_id
  )
  SELECT
    RANK() OVER (ORDER BY agg.weighted_score DESC, agg.average_percentage DESC, agg.assessments_attempted DESC) AS rank,
    agg.student_id,
    p.full_name AS student_name,
    COALESCE(p.roll_no, '—') AS roll_no,
    COALESCE(p.department, 'Engineering') AS department,
    COALESCE(p.batch_year, '2025 - 2029') AS batch_year,
    COALESCE(p.forum_name, 'Elite Placement Forum') AS forum_name,
    agg.assessments_attempted,
    agg.weighted_score,
    agg.average_percentage
  FROM aggregated agg
  JOIN public.profiles p ON p.id = agg.student_id
  WHERE (p_batch_year IS NULL OR p_batch_year = 'All' OR p.batch_year = p_batch_year)
  ORDER BY agg.weighted_score DESC, agg.average_percentage DESC, agg.assessments_attempted DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.import_assessment_results_tx FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_assessment_results_tx TO authenticated;

REVOKE ALL ON FUNCTION public.record_assessment_result_tx FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_assessment_result_tx TO authenticated;

REVOKE ALL ON FUNCTION public.get_published_assessment_leaderboard FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_published_assessment_leaderboard TO authenticated;

REVOKE ALL ON FUNCTION public.get_overall_elite_squad_leaderboard FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_overall_elite_squad_leaderboard TO authenticated;

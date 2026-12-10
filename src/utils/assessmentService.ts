import { supabase, isSupabaseConfigured } from './supabaseClient';
import {
  AssessmentCategory,
  AssessmentImportBatch,
  AssessmentParticipant,
  AssessmentPlatform,
  AssessmentRecord,
  AssessmentResult,
  AssessmentResultAuditLog,
  AssessmentScoringPolicy,
  AssessmentStatus,
  IndividualLeaderboardRow,
  OverallLeaderboardRow,
  ParticipantState,
  ResultCompletionStatus,
} from '../types';
import { round2 } from './assessmentLogic';

export interface AssessmentBundle {
  configured: boolean;
  scoringPolicies: AssessmentScoringPolicy[];
  assessments: AssessmentRecord[];
  participants: AssessmentParticipant[];
  results: AssessmentResult[];
}

export interface UpsertAssessmentInput {
  title: string;
  description: string;
  instructions: string;
  category: AssessmentCategory;
  platform: AssessmentPlatform;
  externalPlatformName?: string;
  externalUrl?: string;
  maxMarks: number;
  passingMarks: number;
  scoringWeight: number;
  scoringPolicyId?: string;
  scheduledDate: string;
  startTime?: string | null;
  endTime?: string | null;
  conductedDate?: string | null;
  durationMinutes?: number | null;
  status: AssessmentStatus;
  resultsPublished: boolean;
  targetBatchYear: string;
  targetForumName: string;
  targetDepartment: string;
}

export interface BulkImportRowPayload {
  student_id: string;
  obtained_marks: number;
  attempt_number: number;
  completion_status: ResultCompletionStatus;
  external_identifier?: string;
  submitted_at?: string;
}

function mapPolicy(row: Record<string, unknown>): AssessmentScoringPolicy {
  return {
    id: String(row.id),
    versionNumber: Number(row.version_number ?? 1),
    name: String(row.name ?? 'Normalized 100-Point Scale'),
    description: row.description ? String(row.description) : undefined,
    normalizedScale: Number(row.normalized_scale ?? 100),
    categoryWeights:
      (row.category_weights as Record<string, number>) || {
        Coding: 1,
        Technical: 1,
        Aptitude: 1,
        'Logical Reasoning': 1,
        MCQ: 1,
        Other: 1,
      },
    minEligibilityPct: Number(row.min_eligibility_pct ?? 0),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at ?? ''),
  };
}

function mapAssessment(row: Record<string, unknown>): AssessmentRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    instructions: String(row.instructions ?? ''),
    category: row.category as AssessmentCategory,
    platform: row.platform as AssessmentPlatform,
    externalPlatformName: row.external_platform_name ? String(row.external_platform_name) : undefined,
    externalUrl: row.external_url ? String(row.external_url) : undefined,
    maxMarks: Number(row.max_marks ?? 100),
    passingMarks: Number(row.passing_marks ?? 0),
    scoringWeight: Number(row.scoring_weight ?? 1),
    scoringPolicyId: row.scoring_policy_id ? String(row.scoring_policy_id) : undefined,
    scheduledDate: String(row.scheduled_date),
    startTime: row.start_time ? String(row.start_time) : null,
    endTime: row.end_time ? String(row.end_time) : null,
    conductedDate: row.conducted_date ? String(row.conducted_date) : null,
    durationMinutes: row.duration_minutes != null ? Number(row.duration_minutes) : null,
    status: row.status as AssessmentStatus,
    resultsPublished: Boolean(row.results_published),
    resultsPublishedAt: row.results_published_at ? String(row.results_published_at) : null,
    targetBatchYear: String(row.target_batch_year ?? 'All'),
    targetForumName: String(row.target_forum_name ?? 'All'),
    targetDepartment: String(row.target_department ?? 'All'),
    createdBy: row.created_by ? String(row.created_by) : null,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

function mapParticipant(row: Record<string, unknown>): AssessmentParticipant {
  return {
    id: String(row.id),
    assessmentId: String(row.assessment_id),
    studentId: String(row.student_id),
    participationState: row.participation_state as ParticipantState,
    exemptionReason: row.exemption_reason ? String(row.exemption_reason) : undefined,
    assignedAt: String(row.assigned_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

function mapResult(row: Record<string, unknown>): AssessmentResult {
  return {
    id: String(row.id),
    assessmentId: String(row.assessment_id),
    studentId: String(row.student_id),
    attemptNumber: Number(row.attempt_number ?? 1),
    obtainedMarks: Number(row.obtained_marks ?? 0),
    maxMarks: Number(row.max_marks ?? 100),
    percentage: Number(row.percentage ?? 0),
    normalizedPoints: Number(row.normalized_points ?? 0),
    policyVersion: Number(row.policy_version ?? 1),
    completionStatus: (row.completion_status as ResultCompletionStatus) || 'Submitted',
    submittedAt: String(row.submitted_at ?? row.created_at ?? ''),
    externalIdentifier: row.external_identifier ? String(row.external_identifier) : undefined,
    importSource: String(row.import_source ?? 'manual'),
    importBatchId: row.import_batch_id ? String(row.import_batch_id) : null,
    facultyComment: row.faculty_comment ? String(row.faculty_comment) : undefined,
    recordedBy: row.recorded_by ? String(row.recorded_by) : null,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

function mapImportBatch(row: Record<string, unknown>): AssessmentImportBatch {
  return {
    id: String(row.id),
    assessmentId: String(row.assessment_id),
    fileName: String(row.file_name),
    sourcePlatform: String(row.source_platform),
    totalRows: Number(row.total_rows ?? 0),
    matchedCount: Number(row.matched_count ?? 0),
    importedCount: Number(row.imported_count ?? 0),
    skippedDuplicateCount: Number(row.skipped_duplicate_count ?? 0),
    unmatchedCount: Number(row.unmatched_count ?? 0),
    invalidCount: Number(row.invalid_count ?? 0),
    importedBy: row.imported_by ? String(row.imported_by) : null,
    importedAt: String(row.imported_at ?? ''),
  };
}

function mapAuditLog(row: Record<string, unknown>): AssessmentResultAuditLog {
  return {
    id: String(row.id),
    resultId: row.result_id ? String(row.result_id) : null,
    assessmentId: String(row.assessment_id),
    studentId: String(row.student_id),
    action: row.action as AssessmentResultAuditLog['action'],
    previousMarks: row.previous_marks != null ? Number(row.previous_marks) : null,
    newMarks: row.new_marks != null ? Number(row.new_marks) : null,
    reason: String(row.reason ?? ''),
    changedBy: row.changed_by ? String(row.changed_by) : null,
    changedAt: String(row.changed_at ?? ''),
  };
}

/**
 * Loads all persisted assessment tables allowed by the signed-in user's RLS policies.
 * Never returns seeded/demo data; missing tables or empty tables cleanly return empty arrays.
 */
export async function fetchAssessmentBundle(): Promise<AssessmentBundle> {
  if (!supabase || !isSupabaseConfigured) {
    return {
      configured: false,
      scoringPolicies: [],
      assessments: [],
      participants: [],
      results: [],
    };
  }

  const [policyRes, assessmentRes, participantRes, resultRes] = await Promise.all([
    supabase
      .from('assessment_scoring_policies')
      .select('*')
      .order('version_number', { ascending: false }),
    supabase
      .from('assessments')
      .select('*')
      .order('scheduled_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('assessment_participants').select('*'),
    supabase
      .from('assessment_results')
      .select('*')
      .order('percentage', { ascending: false }),
  ]);

  // If the migration hasn't been executed yet (relation missing), gracefully return empty arrays
  if (assessmentRes.error && assessmentRes.error.code === '42P01') {
    return {
      configured: true,
      scoringPolicies: [],
      assessments: [],
      participants: [],
      results: [],
    };
  }

  return {
    configured: true,
    scoringPolicies: (policyRes.data || []).map((r) => mapPolicy(r as Record<string, unknown>)),
    assessments: (assessmentRes.data || []).map((r) => mapAssessment(r as Record<string, unknown>)),
    participants: (participantRes.data || []).map((r) => mapParticipant(r as Record<string, unknown>)),
    results: (resultRes.data || []).map((r) => mapResult(r as Record<string, unknown>)),
  };
}

export async function fetchImportHistoryAndAudit(assessmentId: string): Promise<{
  batches: AssessmentImportBatch[];
  auditLogs: AssessmentResultAuditLog[];
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { batches: [], auditLogs: [] };
  }

  const [batchRes, auditRes] = await Promise.all([
    supabase
      .from('assessment_import_batches')
      .select('*')
      .eq('assessment_id', assessmentId)
      .order('imported_at', { ascending: false }),
    supabase
      .from('assessment_result_audit_logs')
      .select('*')
      .eq('assessment_id', assessmentId)
      .order('changed_at', { ascending: false }),
  ]);

  return {
    batches: (batchRes.data || []).map((r) => mapImportBatch(r as Record<string, unknown>)),
    auditLogs: (auditRes.data || []).map((r) => mapAuditLog(r as Record<string, unknown>)),
  };
}

export async function createOrUpdateAssessment(
  input: UpsertAssessmentInput,
  editingId?: string
): Promise<{ data?: AssessmentRecord; error?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return { error: 'Database connection is not configured.' };
  }

  if (input.maxMarks <= 0) {
    return { error: 'Maximum marks must be greater than zero.' };
  }
  if (input.passingMarks < 0 || input.passingMarks > input.maxMarks) {
    return { error: 'Passing marks must be between 0 and Maximum Marks.' };
  }

  const { data: userData } = await supabase.auth.getUser();
  const actorId = userData?.user?.id || null;

  const isPublished = input.status === 'Results Published' || input.resultsPublished;
  const effectiveStatus: AssessmentStatus = isPublished ? 'Results Published' : input.status;
  const conductedDate =
    input.conductedDate ||
    (effectiveStatus === 'Completed' || effectiveStatus === 'Results Published'
      ? input.scheduledDate
      : null);

  const payload: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description.trim(),
    instructions: input.instructions.trim(),
    category: input.category,
    platform: input.platform,
    external_platform_name: input.externalPlatformName?.trim() || null,
    external_url: input.externalUrl?.trim() || null,
    max_marks: round2(input.maxMarks),
    passing_marks: round2(input.passingMarks),
    scoring_weight: round2(input.scoringWeight || 1),
    scoring_policy_id: input.scoringPolicyId || null,
    scheduled_date: input.scheduledDate,
    start_time: input.startTime || null,
    end_time: input.endTime || null,
    conducted_date: conductedDate,
    duration_minutes: input.durationMinutes || null,
    status: effectiveStatus,
    results_published: isPublished,
    results_published_at: isPublished ? new Date().toISOString() : null,
    target_batch_year: input.targetBatchYear || 'All',
    target_forum_name: input.targetForumName || 'All',
    target_department: input.targetDepartment || 'All',
    updated_by: actorId,
    updated_at: new Date().toISOString(),
  };

  if (editingId) {
    const { data, error } = await supabase
      .from('assessments')
      .update(payload)
      .eq('id', editingId)
      .select('*')
      .single();
    if (error) return { error: error.message };
    return { data: mapAssessment(data as Record<string, unknown>) };
  }

  const { data, error } = await supabase
    .from('assessments')
    .insert({ ...payload, created_by: actorId })
    .select('*')
    .single();
  if (error) return { error: error.message };
  return { data: mapAssessment(data as Record<string, unknown>) };
}

export async function assignAssessmentParticipants(
  assessmentId: string,
  studentIds: string[]
): Promise<{ assignedCount: number; error?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return { assignedCount: 0, error: 'Database connection is not configured.' };
  }
  if (studentIds.length === 0) return { assignedCount: 0 };

  const { data: userData } = await supabase.auth.getUser();
  const actorId = userData?.user?.id || null;

  const { data: existingRows } = await supabase
    .from('assessment_participants')
    .select('student_id')
    .eq('assessment_id', assessmentId);

  const existingIds = new Set((existingRows || []).map((r) => String(r.student_id)));
  const toInsert = studentIds
    .filter((id) => !existingIds.has(id))
    .map((studentId) => ({
      assessment_id: assessmentId,
      student_id: studentId,
      participation_state: 'Assigned' as ParticipantState,
      assigned_by: actorId,
    }));

  if (toInsert.length === 0) return { assignedCount: 0 };

  const { error } = await supabase.from('assessment_participants').insert(toInsert);
  if (error) return { assignedCount: 0, error: error.message };
  return { assignedCount: toInsert.length };
}

export async function updateParticipantState(
  assessmentId: string,
  studentId: string,
  participationState: ParticipantState,
  exemptionReason?: string
): Promise<{ error?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return { error: 'Database connection is not configured.' };
  }

  const { data: userData } = await supabase.auth.getUser();
  const actorId = userData?.user?.id || null;

  const { error } = await supabase.from('assessment_participants').upsert(
    {
      assessment_id: assessmentId,
      student_id: studentId,
      participation_state: participationState,
      exemption_reason: participationState === 'Exempted' ? exemptionReason?.trim() || 'Staff Exempted' : null,
      assigned_by: actorId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'assessment_id,student_id' }
  );

  return error ? { error: error.message } : {};
}

export async function importAssessmentResultsTx(
  assessmentId: string,
  fileName: string,
  sourcePlatform: string,
  rows: BulkImportRowPayload[],
  meta: {
    totalRows: number;
    unmatchedCount: number;
    invalidCount: number;
    unmatchedRows: Array<{ rowIndex: number; identifier: string; reason: string }>;
  }
): Promise<{ batchId?: string; importedCount: number; skippedDuplicateCount: number; error?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return { importedCount: 0, skippedDuplicateCount: 0, error: 'Database connection is not configured.' };
  }

  const { data, error } = await supabase.rpc('import_assessment_results_tx', {
    p_assessment_id: assessmentId,
    p_file_name: fileName,
    p_source_platform: sourcePlatform,
    p_rows: rows,
    p_total_rows: meta.totalRows,
    p_unmatched_count: meta.unmatchedCount,
    p_invalid_count: meta.invalidCount,
    p_unmatched_rows: meta.unmatchedRows,
  });

  if (error) {
    return { importedCount: 0, skippedDuplicateCount: 0, error: error.message };
  }

  const res = (data || {}) as Record<string, unknown>;
  return {
    batchId: res.batch_id ? String(res.batch_id) : undefined,
    importedCount: Number(res.imported_count ?? 0),
    skippedDuplicateCount: Number(res.skipped_duplicate_count ?? 0),
  };
}

export async function recordAssessmentResultTx(params: {
  assessmentId: string;
  studentId: string;
  obtainedMarks: number;
  attemptNumber?: number;
  completionStatus?: ResultCompletionStatus;
  facultyComment?: string;
  correctionReason?: string;
  allowCorrection?: boolean;
}): Promise<{ resultId?: string; error?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return { error: 'Database connection is not configured.' };
  }

  const { data, error } = await supabase.rpc('record_assessment_result_tx', {
    p_assessment_id: params.assessmentId,
    p_student_id: params.studentId,
    p_obtained_marks: round2(params.obtainedMarks),
    p_attempt_number: params.attemptNumber ?? 1,
    p_completion_status: params.completionStatus ?? 'Submitted',
    p_faculty_comment: params.facultyComment?.trim() || null,
    p_correction_reason: params.correctionReason?.trim() || null,
    p_allow_correction: Boolean(params.allowCorrection),
  });

  if (error) return { error: error.message };
  return { resultId: data ? String(data) : undefined };
}

export async function createNewScoringPolicyVersion(params: {
  name: string;
  description: string;
  normalizedScale: number;
  minEligibilityPct: number;
  currentMaxVersion: number;
}): Promise<{ policy?: AssessmentScoringPolicy; error?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return { error: 'Database connection is not configured.' };
  }
  if (params.normalizedScale <= 0) {
    return { error: 'Normalized scale must be positive.' };
  }

  const { data: userData } = await supabase.auth.getUser();
  const actorId = userData?.user?.id || null;

  await supabase.from('assessment_scoring_policies').update({ is_active: false }).eq('is_active', true);

  const { data, error } = await supabase
    .from('assessment_scoring_policies')
    .insert({
      version_number: params.currentMaxVersion + 1,
      name: params.name.trim(),
      description: params.description.trim(),
      normalized_scale: round2(params.normalizedScale),
      min_eligibility_pct: round2(params.minEligibilityPct),
      is_active: true,
      created_by: actorId,
    })
    .select('*')
    .single();

  if (error) return { error: error.message };
  return { policy: mapPolicy(data as Record<string, unknown>) };
}

export async function fetchPublishedLeaderboardRpc(
  assessmentId: string,
  passingMarks = 0
): Promise<IndividualLeaderboardRow[]> {
  if (!supabase || !isSupabaseConfigured) return [];
  const { data, error } = await supabase.rpc('get_published_assessment_leaderboard', {
    p_assessment_id: assessmentId,
  });
  if (error || !Array.isArray(data)) return [];

  return data.map((row: Record<string, unknown>) => ({
    rank: Number(row.rank ?? 1),
    studentId: String(row.student_id),
    studentName: String(row.student_name ?? 'Student'),
    rollNo: String(row.roll_no ?? '—'),
    department: String(row.department ?? 'Engineering'),
    batchYear: String(row.batch_year ?? '2025 - 2029'),
    obtainedMarks: Number(row.obtained_marks ?? 0),
    maxMarks: Number(row.max_marks ?? 100),
    percentage: Number(row.percentage ?? 0),
    completionStatus: (row.completion_status as ResultCompletionStatus) || 'Submitted',
    submittedAt: String(row.submitted_at ?? ''),
    attemptNumber: Number(row.attempt_number ?? 1),
    isPassed: Number(row.obtained_marks ?? 0) >= passingMarks,
  }));
}

export async function fetchOverallLeaderboardRpc(filters?: {
  category?: string;
  batchYear?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<OverallLeaderboardRow[]> {
  if (!supabase || !isSupabaseConfigured) return [];
  const { data, error } = await supabase.rpc('get_overall_elite_squad_leaderboard', {
    p_category: filters?.category && filters.category !== 'All' ? filters.category : null,
    p_batch_year: filters?.batchYear && filters.batchYear !== 'All' ? filters.batchYear : null,
    p_date_from: filters?.dateFrom || null,
    p_date_to: filters?.dateTo || null,
  });
  if (error || !Array.isArray(data)) return [];

  return data.map((row: Record<string, unknown>) => ({
    rank: Number(row.rank ?? 1),
    studentId: String(row.student_id),
    studentName: String(row.student_name ?? 'Student'),
    rollNo: String(row.roll_no ?? '—'),
    department: String(row.department ?? 'Engineering'),
    batchYear: String(row.batch_year ?? '2025 - 2029'),
    forumName: String(row.forum_name ?? 'Elite Placement Forum'),
    assessmentsAttempted: Number(row.assessments_attempted ?? 0),
    totalEligibleAssessments: Number(row.assessments_attempted ?? 0),
    weightedScore: Number(row.weighted_score ?? 0),
    averagePercentage: Number(row.average_percentage ?? 0),
    contributions: [],
  }));
}

/**
 * Dispatches real persisted notifications in public.notifications with strict deduplication
 * on (recipient_id, type, reference_id). Never inserts duplicates for repeated triggers.
 */
export async function dispatchAssessmentNotifications(params: {
  assessmentId: string;
  assessmentTitle: string;
  scheduledDate: string;
  recipientIds: string[];
  eventKind: 'assigned' | 'published';
}): Promise<{ sentCount: number }> {
  if (!supabase || !isSupabaseConfigured || params.recipientIds.length === 0) {
    return { sentCount: 0 };
  }

  const refId = `assessment:${params.assessmentId}:${params.eventKind}`;
  const uniqueRecipients = Array.from(new Set(params.recipientIds.filter(Boolean)));

  const { data: existing } = await supabase
    .from('notifications')
    .select('recipient_id')
    .eq('type', 'assessment')
    .eq('reference_id', refId);

  const alreadySent = new Set((existing || []).map((r) => String(r.recipient_id)));
  const pendingRecipients = uniqueRecipients.filter((id) => !alreadySent.has(id));
  if (pendingRecipients.length === 0) return { sentCount: 0 };

  const title =
    params.eventKind === 'published'
      ? `Results Published: ${params.assessmentTitle}`
      : `New Assessment Assigned: ${params.assessmentTitle}`;
  const message =
    params.eventKind === 'published'
      ? `Scores and published rankings for "${params.assessmentTitle}" are now available in your Assessments tab.`
      : `You have been assigned "${params.assessmentTitle}" scheduled for ${params.scheduledDate}. Check details in your Assessments tab.`;

  const rows = pendingRecipients.map((recipientId) => ({
    recipient_id: recipientId,
    title,
    message,
    type: 'assessment',
    is_read: false,
    action_tab: 'assessments',
    reference_id: refId,
  }));

  const { error } = await supabase.from('notifications').insert(rows);
  if (error) {
    // Compatibility fallback for older schemas that use `read` instead of `is_read`
    const fallbackRows = pendingRecipients.map((recipientId) => ({
      recipient_id: recipientId,
      title,
      message,
      type: 'assessment',
      read: false,
      action_tab: 'assessments',
      reference_id: refId,
    }));
    const fallback = await supabase.from('notifications').insert(fallbackRows);
    if (fallback.error) return { sentCount: 0 };
  }
  return { sentCount: pendingRecipients.length };
}

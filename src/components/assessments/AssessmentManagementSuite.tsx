import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  Eye,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Info,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AssessmentCategory,
  AssessmentParticipant,
  AssessmentPlatform,
  AssessmentRecord,
  AssessmentResult,
  AssessmentScoringPolicy,
  AssessmentStatus,
  IndividualLeaderboardRow,
  OverallLeaderboardRow,
  ParticipantState,
  ResultCompletionStatus,
  StudentRecord,
  UserRole,
} from '../../types';
import {
  ASSESSMENT_CATEGORIES,
  ASSESSMENT_PLATFORMS,
  EXTERNAL_PLATFORM_PRESETS,
  computeAssessmentReportSummary,
  computeIndividualAssessmentLeaderboard,
  computeOverallAssessmentLeaderboard,
  DEFAULT_SCORING_POLICY,
  exportAssessmentReportCsv,
  exportAssessmentReportsWorkbook,
  TIE_BREAKING_POLICY_SUMMARY,
} from '../../utils/assessmentLogic';
import {
  assignAssessmentParticipants,
  createNewScoringPolicyVersion,
  createOrUpdateAssessment,
  dispatchAssessmentNotifications,
  fetchOverallLeaderboardRpc,
  fetchPublishedLeaderboardRpc,
  recordAssessmentResultTx,
  updateParticipantState,
  UpsertAssessmentInput,
} from '../../utils/assessmentService';
import { isSupabaseConfigured } from '../../utils/supabaseClient';
import {
  getAvailableBatches,
  getAvailableForums,
  matchesBatchAndForum,
} from '../../utils/batchUtils';
import { BatchScopeBar } from '../common/BatchScopeBar';
import { EmptyState } from '../common/EmptyState';
import { AssessmentImportWizard } from './AssessmentImportWizard';

export type AssessmentSuiteTab =
  | 'overview'
  | 'manage'
  | 'results'
  | 'individual'
  | 'overall'
  | 'reports';

interface AssessmentManagementSuiteProps {
  userRole: UserRole;
  departmentScope?: string; // Set when HOD views department-restricted mode
  students: StudentRecord[];
  assessments: AssessmentRecord[];
  participants: AssessmentParticipant[];
  results: AssessmentResult[];
  scoringPolicies: AssessmentScoringPolicy[];
  onRefreshAssessments: () => Promise<void> | void;
  onTriggerToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

const STATUS_BADGE: Record<AssessmentStatus, string> = {
  Draft: 'bg-slate-500/15 text-slate-500 border-slate-500/30',
  Scheduled: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  'In Progress': 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  Completed: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  'Results Published': 'bg-teal-500/15 text-teal-500 border-teal-500/30',
};

const EMPTY_FORM: UpsertAssessmentInput = {
  title: '',
  description: '',
  instructions: '',
  category: 'Coding',
  platform: 'HackerRank',
  externalPlatformName: '',
  externalUrl: '',
  maxMarks: 100,
  passingMarks: 40,
  scoringWeight: 1,
  scheduledDate: new Date().toISOString().split('T')[0],
  startTime: '',
  endTime: '',
  conductedDate: '',
  durationMinutes: 60,
  status: 'Scheduled',
  resultsPublished: false,
  targetBatchYear: 'All',
  targetForumName: 'All',
  targetDepartment: 'All',
};

export const AssessmentManagementSuite: React.FC<AssessmentManagementSuiteProps> = ({
  userRole,
  departmentScope,
  students,
  assessments,
  participants,
  results,
  scoringPolicies,
  onRefreshAssessments,
  onTriggerToast,
}) => {
  const canManageAssessments = userRole === 'faculty';
  const [activeSubTab, setActiveSubTab] = useState<AssessmentSuiteTab>('overview');
  const [selectedDepartment, setSelectedDepartment] = useState<string>(departmentScope || 'All');
  const [selectedBatch, setSelectedBatch] = useState<string>('All');
  const [selectedForum, setSelectedForum] = useState<string>('All');
  const [rpcIndividualRows, setRpcIndividualRows] = useState<IndividualLeaderboardRow[]>([]);
  const [rpcOverallRows, setRpcOverallRows] = useState<OverallLeaderboardRow[]>([]);

  // Create/Edit Assessment State
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<UpsertAssessmentInput>(EMPTY_FORM);
  const [savingAssessment, setSavingAssessment] = useState(false);

  // Participant Assignment Drawer State
  const [participantAssessmentId, setParticipantAssessmentId] = useState<string | null>(null);
  const [participantSearch, setParticipantSearch] = useState('');

  // Results Tab State
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string>('');
  const [resultsMode, setResultsMode] = useState<'import' | 'manual'>('import');
  const [manualEdits, setManualEdits] = useState<
    Record<string, { marks: string; status: ResultCompletionStatus; reason: string; comment: string }>
  >({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [savingBulkManual, setSavingBulkManual] = useState(false);

  // Overall Leaderboard Filters + Policy Editor
  const [overallCategory, setOverallCategory] = useState<string>('All');
  const [overallPlatform, setOverallPlatform] = useState<string>('All');
  const [overallDateFrom, setOverallDateFrom] = useState<string>('');
  const [overallDateTo, setOverallDateTo] = useState<string>('');
  const [overallSearch, setOverallSearch] = useState<string>('');
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [policyName, setPolicyName] = useState('Normalized Weighted Scale');
  const [policyScale, setPolicyScale] = useState('100');
  const [policyDesc, setPolicyDesc] = useState('');

  // Date-wise Reports Filters
  const [reportCategory, setReportCategory] = useState<string>('All');
  const [reportPlatform, setReportPlatform] = useState<string>('All');
  const [reportDateFrom, setReportDateFrom] = useState<string>('');
  const [reportDateTo, setReportDateTo] = useState<string>('');

  const availableDepartments = useMemo(() => {
    const set = new Set<string>(['CSE', 'IT', 'AI&DS']);
    for (const s of students) {
      if (s.department) set.add(s.department);
    }
    for (const r of rpcOverallRows) {
      if (r.department) set.add(r.department);
    }
    return Array.from(set);
  }, [students, rpcOverallRows]);

  const scopedStudents = useMemo(() => {
    const activeDept = departmentScope || selectedDepartment;
    return students.filter((s) => {
      if (activeDept !== 'All' && s.department.toLowerCase() !== activeDept.toLowerCase()) {
        return false;
      }
      return matchesBatchAndForum(s, selectedBatch, selectedForum);
    });
  }, [students, departmentScope, selectedDepartment, selectedBatch, selectedForum]);

  const activePolicy = useMemo(() => {
    return scoringPolicies.find((p) => p.isActive) || scoringPolicies[0] || DEFAULT_SCORING_POLICY;
  }, [scoringPolicies]);

  const activeAssessment = useMemo(() => {
    return assessments.find((a) => a.id === selectedAssessmentId) || assessments[0] || null;
  }, [assessments, selectedAssessmentId]);

  const openCreateModal = () => {
    if (!canManageAssessments) {
      onTriggerToast('Only faculty mentors can create or edit assessments.', 'warning');
      return;
    }
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      targetDepartment: departmentScope || 'All',
      scoringPolicyId: activePolicy.id !== 'default-policy-v1' ? activePolicy.id : undefined,
    });
    setShowFormModal(true);
  };

  const openEditModal = (a: AssessmentRecord) => {
    if (!canManageAssessments) {
      onTriggerToast('Only faculty mentors can edit assessments.', 'warning');
      return;
    }
    setEditingId(a.id);
    setForm({
      title: a.title,
      description: a.description,
      instructions: a.instructions,
      category: a.category,
      platform: a.platform,
      externalPlatformName: a.externalPlatformName || '',
      externalUrl: a.externalUrl || '',
      maxMarks: a.maxMarks,
      passingMarks: a.passingMarks,
      scoringWeight: a.scoringWeight,
      scoringPolicyId: a.scoringPolicyId,
      scheduledDate: a.scheduledDate,
      startTime: a.startTime || '',
      endTime: a.endTime || '',
      conductedDate: a.conductedDate || '',
      durationMinutes: a.durationMinutes ?? 60,
      status: a.status,
      resultsPublished: a.resultsPublished,
      targetBatchYear: a.targetBatchYear,
      targetForumName: a.targetForumName,
      targetDepartment: a.targetDepartment,
    });
    setShowFormModal(true);
  };

  const handleSaveAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageAssessments) {
      onTriggerToast('Only faculty mentors can create or modify assessments.', 'warning');
      return;
    }
    if (!form.title.trim()) {
      onTriggerToast('Assessment title is required.', 'warning');
      return;
    }
    setSavingAssessment(true);
    try {
      const res = await createOrUpdateAssessment(form, editingId || undefined);
      if (res.error || !res.data) {
        onTriggerToast(res.error || 'Could not save assessment.', 'warning');
        return;
      }

      // If publishing results, notify assigned participants via deduplicated DB notifications
      if (res.data.resultsPublished) {
        const assignedIds = participants
          .filter((p) => p.assessmentId === res.data!.id)
          .map((p) => p.studentId);
        await dispatchAssessmentNotifications({
          assessmentId: res.data.id,
          assessmentTitle: res.data.title,
          scheduledDate: res.data.scheduledDate,
          recipientIds: assignedIds,
          eventKind: 'published',
        });
      }

      onTriggerToast(
        editingId ? `Updated "${res.data.title}" cleanly.` : `Created "${res.data.title}" cleanly.`,
        'success'
      );
      setSelectedAssessmentId(res.data.id);
      setShowFormModal(false);
      await onRefreshAssessments();
    } finally {
      setSavingAssessment(false);
    }
  };

  const handleQuickPublish = async (a: AssessmentRecord) => {
    if (!canManageAssessments) {
      onTriggerToast('Only faculty mentors can publish assessment results.', 'warning');
      return;
    }
    const res = await createOrUpdateAssessment(
      {
        title: a.title,
        description: a.description,
        instructions: a.instructions,
        category: a.category,
        platform: a.platform,
        externalPlatformName: a.externalPlatformName,
        externalUrl: a.externalUrl,
        maxMarks: a.maxMarks,
        passingMarks: a.passingMarks,
        scoringWeight: a.scoringWeight,
        scoringPolicyId: a.scoringPolicyId,
        scheduledDate: a.scheduledDate,
        startTime: a.startTime,
        endTime: a.endTime,
        conductedDate: a.conductedDate || a.scheduledDate,
        durationMinutes: a.durationMinutes,
        status: 'Results Published',
        resultsPublished: true,
        targetBatchYear: a.targetBatchYear,
        targetForumName: a.targetForumName,
        targetDepartment: a.targetDepartment,
      },
      a.id
    );
    if (res.error) {
      onTriggerToast(res.error, 'warning');
      return;
    }
    const targetIds = participants.filter((p) => p.assessmentId === a.id).map((p) => p.studentId);
    const notif = await dispatchAssessmentNotifications({
      assessmentId: a.id,
      assessmentTitle: a.title,
      scheduledDate: a.scheduledDate,
      recipientIds: targetIds,
      eventKind: 'published',
    });
    onTriggerToast(
      `Published results for "${a.title}"${notif.sentCount > 0 ? ` (${notif.sentCount} notification(s) sent)` : ''}.`,
      'success'
    );
    await onRefreshAssessments();
  };

  const handleAssignScopedSquad = async (a: AssessmentRecord) => {
    const matchingStudents = scopedStudents.filter((s) =>
      matchesBatchAndForum(s, a.targetBatchYear, a.targetForumName)
    );
    const ids = matchingStudents.map((s) => s.id);
    if (ids.length === 0) {
      onTriggerToast('No Elite Squad students match the current cohort/batch filter.', 'warning');
      return;
    }
    const res = await assignAssessmentParticipants(a.id, ids);
    if (res.error) {
      onTriggerToast(res.error, 'warning');
      return;
    }
    if (a.status !== 'Draft') {
      await dispatchAssessmentNotifications({
        assessmentId: a.id,
        assessmentTitle: a.title,
        scheduledDate: a.scheduledDate,
        recipientIds: ids,
        eventKind: 'assigned',
      });
    }
    onTriggerToast(`Assigned ${res.assignedCount} new participant(s) to "${a.title}".`, 'success');
    await onRefreshAssessments();
  };

  const handleParticipantStateChange = async (
    assessmentId: string,
    studentId: string,
    state: ParticipantState
  ) => {
    let reason: string | undefined;
    if (state === 'Exempted') {
      reason = 'Staff Exemption Recorded';
    }
    const res = await updateParticipantState(assessmentId, studentId, state, reason);
    if (res.error) {
      onTriggerToast(res.error, 'warning');
      return;
    }
    onTriggerToast(`Updated participant status to ${state}.`, 'success');
    await onRefreshAssessments();
  };

  const handleSaveManualScore = async (assessment: AssessmentRecord, studentId: string) => {
    const existing = results.find(
      (r) => r.assessmentId === assessment.id && r.studentId === studentId
    );
    const edit = manualEdits[studentId];
    const marksNum = Number(edit?.marks);
    if (!edit || edit.marks.trim() === '' || Number.isNaN(marksNum)) {
      onTriggerToast('Enter a valid numeric score first.', 'warning');
      return;
    }
    if (existing && !edit.reason.trim()) {
      onTriggerToast('Correction reason is required when modifying an existing score.', 'warning');
      return;
    }

    setSavingStudentId(studentId);
    try {
      const res = await recordAssessmentResultTx({
        assessmentId: assessment.id,
        studentId,
        obtainedMarks: marksNum,
        attemptNumber: existing?.attemptNumber || 1,
        completionStatus: edit.status || 'Submitted',
        facultyComment: edit.comment || undefined,
        correctionReason: edit.reason || 'Recorded manually by staff',
        allowCorrection: Boolean(existing),
      });
      if (res.error) {
        onTriggerToast(res.error, 'warning');
        return;
      }
      onTriggerToast(existing ? 'Corrected score & logged audit entry.' : 'Saved student score cleanly.', 'success');
      await onRefreshAssessments();
    } finally {
      setSavingStudentId(null);
    }
  };

  const handleSaveAllManualScores = async (assessment: AssessmentRecord) => {
    const entries = Object.entries(manualEdits).filter(
      ([, edit]) => edit && String(edit.marks ?? '').trim() !== ''
    );
    if (entries.length === 0) {
      onTriggerToast('Type marks for at least one student first.', 'warning');
      return;
    }

    setSavingBulkManual(true);
    let saved = 0;
    let skipped = 0;
    try {
      for (const [studentId, edit] of entries) {
        const marksNum = Number(edit.marks);
        if (Number.isNaN(marksNum) || marksNum < 0 || marksNum > assessment.maxMarks) {
          skipped += 1;
          continue;
        }
        const existing = results.find(
          (r) => r.assessmentId === assessment.id && r.studentId === studentId
        );
        if (existing && Number(existing.obtainedMarks) === marksNum && !edit.reason.trim()) {
          continue;
        }
        if (existing && !edit.reason.trim()) {
          skipped += 1;
          continue;
        }
        const res = await recordAssessmentResultTx({
          assessmentId: assessment.id,
          studentId,
          obtainedMarks: marksNum,
          attemptNumber: existing?.attemptNumber || 1,
          completionStatus: edit.status || 'Submitted',
          facultyComment: edit.comment || undefined,
          correctionReason: edit.reason || 'Bulk spreadsheet entry by staff',
          allowCorrection: Boolean(existing),
        });
        if (!res.error) saved += 1;
        else skipped += 1;
      }

      if (saved > 0) {
        onTriggerToast(
          `Saved ${saved} student score(s) permanently${skipped > 0 ? ` (${skipped} skipped — check range/reason)` : ''}.`,
          'success'
        );
        setManualEdits({});
        await onRefreshAssessments();
      } else {
        onTriggerToast(
          'No scores could be saved. Check marks are within 0 to Max Marks and provide a reason when editing existing marks.',
          'warning'
        );
      }
    } finally {
      setSavingBulkManual(false);
    }
  };

  const handleSavePolicyVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    const maxVersion = scoringPolicies.reduce((m, p) => Math.max(m, p.versionNumber), 1);
    const res = await createNewScoringPolicyVersion({
      name: policyName,
      description: policyDesc,
      normalizedScale: Number(policyScale) || 100,
      minEligibilityPct: 0,
      currentMaxVersion: maxVersion,
    });
    if (res.error) {
      onTriggerToast(res.error, 'warning');
      return;
    }
    onTriggerToast(`Activated Scoring Policy v${maxVersion + 1}. Historical points remain intact.`, 'success');
    setShowPolicyModal(false);
    await onRefreshAssessments();
  };

  // Real summary KPIs (zero placeholder stats)
  const overviewStats = useMemo(() => {
    const scheduled = assessments.filter(
      (a) => a.status === 'Scheduled' || a.status === 'In Progress'
    ).length;
    const published = assessments.filter((a) => a.resultsPublished).length;
    const scopedIds = new Set(scopedStudents.map((s) => s.id));
    const scopedSubmissions = results.filter((r) => scopedIds.has(r.studentId)).length;
    return {
      totalAssessments: assessments.length,
      scheduled,
      published,
      scopedSubmissions,
    };
  }, [assessments, results, scopedStudents]);

  // Cross-department SECURITY DEFINER RPC hydration for HOD & Principal oversight under live Supabase RLS
  useEffect(() => {
    if (!isSupabaseConfigured || canManageAssessments) return;
    let cancelled = false;
    if (activeAssessment?.id) {
      fetchPublishedLeaderboardRpc(activeAssessment.id, activeAssessment.passingMarks)
        .then((rows) => {
          if (!cancelled) setRpcIndividualRows(rows);
        })
        .catch(() => {});
    } else {
      setRpcIndividualRows([]);
    }
    fetchOverallLeaderboardRpc({
      category: overallCategory,
      batchYear: selectedBatch,
      dateFrom: overallDateFrom || undefined,
      dateTo: overallDateTo || undefined,
    })
      .then((rows) => {
        if (!cancelled) setRpcOverallRows(rows);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    canManageAssessments,
    activeAssessment?.id,
    activeAssessment?.passingMarks,
    overallCategory,
    selectedBatch,
    overallDateFrom,
    overallDateTo,
  ]);

  const individualLeaderboard = useMemo(() => {
    if (!activeAssessment) return [];
    const localRows = computeIndividualAssessmentLeaderboard(
      activeAssessment,
      results,
      participants,
      scopedStudents,
      userRole
    );
    if (!canManageAssessments && rpcIndividualRows.length > localRows.length) {
      const activeDept = departmentScope || selectedDepartment;
      return rpcIndividualRows.filter((row) => {
        if (activeDept !== 'All' && row.department.toLowerCase() !== activeDept.toLowerCase()) {
          return false;
        }
        if (selectedBatch !== 'All' && row.batchYear !== selectedBatch) {
          return false;
        }
        return true;
      });
    }
    return localRows;
  }, [
    activeAssessment,
    results,
    participants,
    scopedStudents,
    userRole,
    canManageAssessments,
    rpcIndividualRows,
    departmentScope,
    selectedDepartment,
    selectedBatch,
  ]);

  const overallLeaderboard = useMemo(() => {
    const activeDept = departmentScope || selectedDepartment;
    const localRows = computeOverallAssessmentLeaderboard(
      assessments,
      results,
      participants,
      scopedStudents,
      userRole,
      {
        category: overallCategory,
        platform: overallPlatform,
        dateFrom: overallDateFrom,
        dateTo: overallDateTo,
        batchYear: selectedBatch,
        forumName: selectedForum,
        department: activeDept,
        searchQuery: overallSearch,
      }
    );
    if (!canManageAssessments && rpcOverallRows.length > localRows.length) {
      const q = overallSearch.trim().toLowerCase();
      return rpcOverallRows.filter((row) => {
        if (activeDept !== 'All' && row.department.toLowerCase() !== activeDept.toLowerCase()) {
          return false;
        }
        if (selectedForum !== 'All' && row.forumName !== selectedForum) {
          return false;
        }
        if (q && !row.studentName.toLowerCase().includes(q) && !row.rollNo.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
    }
    return localRows;
  }, [
    assessments,
    results,
    participants,
    scopedStudents,
    userRole,
    overallCategory,
    overallPlatform,
    overallDateFrom,
    overallDateTo,
    selectedBatch,
    selectedForum,
    departmentScope,
    selectedDepartment,
    overallSearch,
    canManageAssessments,
    rpcOverallRows,
  ]);

  const filteredReports = useMemo(() => {
    return assessments
      .filter((a) => {
        if (reportCategory !== 'All' && a.category !== reportCategory) return false;
        if (reportPlatform !== 'All' && a.platform !== reportPlatform) return false;
        const effDate = a.conductedDate || a.scheduledDate;
        if (reportDateFrom && effDate < reportDateFrom) return false;
        if (reportDateTo && effDate > reportDateTo) return false;
        return true;
      })
      .map((a) =>
        computeAssessmentReportSummary(a, participants, results, scopedStudents, userRole)
      );
  }, [
    assessments,
    participants,
    results,
    scopedStudents,
    userRole,
    reportCategory,
    reportPlatform,
    reportDateFrom,
    reportDateTo,
  ]);

  const drawerAssessment = useMemo(
    () => assessments.find((a) => a.id === participantAssessmentId) || null,
    [assessments, participantAssessmentId]
  );

  const subTabs: Array<{ id: AssessmentSuiteTab; label: string; icon: React.ElementType }> = canManageAssessments
    ? [
        { id: 'overview', label: 'Assessment Overview', icon: BarChart3 },
        { id: 'manage', label: 'Manage Assessments', icon: ClipboardList },
        { id: 'results', label: 'Assessment Results', icon: FileSpreadsheet },
        { id: 'individual', label: 'Individual Leaderboards', icon: Award },
        { id: 'overall', label: 'Overall Leaderboard', icon: Trophy },
        { id: 'reports', label: 'Date-wise Reports', icon: Calendar },
      ]
    : [
        { id: 'overview', label: 'Assessment Overview', icon: BarChart3 },
        { id: 'manage', label: 'Assessments Conducted', icon: ClipboardList },
        { id: 'individual', label: 'Individual Leaderboards', icon: Award },
        { id: 'overall', label: 'Overall Leaderboard', icon: Trophy },
        { id: 'reports', label: 'Date-wise Reports', icon: Calendar },
      ];

  return (
    <div className="space-y-6">
      {/* Header + Sub-nav */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Elite Squad Assessment Engine
            </span>
            <h2 className="text-xl font-bold font-serif-display text-[#0A192F] dark:text-white mt-0.5">
              {canManageAssessments
                ? 'Assessment & Performance Management'
                : 'Institutional Assessments & Leaderboards (Read-Only Oversight)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {canManageAssessments
                ? 'Permanent records, audited CSV/Excel/paste imports, normalized multi-platform scoring, and publication-safe leaderboards.'
                : 'View all conducted assessments, test dates, cross-department student results, and rankings. Creating tests and uploading results are handled exclusively by Faculty.'}
            </p>
          </div>
          {canManageAssessments ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-colors shadow-sm shrink-0"
            >
              <Plus className="w-4 h-4" />
              Create Assessment
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-semibold shrink-0">
              <Eye className="w-3.5 h-3.5" />
              Read-Only Oversight · Managed by Faculty
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all border ${
                  active
                    ? 'bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 dark:font-bold border-[#0A192F] dark:border-amber-400 shadow-sm'
                    : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-100 border-slate-300 dark:border-white/20 hover:bg-slate-200 dark:hover:bg-white/15'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cohort / Batch & Department Filter Bar */}
      <div className="space-y-2">
        {!departmentScope && (
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl px-4 py-3 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-amber-500" />
              Department View:
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDepartment('All')}
                className={`px-3 py-1 rounded-lg font-semibold border transition-colors cursor-pointer ${
                  selectedDepartment === 'All'
                    ? 'bg-amber-500 text-black border-amber-500 font-bold'
                    : 'bg-slate-50 dark:bg-[#081524] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
                }`}
              >
                All Departments
              </button>
              {availableDepartments.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setSelectedDepartment(dept)}
                  className={`px-3 py-1 rounded-lg font-semibold border transition-colors cursor-pointer ${
                    selectedDepartment === dept
                      ? 'bg-amber-500 text-black border-amber-500 font-bold'
                      : 'bg-slate-50 dark:bg-[#081524] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
                  }`}
                >
                  {dept}
                </button>
              ))}
            </div>
          </div>
        )}

        <BatchScopeBar
          students={scopedStudents.length > 0 ? scopedStudents : students}
          selectedBatch={selectedBatch}
          onChangeBatch={setSelectedBatch}
          selectedForum={selectedForum}
          onChangeForum={setSelectedForum}
          scopedCount={scopedStudents.length}
          labelPrefix="Assessment Scope"
        />
      </div>

      {/* 1. ASSESSMENT OVERVIEW */}
      {activeSubTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Assessments</p>
              <p className="text-2xl font-bold font-mono text-[#0A192F] dark:text-white mt-1">
                {overviewStats.totalAssessments}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Scheduled / Active</p>
              <p className="text-2xl font-bold font-mono text-amber-500 mt-1">{overviewStats.scheduled}</p>
            </div>
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Results Published</p>
              <p className="text-2xl font-bold font-mono text-teal-500 mt-1">{overviewStats.published}</p>
            </div>
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Recorded Scores</p>
              <p className="text-2xl font-bold font-mono text-[#0A192F] dark:text-white mt-1">
                {overviewStats.scopedSubmissions}
              </p>
            </div>
          </div>

          {assessments.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No Assessments Created Yet"
              description={
                canManageAssessments
                  ? 'Elite Track enforces zero fabricated or demo assessments. Create your first assessment to assign Elite Squad students, import HackerRank/external scores or record internal results, and generate cumulative leaderboards.'
                  : 'No assessments have been conducted by faculty yet. Once faculty create tests and upload scores, schedules and leaderboards will appear here automatically.'
              }
              actionText={canManageAssessments ? 'Create First Assessment' : undefined}
              onAction={canManageAssessments ? openCreateModal : undefined}
            />
          ) : (
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-[#0A192F] dark:text-white">Recent Assessments</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {assessments.slice(0, 6).map((a) => {
                  const summary = computeAssessmentReportSummary(a, participants, results, scopedStudents, userRole);
                  return (
                    <div
                      key={a.id}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-[#0A192F] dark:text-white">{a.title}</h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {a.category} · {a.externalPlatformName || a.platform} · {a.scheduledDate}
                          </p>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[a.status]}`}>
                          {a.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                        <span>
                          Assigned: <strong>{summary.assignedCount}</strong> · Submitted:{' '}
                          <strong className="text-teal-500">{summary.submittedCount}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAssessmentId(a.id);
                            setActiveSubTab(canManageAssessments ? 'results' : 'individual');
                          }}
                          className="text-amber-500 font-semibold hover:underline cursor-pointer"
                        >
                          {canManageAssessments ? 'Manage Results →' : 'View Leaderboard →'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. ASSESSMENTS CONDUCTED / MANAGE ASSESSMENTS */}
      {activeSubTab === 'manage' && (
        <div className="space-y-4">
          {assessments.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No Assessments Scheduled"
              description={
                canManageAssessments
                  ? 'Create a coding, technical, aptitude, or internal Elite Track quiz assessment to manage lifecycle and participants.'
                  : 'No assessments have been scheduled or conducted by faculty yet.'
              }
              actionText={canManageAssessments ? 'Create Assessment' : undefined}
              onAction={canManageAssessments ? openCreateModal : undefined}
            />
          ) : (
            <div className="space-y-3">
              {assessments.map((a) => {
                const summary = computeAssessmentReportSummary(a, participants, results, scopedStudents, userRole);
                return (
                  <div
                    key={a.id}
                    className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_BADGE[a.status]}`}>
                          {a.status}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {a.category}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          {a.externalPlatformName || a.platform}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          Max {a.maxMarks} marks · Weight {a.scoringWeight}×
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-[#0A192F] dark:text-white">{a.title}</h4>
                      {a.description && <p className="text-xs text-slate-500 dark:text-slate-400">{a.description}</p>}
                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 pt-1">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-amber-500" />
                          Scheduled: {a.scheduledDate}
                          {a.conductedDate ? ` · Conducted: ${a.conductedDate}` : ''}
                        </span>
                        {a.durationMinutes && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {a.durationMinutes} min
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-teal-500" />
                          Assigned: {summary.assignedCount} · Submitted: {summary.submittedCount} · Absent: {summary.absentCount} · Exempted: {summary.exemptedCount}
                        </span>
                        {a.externalUrl && (
                          <a
                            href={a.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-teal-500 hover:underline font-medium"
                          >
                            External Link <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canManageAssessments ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(a)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-amber-500 flex items-center gap-1.5"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setParticipantAssessmentId(a.id)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-teal-500 flex items-center gap-1.5"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-teal-500" /> Participants
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAssessmentId(a.id);
                              setActiveSubTab('results');
                            }}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:text-amber-500 flex items-center gap-1.5"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-amber-500" /> Results
                          </button>
                          {!a.resultsPublished && (
                            <button
                              type="button"
                              onClick={() => handleQuickPublish(a)}
                              className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5"
                            >
                              <Send className="w-3.5 h-3.5" /> Publish
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAssessmentId(a.id);
                            setActiveSubTab('individual');
                          }}
                          className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5" /> View Results Leaderboard
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. ASSESSMENT RESULTS (IMPORT + MANUAL / CORRECTION — FACULTY ONLY) */}
      {activeSubTab === 'results' && canManageAssessments && (
        <div className="space-y-5">
          {!activeAssessment ? (
            <EmptyState
              icon={FileSpreadsheet}
              title="Select or Create an Assessment First"
              description="Once an assessment is created, you can upload HackerRank/external CSV or Excel sheets or record internal quiz scores here."
              actionText="Create Assessment"
              onAction={openCreateModal}
            />
          ) : (
            <>
              <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider shrink-0">
                    Assessment:
                  </label>
                  <select
                    value={activeAssessment.id}
                    onChange={(e) => setSelectedAssessmentId(e.target.value)}
                    className="w-full max-w-md px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0A192F] dark:text-white"
                  >
                    {assessments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.scheduledDate} · {a.platform} · Max {a.maxMarks})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setResultsMode('import')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      resultsMode === 'import'
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-slate-100 dark:bg-[#081524] text-slate-500'
                    }`}
                  >
                    Import (Excel / Paste / Screenshot)
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultsMode('manual')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      resultsMode === 'manual'
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-slate-100 dark:bg-[#081524] text-slate-500'
                    }`}
                  >
                    Excel-Like Sheet Entry
                  </button>
                </div>
              </div>

              {resultsMode === 'import' ? (
                <AssessmentImportWizard
                  assessment={activeAssessment}
                  students={scopedStudents}
                  participants={participants}
                  existingResults={results}
                  onImportComplete={onRefreshAssessments}
                  onPublishLeaderboard={async () => {
                    await handleQuickPublish(activeAssessment);
                    setActiveSubTab('individual');
                  }}
                  onTriggerToast={onTriggerToast}
                />
              ) : (
                <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold text-[#0A192F] dark:text-white">
                        Excel-Like Score Sheet — Max {activeAssessment.maxMarks} Marks
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Type marks and press Enter or ↓/↑ to move cleanly between students, then click Save All Entered Scores. Existing marks stay protected by audit reason.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={savingBulkManual}
                        onClick={() => void handleSaveAllManualScores(activeAssessment)}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold cursor-pointer"
                      >
                        {savingBulkManual ? 'Saving Sheet...' : 'Save All Entered Scores'}
                      </button>
                      {!activeAssessment.resultsPublished && (
                        <button
                          type="button"
                          onClick={async () => {
                            await handleQuickPublish(activeAssessment);
                            setActiveSubTab('individual');
                          }}
                          className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Publish &amp; View Rank
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-3">Student</th>
                          <th className="px-4 py-3">Participant State</th>
                          <th className="px-4 py-3">Saved Score</th>
                          <th className="px-4 py-3">New / Corrected Marks</th>
                          <th className="px-4 py-3">Completion</th>
                          <th className="px-4 py-3">Correction Reason (if editing)</th>
                          <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {scopedStudents.map((stu, stuIdx) => {
                          const existingRes = results.find(
                            (r) => r.assessmentId === activeAssessment.id && r.studentId === stu.id
                          );
                          const part = participants.find(
                            (p) => p.assessmentId === activeAssessment.id && p.studentId === stu.id
                          );
                          const draft = manualEdits[stu.id] || {
                            marks: existingRes ? String(existingRes.obtainedMarks) : '',
                            status: existingRes?.completionStatus || 'Submitted',
                            reason: '',
                            comment: existingRes?.facultyComment || '',
                          };

                          return (
                            <tr key={stu.id}>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-[#0A192F] dark:text-white">{stu.name}</div>
                                <div className="text-[11px] font-mono text-slate-400">
                                  {stu.rollNo} · {stu.department}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <select
                                  value={part?.participationState || 'Assigned'}
                                  onChange={(e) =>
                                    handleParticipantStateChange(
                                      activeAssessment.id,
                                      stu.id,
                                      e.target.value as ParticipantState
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
                                >
                                  {(['Assigned', 'Submitted', 'Absent', 'Exempted', 'Not Attempted'] as ParticipantState[]).map(
                                    (st) => (
                                      <option key={st} value={st}>
                                        {st}
                                      </option>
                                    )
                                  )}
                                </select>
                              </td>
                              <td className="px-4 py-3 font-mono font-bold">
                                {existingRes
                                  ? `${existingRes.obtainedMarks} / ${activeAssessment.maxMarks} (${existingRes.percentage}%)`
                                  : 'Not recorded'}
                              </td>
                              <td className="px-4 py-3">
                                <input
                                  type="number"
                                  min={0}
                                  max={activeAssessment.maxMarks}
                                  step="0.5"
                                  data-sheet-row={stuIdx}
                                  placeholder={`0 - ${activeAssessment.maxMarks}`}
                                  value={draft.marks}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === 'ArrowDown') {
                                      e.preventDefault();
                                      const nextEl = document.querySelector<HTMLInputElement>(
                                        `input[data-sheet-row="${stuIdx + 1}"]`
                                      );
                                      nextEl?.focus();
                                      nextEl?.select();
                                    } else if (e.key === 'ArrowUp') {
                                      e.preventDefault();
                                      const prevEl = document.querySelector<HTMLInputElement>(
                                        `input[data-sheet-row="${stuIdx - 1}"]`
                                      );
                                      prevEl?.focus();
                                      prevEl?.select();
                                    }
                                  }}
                                  onChange={(e) =>
                                    setManualEdits((prev) => ({
                                      ...prev,
                                      [stu.id]: { ...draft, marks: e.target.value },
                                    }))
                                  }
                                  className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 font-mono text-xs focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 outline-none"
                                />
                              </td>
                              <td className="px-4 py-3">
                                <select
                                  value={draft.status}
                                  onChange={(e) =>
                                    setManualEdits((prev) => ({
                                      ...prev,
                                      [stu.id]: {
                                        ...draft,
                                        status: e.target.value as ResultCompletionStatus,
                                      },
                                    }))
                                  }
                                  className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
                                >
                                  <option value="Submitted">Submitted</option>
                                  <option value="Partial">Partial</option>
                                  <option value="Disqualified">Disqualified</option>
                                </select>
                              </td>
                              <td className="px-4 py-3">
                                <input
                                  type="text"
                                  placeholder={existingRes ? 'Required reason to correct' : 'Optional note'}
                                  value={draft.reason}
                                  onChange={(e) =>
                                    setManualEdits((prev) => ({
                                      ...prev,
                                      [stu.id]: { ...draft, reason: e.target.value },
                                    }))
                                  }
                                  className="w-full min-w-[160px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
                                />
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  disabled={savingStudentId === stu.id}
                                  onClick={() => handleSaveManualScore(activeAssessment, stu.id)}
                                  className="px-3 py-1.5 rounded-lg bg-[#0D9488] hover:bg-teal-500 text-white text-xs font-semibold disabled:opacity-50"
                                >
                                  {savingStudentId === stu.id
                                    ? 'Saving...'
                                    : existingRes
                                    ? 'Correct Score'
                                    : 'Save Score'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 4. INDIVIDUAL ASSESSMENT LEADERBOARDS */}
      {activeSubTab === 'individual' && (
        <div className="space-y-4">
          {assessments.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No Assessment Leaderboards Yet"
              description="Rankings are calculated directly from persisted student submissions once an assessment has recorded results."
            />
          ) : (
            <>
              <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider shrink-0">
                    Leaderboard For:
                  </label>
                  <select
                    value={activeAssessment?.id || ''}
                    onChange={(e) => setSelectedAssessmentId(e.target.value)}
                    className="w-full max-w-md px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    {assessments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.scheduledDate}) — {a.status}
                      </option>
                    ))}
                  </select>
                </div>
                {activeAssessment && !activeAssessment.resultsPublished && (
                  <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                    Unpublished Preview (Hidden from Students)
                  </span>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-[#081524] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-500 shrink-0" />
                <span>{TIE_BREAKING_POLICY_SUMMARY}</span>
              </div>

              {individualLeaderboard.length === 0 ? (
                <EmptyState
                  icon={Trophy}
                  title="No Submitted Scores for This Assessment"
                  description="Only students who submitted results are ranked here. Absent, exempted, and not-attempted students are excluded cleanly."
                />
              ) : (
                <>
                  {/* Clean Top-3 Podium Highlight ("Who came 1st") */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {individualLeaderboard.slice(0, 3).map((topRow, idx) => {
                      const medal = idx === 0 ? '1st Place' : idx === 1 ? '2nd Place' : '3rd Place';
                      const tone =
                        idx === 0
                          ? 'border-amber-500/50 bg-gradient-to-br from-amber-500/15 to-amber-500/5'
                          : idx === 1
                          ? 'border-slate-400/40 bg-white dark:bg-[#0E2033]'
                          : 'border-orange-500/35 bg-white dark:bg-[#0E2033]';
                      return (
                        <div key={`podium-${topRow.studentId}-${topRow.attemptNumber}`} className={`rounded-2xl p-4 border shadow-sm flex items-center justify-between gap-3 ${tone}`}>
                          <div className="min-w-0">
                            <span className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full mb-1 ${
                              idx === 0 ? 'bg-amber-500 text-black' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}>
                              #{topRow.rank} · {medal}
                            </span>
                            <p className="text-sm font-bold text-[#0A192F] dark:text-white truncate">{topRow.studentName}</p>
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              {topRow.rollNo} · {topRow.department}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-base font-black font-mono text-amber-500">
                              {topRow.obtainedMarks} / {topRow.maxMarks}
                            </p>
                            <p className="text-[11px] font-mono font-bold text-teal-600 dark:text-teal-400">
                              {topRow.percentage}%
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Rank</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Department / Batch</th>
                        <th className="px-4 py-3">Score</th>
                        <th className="px-4 py-3">Percentage</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Submitted At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {individualLeaderboard.map((row) => (
                        <tr key={`${row.studentId}-${row.attemptNumber}`}>
                          <td className="px-4 py-3 font-mono font-bold text-amber-500">#{row.rank}</td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#0A192F] dark:text-white">{row.studentName}</div>
                            <div className="text-[11px] font-mono text-slate-400">{row.rollNo}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {row.department} · {row.batchYear}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold">
                            {row.obtainedMarks} / {row.maxMarks}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-teal-600 dark:text-teal-400">
                            {row.percentage}%
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                row.isPassed
                                  ? 'bg-teal-500/15 text-teal-500'
                                  : 'bg-rose-500/15 text-rose-500'
                              }`}
                            >
                              {row.completionStatus}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                            {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* 5. OVERALL ELITE SQUAD CUMULATIVE LEADERBOARD */}
      {activeSubTab === 'overall' && (
        <div className="space-y-4">
          {/* Scoring Policy Card */}
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0A192F] dark:text-white">
                <Settings className="w-3.5 h-3.5 text-amber-500" />
                Active Scoring Policy: {activePolicy.name} (v{activePolicy.versionNumber})
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {activePolicy.description ||
                  `Normalized 0–${activePolicy.normalizedScale} points × assessment weight. Unattempted/exempted assessments are never scored zero.`}
              </p>
            </div>
            {canManageAssessments && (
              <button
                type="button"
                onClick={() => setShowPolicyModal(true)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-amber-500 shrink-0"
              >
                New Policy Version
              </button>
            )}
          </div>

          {/* Filters */}
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search student or roll..."
                value={overallSearch}
                onChange={(e) => setOverallSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>
            <select
              value={overallCategory}
              onChange={(e) => setOverallCategory(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
            >
              <option value="All">All Categories</option>
              {ASSESSMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={overallPlatform}
              onChange={(e) => setOverallPlatform(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
            >
              <option value="All">All Platforms</option>
              {ASSESSMENT_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={overallDateFrom}
              onChange={(e) => setOverallDateFrom(e.target.value)}
              aria-label="Date From"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              type="date"
              value={overallDateTo}
              onChange={(e) => setOverallDateTo(e.target.value)}
              aria-label="Date To"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
            />
          </div>

          {overallLeaderboard.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title="No Cumulative Leaderboard Data Yet"
              description="Cumulative rankings appear once students have persisted assessment results matching your selected filters."
            />
          ) : (
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Dept / Batch</th>
                    <th className="px-4 py-3">Attempted / Assigned</th>
                    <th className="px-4 py-3">Normalized Points</th>
                    <th className="px-4 py-3">Avg Percentage</th>
                    <th className="px-4 py-3 text-right">Breakdown</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overallLeaderboard.map((row) => (
                    <React.Fragment key={row.studentId}>
                      <tr>
                        <td className="px-4 py-3 font-mono font-bold text-amber-500">#{row.rank}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#0A192F] dark:text-white">{row.studentName}</div>
                          <div className="text-[11px] font-mono text-slate-400">{row.rollNo}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {row.department} · {row.batchYear}
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {row.assessmentsAttempted} / {row.totalEligibleAssessments}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-amber-500">{row.weightedScore}</td>
                        <td className="px-4 py-3 font-mono font-bold text-teal-500">{row.averagePercentage}%</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStudentId(expandedStudentId === row.studentId ? null : row.studentId)
                            }
                            className="text-xs font-semibold text-[#0D9488] hover:underline"
                          >
                            {expandedStudentId === row.studentId ? 'Hide' : 'Inspect'}
                          </button>
                        </td>
                      </tr>
                      {expandedStudentId === row.studentId && (
                        <tr>
                          <td colSpan={7} className="bg-slate-50 dark:bg-[#081524] px-5 py-3">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                              Per-Assessment Contributions for {row.studentName}
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                              {row.contributions.map((c) => (
                                <div
                                  key={c.assessmentId}
                                  className="p-2.5 rounded-lg bg-white dark:bg-[#0E2033] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                                >
                                  <div>
                                    <p className="font-semibold text-[#0A192F] dark:text-white">{c.title}</p>
                                    <p className="text-[11px] text-slate-400">
                                      {c.conductedDate} · {c.category} · Weight {c.weight}×
                                    </p>
                                  </div>
                                  <div className="text-right font-mono">
                                    <div className="font-bold text-teal-500">{c.percentage}%</div>
                                    <div className="text-[11px] text-amber-500">+{c.normalizedPoints} pts</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 6. DATE-WISE REPORTS */}
      {activeSubTab === 'reports' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1">
              <select
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="All">All Categories</option>
                {ASSESSMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={reportPlatform}
                onChange={(e) => setReportPlatform(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="All">All Platforms</option>
                {ASSESSMENT_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={reportDateFrom}
                onChange={(e) => setReportDateFrom(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
              />
              <input
                type="date"
                value={reportDateTo}
                onChange={(e) => setReportDateTo(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={filteredReports.length === 0}
              onClick={() =>
                exportAssessmentReportsWorkbook(
                  filteredReports,
                  overallLeaderboard,
                  departmentScope || 'EliteSquad'
                )
              }
              className="px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-teal-500 disabled:opacity-40 text-white text-xs font-bold shrink-0"
            >
              Export Workbook (.xlsx)
            </button>
          </div>

          {filteredReports.length === 0 ? (
            <EmptyState
              icon={Filter}
              title="No Assessments Match These Filters"
              description="Adjust your date range, category, or platform filter — or create an assessment first."
            />
          ) : (
            <div className="space-y-3">
              {filteredReports.map((rep) => (
                <div
                  key={rep.assessment.id}
                  className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#0A192F] dark:text-white">{rep.assessment.title}</h4>
                      <p className="text-[11px] text-slate-500">
                        Date: {rep.assessment.conductedDate || rep.assessment.scheduledDate} · {rep.assessment.category} ·{' '}
                        {rep.assessment.externalPlatformName || rep.assessment.platform} · {rep.assessment.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => exportAssessmentReportCsv(rep)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-amber-500 shrink-0"
                    >
                      Download CSV
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-center">
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081524]">
                      <div className="text-[10px] text-slate-400 uppercase">Assigned</div>
                      <div className="text-sm font-bold font-mono">{rep.assignedCount}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081524]">
                      <div className="text-[10px] text-slate-400 uppercase">Submitted</div>
                      <div className="text-sm font-bold font-mono text-teal-500">{rep.submittedCount}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081524]">
                      <div className="text-[10px] text-slate-400 uppercase">Absent</div>
                      <div className="text-sm font-bold font-mono text-rose-500">{rep.absentCount}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081524]">
                      <div className="text-[10px] text-slate-400 uppercase">Pending</div>
                      <div className="text-sm font-bold font-mono text-amber-500">{rep.pendingCount}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081524]">
                      <div className="text-[10px] text-slate-400 uppercase">Exempted</div>
                      <div className="text-sm font-bold font-mono text-blue-400">{rep.exemptedCount}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081524]">
                      <div className="text-[10px] text-slate-400 uppercase">Highest</div>
                      <div className="text-sm font-bold font-mono">{rep.highestScore ?? '—'}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081524]">
                      <div className="text-[10px] text-slate-400 uppercase">Lowest</div>
                      <div className="text-sm font-bold font-mono">{rep.lowestScore ?? '—'}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081524]">
                      <div className="text-[10px] text-slate-400 uppercase">Average</div>
                      <div className="text-sm font-bold font-mono text-teal-500">
                        {rep.averagePercentage !== null ? `${rep.averagePercentage}%` : '—'}
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 italic">{rep.populationNote}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT ASSESSMENT MODAL */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAssessment}
            className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-700 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-[#0A192F] dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-500" />
                {editingId ? 'Edit Assessment' : 'Create Elite Squad Assessment'}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="md:col-span-2">
                <label className="font-semibold block mb-1">Assessment Title *</label>
                <input
                  required
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., DSA Weekly Contest — Trees & Graphs"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as AssessmentCategory })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                >
                  {ASSESSMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold block mb-1">Assessment Platform *</label>
                <select
                  value={form.platform}
                  onChange={(e) => {
                    const nextPlat = e.target.value as AssessmentPlatform;
                    setForm({
                      ...form,
                      platform: nextPlat,
                      externalPlatformName:
                        nextPlat === 'Other External Platform'
                          ? form.externalPlatformName || 'College LMS / Moodle Quiz'
                          : '',
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                >
                  {ASSESSMENT_PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 p-3 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800 space-y-2">
                <label className="font-semibold block text-[11px] text-slate-600 dark:text-slate-300">
                  Quick Quiz / Contest Platform Presets (or Custom Platform Name)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EXTERNAL_PLATFORM_PRESETS.map((preset) => {
                    const isHackerRank = preset === 'HackerRank';
                    const isSelected = isHackerRank
                      ? form.platform === 'HackerRank'
                      : form.platform === 'Other External Platform' && form.externalPlatformName === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            platform: isHackerRank ? 'HackerRank' : 'Other External Platform',
                            externalPlatformName: isHackerRank ? '' : preset,
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500 text-black border-amber-500 font-bold'
                            : 'bg-white dark:bg-[#0E2033] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/50'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
                {form.platform === 'Other External Platform' && (
                  <input
                    type="text"
                    value={form.externalPlatformName || ''}
                    onChange={(e) => setForm({ ...form, externalPlatformName: e.target.value })}
                    placeholder="Enter platform name (e.g., College Moodle LMS, Google Forms, Quizizz)"
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#0E2033] border border-slate-200 dark:border-slate-700 text-xs"
                  />
                )}
              </div>

              <div>
                <label className="font-semibold block mb-1">Scheduled Date *</label>
                <input
                  required
                  type="date"
                  value={form.scheduledDate}
                  onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Lifecycle Status</label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      status: e.target.value as AssessmentStatus,
                      resultsPublished: e.target.value === 'Results Published',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                >
                  {(['Draft', 'Scheduled', 'In Progress', 'Completed', 'Results Published'] as AssessmentStatus[]).map(
                    (st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="font-semibold block mb-1">Maximum Marks *</label>
                <input
                  required
                  type="number"
                  min={1}
                  step="0.5"
                  value={form.maxMarks}
                  onChange={(e) => setForm({ ...form, maxMarks: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Passing Marks</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={form.passingMarks}
                  onChange={(e) => setForm({ ...form, passingMarks: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Scoring Weight Multiplier</label>
                <input
                  type="number"
                  min={0.1}
                  step="0.1"
                  value={form.scoringWeight}
                  onChange={(e) => setForm({ ...form, scoringWeight: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Duration (minutes)</label>
                <input
                  type="number"
                  min={5}
                  value={form.durationMinutes ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, durationMinutes: e.target.value ? Number(e.target.value) : null })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Target Batch</label>
                <select
                  value={form.targetBatchYear}
                  onChange={(e) => setForm({ ...form, targetBatchYear: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                >
                  <option value="All">All Batches</option>
                  {getAvailableBatches(students).map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold block mb-1">Target Forum / Squad</label>
                <select
                  value={form.targetForumName}
                  onChange={(e) => setForm({ ...form, targetForumName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                >
                  <option value="All">All Forums</option>
                  {getAvailableForums(students).map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="font-semibold block mb-1">External Assessment URL (Optional)</label>
                <input
                  type="url"
                  value={form.externalUrl || ''}
                  onChange={(e) => setForm({ ...form, externalUrl: e.target.value })}
                  placeholder="https://www.hackerrank.com/contests/..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="md:col-span-2">
                <label className="font-semibold block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="md:col-span-2">
                <label className="font-semibold block mb-1">Instructions for Participants</label>
                <textarea
                  rows={2}
                  value={form.instructions}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAssessment}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold disabled:opacity-50"
              >
                {savingAssessment ? 'Saving...' : editingId ? 'Save Changes' : 'Create Assessment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PARTICIPANT ASSIGNMENT MODAL */}
      {drawerAssessment && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-700 max-w-3xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0A192F] dark:text-white">
                  Participants — {drawerAssessment.title}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Reuses existing Elite Squad profiles. Assign the whole cohort or adjust individual participation states.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setParticipantAssessmentId(null)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <input
                type="text"
                placeholder="Filter Elite Squad students..."
                value={participantSearch}
                onChange={(e) => setParticipantSearch(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs flex-1"
              />
              <button
                type="button"
                onClick={() => handleAssignScopedSquad(drawerAssessment)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Assign Entire Scoped Squad ({scopedStudents.length})
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-4 space-y-2">
              {scopedStudents
                .filter((s) => {
                  const q = participantSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    s.name.toLowerCase().includes(q) ||
                    s.rollNo.toLowerCase().includes(q) ||
                    s.email.toLowerCase().includes(q)
                  );
                })
                .map((s) => {
                  const existingPart = participants.find(
                    (p) => p.assessmentId === drawerAssessment.id && p.studentId === s.id
                  );
                  return (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#0A192F] dark:text-white">{s.name}</span>
                        <span className="font-mono text-slate-400 ml-2">({s.rollNo})</span>
                        <div className="text-[11px] text-slate-500">
                          {s.department} · {s.batchYear} · {s.email}
                        </div>
                      </div>
                      <select
                        value={existingPart?.participationState || ''}
                        onChange={(e) => {
                          if (!e.target.value) return;
                          handleParticipantStateChange(
                            drawerAssessment.id,
                            s.id,
                            e.target.value as ParticipantState
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#0E2033] border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                      >
                        <option value="">Not Assigned Yet</option>
                        <option value="Assigned">Assigned</option>
                        <option value="Submitted">Submitted</option>
                        <option value="Absent">Absent</option>
                        <option value="Exempted">Exempted</option>
                        <option value="Not Attempted">Not Attempted</option>
                      </select>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* NEW SCORING POLICY MODAL */}
      {showPolicyModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePolicyVersion}
            className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-5 space-y-4 shadow-2xl text-xs"
          >
            <h3 className="text-sm font-bold text-[#0A192F] dark:text-white">
              Create Versioned Scoring Policy
            </h3>
            <p className="text-[11px] text-slate-500">
              Historical results preserve their frozen normalized points from the policy version active when recorded.
            </p>
            <div>
              <label className="font-semibold block mb-1">Policy Name *</label>
              <input
                required
                type="text"
                value={policyName}
                onChange={(e) => setPolicyName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Normalized Points Scale *</label>
              <input
                required
                type="number"
                min={10}
                value={policyScale}
                onChange={(e) => setPolicyScale(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Policy Notes</label>
              <textarea
                rows={2}
                value={policyDesc}
                onChange={(e) => setPolicyDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPolicyModal(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-amber-500 text-black font-bold"
              >
                Activate New Version
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

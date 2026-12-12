import React, { useState } from 'react';
import {
  Building,
  GraduationCap,
  Users,
  Award,
  TrendingUp,
  FileSpreadsheet,
  Search,
  CheckCircle2,
  Clock,
  ShieldCheck,
  BarChart3,
  Briefcase,
  Layers,
  ChevronRight,
  Filter,
  ArrowUpRight,
  Plus,
  Send,
  ExternalLink,
  X,
  Trophy,
  Medal,
  Flame,
  User,
  AlertCircle,
  Edit3,
} from 'lucide-react';
import { StudentRecord, MentorCommand, Opportunity } from '../../types';
import { EmptyState } from '../common/EmptyState';
import { BatchLeaderboardView } from '../common/BatchLeaderboardView';
import { BatchScopeBar } from '../common/BatchScopeBar';
import { CodingActivityHeatmap } from '../common/CodingActivityHeatmap';
import { BrandLogo } from '../common/BrandLogo';
import { createMentorDirective } from '../../utils/supabaseDataService';
import { isOpportunityExpired } from '../../utils/opportunitySync';
import { exportConsolidatedBatchWorkbook } from '../../utils/excelExporter';
import {
  formatBatchShortLabel,
  getAvailableBatches,
  getAvailableForums,
  getStudentForumName,
  matchesBatchAndForum,
} from '../../utils/batchUtils';
import {
  AssessmentParticipant,
  AssessmentRecord,
  AssessmentResult,
  AssessmentScoringPolicy,
} from '../../types';
import { AssessmentManagementSuite } from '../assessments/AssessmentManagementSuite';

interface PrincipalWorkspaceProps {
  principalName: string;
  executiveTitle?: string;
  students: StudentRecord[];
  commands: MentorCommand[];
  opportunities: Opportunity[];
  onRefreshData?: () => void;
  onMandateOpportunity?: (
    opp: Opportunity,
    targetDept: string,
    cutoffDate: string,
    instructions: string
  ) => Promise<void> | void;
  onTriggerToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  assessments?: AssessmentRecord[];
  assessmentParticipants?: AssessmentParticipant[];
  assessmentResults?: AssessmentResult[];
  scoringPolicies?: AssessmentScoringPolicy[];
  onRefreshAssessments?: () => Promise<void> | void;
  onEditProfile?: () => void;
}

export const PrincipalWorkspace: React.FC<PrincipalWorkspaceProps> = ({
  principalName,
  executiveTitle = 'Principal',
  students,
  commands,
  opportunities,
  onRefreshData,
  onMandateOpportunity,
  onTriggerToast,
  assessments = [],
  assessmentParticipants = [],
  assessmentResults = [],
  scoringPolicies = [],
  onRefreshAssessments,
  onEditProfile,
}) => {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'leaderboard' | 'students' | 'departments' | 'placement' | 'governance' | 'opportunities' | 'reports' | 'assessments'
  >('overview');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('All');
  const [selectedBatch, setSelectedBatch] = useState<string>('All');
  const [selectedForum, setSelectedForum] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);

  // Executive Directive Modal State
  const [showNewDirectiveModal, setShowNewDirectiveModal] = useState(false);
  const [cmdTitle, setCmdTitle] = useState('');
  const [cmdDesc, setCmdDesc] = useState('');
  const [cmdDueDate, setCmdDueDate] = useState('');
  const [cmdTargetDept, setCmdTargetDept] = useState<'All' | 'CSE' | 'IT' | 'AI&DS'>('All');
  const [cmdTargetBatch, setCmdTargetBatch] = useState<string>('All');
  const [cmdTargetForum, setCmdTargetForum] = useState<string>('All');
  const [cmdTargetStudent, setCmdTargetStudent] = useState<string>('');
  const [isSubmittingCmd, setIsSubmittingCmd] = useState(false);

  // Mandate Opportunity Modal State
  const [mandateTargetOpp, setMandateTargetOpp] = useState<Opportunity | null>(null);
  const [mandateDept, setMandateDept] = useState<'All' | 'CSE' | 'IT' | 'AI&DS'>('All');
  const [mandateDueDate, setMandateDueDate] = useState('');
  const [mandateInstructions, setMandateInstructions] = useState('');
  const [isMandating, setIsMandating] = useState(false);

  // Normalized department list
  const departments = ['CSE', 'IT', 'AI&DS'];

  // Normalization helper
  const normalizeDept = (dept?: string): string => {
    if (!dept) return 'Other';
    const lower = dept.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (lower.includes('cse') || lower.includes('computer')) return 'CSE';
    if (lower.includes('it') || lower.includes('information')) return 'IT';
    if (lower.includes('ai') || lower.includes('ds') || lower.includes('data')) return 'AI&DS';
    return dept.toUpperCase();
  };

  // Scope institutional roster by selected Batch & Forum
  const batchScopedStudents = students.filter((s) =>
    matchesBatchAndForum(s, selectedBatch, selectedForum)
  );

  // Department metrics calculation
  const deptStats = departments.map((dept) => {
    const deptStudents = batchScopedStudents.filter((s) => normalizeDept(s.department) === dept);
    const totalSolved = deptStudents.reduce((acc, s) => acc + (s.totalSolved || 0), 0);
    const avgSolved = deptStudents.length > 0 ? Math.round(totalSolved / deptStudents.length) : 0;
    const placementReadyCount = deptStudents.filter((s) => (s.totalSolved || 0) >= 300).length;
    const inProgressCount = deptStudents.filter((s) => (s.totalSolved || 0) >= 100 && (s.totalSolved || 0) < 300).length;
    const needsInterventionCount = deptStudents.filter((s) => (s.totalSolved || 0) < 100).length;

    return {
      department: dept,
      studentCount: deptStudents.length,
      totalSolved,
      avgSolved,
      placementReadyCount,
      inProgressCount,
      needsInterventionCount,
    };
  });

  const totalStudents = batchScopedStudents.length;
  const totalSolvedInstitution = batchScopedStudents.reduce((acc, s) => acc + (s.totalSolved || 0), 0);
  const avgSolvedInstitution = totalStudents > 0 ? Math.round(totalSolvedInstitution / totalStudents) : 0;
  const totalPlacementReady = batchScopedStudents.filter((s) => (s.totalSolved || 0) >= 300).length;
  const totalInProgress = batchScopedStudents.filter((s) => (s.totalSolved || 0) >= 100 && (s.totalSolved || 0) < 300).length;
  const totalNeedsIntervention = batchScopedStudents.filter((s) => (s.totalSolved || 0) < 100).length;

  const filteredStudents = batchScopedStudents.filter((s) => {
    const norm = normalizeDept(s.department);
    const matchesDept = selectedDeptFilter === 'All' || norm === selectedDeptFilter;
    const matchesSearch =
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.rollNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.department && s.department.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesDept && matchesSearch;
  });

  // Handler: Issue Executive Directive
  const handleCreateExecutiveDirective = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdTitle.trim() || !cmdDesc.trim()) {
      onTriggerToast('error', 'Missing Information', 'Directive title and description are required.');
      return;
    }

    setIsSubmittingCmd(true);
    try {
      const ok = await createMentorDirective({
        title: cmdTitle.trim(),
        description: cmdDesc.trim(),
        dueDate: cmdDueDate ? new Date(cmdDueDate).toISOString() : new Date(Date.now() + 7 * 86400000).toISOString(),
        assignedBy: `${principalName} (${executiveTitle})`,
        targetType: cmdTargetStudent ? 'individual' : cmdTargetDept === 'All' ? 'all' : 'department',
        targetDepartment: cmdTargetDept === 'All' ? undefined : cmdTargetDept,
        targetStudentId: cmdTargetStudent || undefined,
        targetBatchYear: cmdTargetBatch,
        targetForumName: cmdTargetForum,
      });

      if (ok) {
        onTriggerToast('success', 'Executive Directive Issued', 'Mandate broadcasted across institution.');
        setShowNewDirectiveModal(false);
        setCmdTitle('');
        setCmdDesc('');
        setCmdDueDate('');
        setCmdTargetStudent('');
        onRefreshData?.();
      } else {
        throw new Error('Failed to record directive.');
      }
    } catch (err: any) {
      onTriggerToast('error', 'Execution Error', err.message || 'Could not issue directive.');
    } finally {
      setIsSubmittingCmd(false);
    }
  };

  // Handler: Execute Mandate on Opportunity
  const handleExecuteMandateOpp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mandateTargetOpp) return;
    setIsMandating(true);
    try {
      if (onMandateOpportunity) {
        await onMandateOpportunity(
          mandateTargetOpp,
          mandateDept,
          mandateDueDate || mandateTargetOpp.deadline,
          mandateInstructions || `Executive placement challenge mandated for ${mandateDept} students.`
        );
      } else {
        await createMentorDirective({
          title: `[Mandatory Executive Challenge] ${mandateTargetOpp.title}`,
          description: `${mandateInstructions || 'Official Placement Preparation Directive'}\n\nPortal: ${mandateTargetOpp.source}\nRegistration: ${mandateTargetOpp.registrationUrl}\nEligibility: ${mandateTargetOpp.eligibility}`,
          dueDate: mandateDueDate || mandateTargetOpp.deadline || new Date(Date.now() + 7 * 86400000).toISOString(),
          assignedBy: `${principalName} (${executiveTitle})`,
          targetType: mandateDept === 'All' ? 'all' : 'department',
          targetDepartment: mandateDept === 'All' ? undefined : mandateDept,
        });
        onRefreshData?.();
      }
      onTriggerToast('success', 'Challenge Assigned', `Opportunity assigned across ${mandateDept} department.`);
      setMandateTargetOpp(null);
      setMandateInstructions('');
    } catch (err: any) {
      onTriggerToast('error', 'Mandate Failed', err.message || 'Could not mandate opportunity.');
    } finally {
      setIsMandating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Institutional Header */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BrandLogo variant="symbol" size="xs" className="h-5 w-auto" />
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#0A0A0E] text-amber-400 border border-amber-500/30">
              Institutional Governance · Office of the {executiveTitle}
            </span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">National Engineering College</span>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <h1 className="text-xl sm:text-2xl font-bold font-serif-display text-slate-900 dark:text-white">
              Executive Performance & Placement Dashboard
            </h1>
            {onEditProfile && (
              <button
                type="button"
                onClick={onEditProfile}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
                title="Edit your Name & Designation"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {executiveTitle}: <strong className="text-slate-900 dark:text-white">{principalName}</strong> · Consolidated oversight across CSE, IT, and AI&DS departments.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCmdTargetStudent('');
              setCmdTargetDept('All');
              setShowNewDirectiveModal(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs transition-all flex items-center gap-2 shadow-[0_4px_14px_rgba(245,158,11,0.35),inset_0_1px_1px_rgba(255,255,255,0.7)] cursor-pointer"
          >
            <Plus className="w-4 h-4 text-slate-950" />
            <span>Issue Directive</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportConsolidatedBatchWorkbook(batchScopedStudents, commands, {
                batchYear: selectedBatch,
                forumName: selectedForum,
              });
              onTriggerToast(
                'success',
                'Institutional Audit Exported',
                `Exported Excel workbook for ${selectedBatch === 'All' ? 'All Batches' : `Batch ${selectedBatch}`}.`
              );
            }}
            className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-black/60 text-white hover:bg-slate-800 border border-slate-700/60 text-xs font-bold transition-all flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span>Export Audit</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        {[
          { id: 'overview' as const, label: 'Institution Overview' },
          { id: 'leaderboard' as const, label: 'Batch Leaderboard' },
          { id: 'students' as const, label: `Students Roster (${batchScopedStudents.length})` },
          { id: 'departments' as const, label: 'Department Analytics' },
          { id: 'placement' as const, label: 'Placement Readiness' },
          { id: 'governance' as const, label: `Directives (${commands.length})` },
          { id: 'opportunities' as const, label: `Opportunities (${opportunities.filter((o) => !isOpportunityExpired(o)).length})` },
          { id: 'reports' as const, label: 'Executive Reports' },
          { id: 'assessments' as const, label: `Assessments (${assessments.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeTab === tab.id
                ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-black shadow-md'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <BatchScopeBar
        students={students}
        selectedBatch={selectedBatch}
        onChangeBatch={setSelectedBatch}
        selectedForum={selectedForum}
        onChangeForum={setSelectedForum}
        scopedCount={batchScopedStudents.length}
        labelPrefix="Institutional Cohort Filter"
      />

      {/* Tab 1: Institution Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Executive Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold">Total Tracked Students</span>
                <Users className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-[#0A192F] dark:text-white">{totalStudents}</p>
              <p className="text-[11px] text-slate-500 mt-1">Across 3 Autonomous Departments (CSE, IT, AI&DS)</p>
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold">Cumulative Problems Solved</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-400">
                {totalSolvedInstitution.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Avg {avgSolvedInstitution} problems per student</p>
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold">Placement Ready (Tier 1)</span>
                <Award className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">{totalPlacementReady}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                {totalStudents > 0 ? Math.round((totalPlacementReady / totalStudents) * 100) : 0}% batch readiness (300+ Solves)
              </p>
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold">Institutional Directives</span>
                <Clock className="w-4 h-4 text-purple-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-purple-700 dark:text-purple-400">{commands.length}</p>
              <p className="text-[11px] text-slate-500 mt-1">Active milestone mandates</p>
            </div>
          </div>

          {/* Department Performance Overview Table */}
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#0A192F] dark:text-white uppercase tracking-wider">
                  Department Comparative Standing
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Benchmarking student coding metrics across engineering departments (CSE, IT, AI&DS).
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4 font-semibold">Department</th>
                    <th className="py-3 px-4 font-semibold">Students</th>
                    <th className="py-3 px-4 font-semibold">Total Solved</th>
                    <th className="py-3 px-4 font-semibold">Avg / Student</th>
                    <th className="py-3 px-4 font-semibold">Ready (&gt;300)</th>
                    <th className="py-3 px-4 font-semibold">In Progress</th>
                    <th className="py-3 px-4 font-semibold">Intervention</th>
                    <th className="py-3 px-4 font-semibold">Readiness Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono text-[13px]">
                  {deptStats.map((d) => {
                    const rate = d.studentCount > 0 ? Math.round((d.placementReadyCount / d.studentCount) * 100) : 0;
                    return (
                      <tr key={d.department} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 font-bold font-sans text-[#0A192F] dark:text-white flex items-center gap-2">
                          <span className={`w-2.5 h-2.5 rounded-full ${d.department === 'CSE' ? 'bg-amber-500' : d.department === 'IT' ? 'bg-blue-500' : 'bg-emerald-500'}`} />
                          {d.department}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{d.studentCount}</td>
                        <td className="py-3 px-4 font-bold text-emerald-600 dark:text-emerald-400">
                          {d.totalSolved.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{d.avgSolved}</td>
                        <td className="py-3 px-4 text-emerald-600 font-semibold">{d.placementReadyCount}</td>
                        <td className="py-3 px-4 text-amber-600">{d.inProgressCount}</td>
                        <td className="py-3 px-4 text-rose-600">{d.needsInterventionCount}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="w-16 bg-slate-200 dark:bg-slate-700 rounded-full h-1.5 overflow-hidden">
                              <div className="bg-amber-500 h-1.5 rounded-full" style={{ width: `${rate}%` }} />
                            </div>
                            <span className="font-sans text-xs font-bold text-slate-700 dark:text-slate-300">
                              {rate}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Batch Leaderboard (Faculty / HOD power for Principal) */}
      {activeTab === 'leaderboard' && (
        <BatchLeaderboardView
          students={students}
          commands={commands}
          defaultDepartment="All"
          defaultBatchYear={selectedBatch}
          defaultForumName={selectedForum}
          onSelectStudent={(s) => setSelectedStudent(s)}
          onIssueDirectiveToStudent={(s) => {
            setCmdTargetStudent(s.id);
            setCmdTargetDept(s.department === 'IT' ? 'IT' : s.department === 'AI&DS' ? 'AI&DS' : 'CSE');
            setCmdTitle(`Placement Target for ${s.name}`);
            setShowNewDirectiveModal(true);
          }}
          onTriggerToast={onTriggerToast}
        />
      )}

      {/* Tab 3: Students Roster with Dossier Inspection */}
      {activeTab === 'students' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500">Department:</span>
              <div className="flex gap-1">
                {['All', ...departments].map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setSelectedDeptFilter(dept)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      selectedDeptFilter === dept
                        ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {dept}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative max-w-xs w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search student or roll no..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#0E2033] border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A192F] dark:text-white uppercase tracking-wider">
                Enrolled Students ({filteredStudents.length})
              </h3>
              <span className="text-xs text-slate-400">Click any row to inspect student profile</span>
            </div>

            {filteredStudents.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No Students Found"
                description={
                  searchTerm
                    ? `No students matching "${searchTerm}".`
                    : 'No students enrolled under the selected department filter.'
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4 font-semibold">Student Name</th>
                      <th className="py-3 px-4 font-semibold">Roll No</th>
                      <th className="py-3 px-4 font-semibold">Dept</th>
                      <th className="py-3 px-4 font-semibold">Batch & Forum</th>
                      <th className="py-3 px-4 font-semibold">Solved Problems</th>
                      <th className="py-3 px-4 font-semibold">Platforms</th>
                      <th className="py-3 px-4 font-semibold">Readiness Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-sans text-xs">
                    {filteredStudents.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => setSelectedStudent(s)}
                        className="hover:bg-amber-500/5 dark:hover:bg-amber-500/10 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-bold text-[#0A192F] dark:text-white flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 flex items-center justify-center font-bold text-xs">
                            {s.name.charAt(0)}
                          </div>
                          <div>
                            <p>{s.name}</p>
                            <p className="text-[10px] text-slate-400 font-normal">
                              {s.rollNo ? `Roll: ${s.rollNo}` : normalizeDept(s.department)}
                            </p>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">{s.rollNo || '—'}</td>
                        <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">
                          {normalizeDept(s.department)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-block px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                            {formatBatchShortLabel(s.batchYear, s.rollNo)}
                          </span>
                          <span className="block text-[10px] text-slate-400 mt-0.5">
                            {getStudentForumName(s)}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {s.totalSolved || 0}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          {s.platforms && s.platforms.length > 0 ? (
                            <div className="flex gap-1">
                              {s.platforms.map((p) => (
                                <span key={p.id} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                  {p.platform}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Unconnected</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {(s.totalSolved || 0) >= 300 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                              Tier 1 Ready
                            </span>
                          ) : (s.totalSolved || 0) >= 100 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                              In Progress
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                              Intervention
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedStudent(s);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 font-bold text-[11px] transition-colors"
                          >
                            View Profile →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Department Analytics */}
      {activeTab === 'departments' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {deptStats.map((d) => (
              <div key={d.department} className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Building className="w-5 h-5 text-amber-500" />
                    <h4 className="font-bold text-slate-900 dark:text-white text-base">
                      {d.department} Department
                    </h4>
                  </div>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {d.studentCount} Students
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Cumulative Solves:</span>
                    <strong className="font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                      {d.totalSolved.toLocaleString()}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Average Solves/Student:</span>
                    <strong className="font-mono text-slate-900 dark:text-white text-sm">{d.avgSolved}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Tier 1 Ready (&gt;300):</span>
                    <strong className="font-mono text-emerald-600 font-bold">{d.placementReadyCount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Intermediate (100–299):</span>
                    <strong className="font-mono text-amber-600 font-bold">{d.inProgressCount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Intervention (&lt;100):</span>
                    <strong className="font-mono text-rose-600 font-bold">{d.needsInterventionCount}</strong>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setCmdTargetDept(d.department as any);
                      setShowNewDirectiveModal(true);
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Issue Directive to {d.department}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 5: Placement Readiness */}
      {activeTab === 'placement' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">Tier 1 Placement Ready</span>
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
              </div>
              <p className="text-3xl font-bold font-mono text-emerald-700 dark:text-emerald-400">{totalPlacementReady}</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Students who have solved 300+ verified coding problems across LeetCode and Codeforces.
              </p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
                Recommended for Microsoft, Zoho, TCS Digital, and tier-1 product campus drives.
              </div>
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-600">Intermediate Preparation</span>
                <span className="w-3 h-3 rounded-full bg-amber-500" />
              </div>
              <p className="text-3xl font-bold font-mono text-amber-700 dark:text-amber-400">{totalInProgress}</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Students with 100–299 solved problems. Actively developing data structures & algorithm mastery.
              </p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
                Targeting 300-solve milestone before upcoming 7th semester placement window.
              </div>
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-rose-600">Requires Intervention</span>
                <span className="w-3 h-3 rounded-full bg-rose-500" />
              </div>
              <p className="text-3xl font-bold font-mono text-rose-700 dark:text-rose-400">{totalNeedsIntervention}</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Students with &lt;100 solved problems or unverified profiles requiring mentor counseling.
              </p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
                Assigned to department faculty mentors for weekly remedial milestone enforcement.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 6: Governance & Directives */}
      {activeTab === 'governance' && (
        <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-[#0A192F] dark:text-white uppercase tracking-wider">
                Institutional Placement Directives & Milestones
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Directives issued by the {executiveTitle}, HODs, and Faculty across CSE, IT, and AI&DS.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCmdTargetStudent('');
                setCmdTargetDept('All');
                setShowNewDirectiveModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs transition-all flex items-center gap-2 shadow-sm cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-4 h-4 text-slate-950" />
              <span>Issue New Directive</span>
            </button>
          </div>

          {commands.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No Active Directives"
              description="No institutional directives are currently scheduled in the system."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {commands.map((cmd) => (
                <div key={cmd.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                        {cmd.assignedBy}
                      </span>
                      {cmd.targetDepartment && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {cmd.targetDepartment}
                        </span>
                      )}
                      <span className="text-xs font-bold text-[#0A192F] dark:text-white">{cmd.title}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-pre-line leading-relaxed">{cmd.description}</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono shrink-0">
                    <span className="text-slate-400">Due: {cmd.dueDate ? new Date(cmd.dueDate).toLocaleDateString() : 'No date'}</span>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                      Active
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 7: Opportunity Hub & Mandates (Unstop, Devpost, MyCareerNet) */}
      {activeTab === 'opportunities' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#0A192F] dark:text-white uppercase tracking-wider">
                Active External Competitions & Hackathons
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live opportunities pulled from Unstop, Devpost, and MyCareerNet. Assign high-value challenges for placement students.
              </p>
            </div>

            {opportunities.filter((o) => !isOpportunityExpired(o)).length === 0 ? (
              <EmptyState
                icon={Briefcase}
                title="No Upcoming Opportunities"
                description="Live upcoming opportunities will appear here automatically as they are discovered."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {opportunities.filter((o) => !isOpportunityExpired(o)).map((opp) => (
                  <div
                    key={opp.id}
                    className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-black/30 hover:border-amber-500/40 transition-all space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-mono">
                            {opp.source || 'Portal'}
                          </span>
                          {opp.isMentorMandated && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/30">
                              ⚡ Mandated
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                          {opp.title}
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5">{opp.company}</p>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {opp.description}
                    </p>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-400">Deadline: {opp.deadline}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMandateTargetOpp(opp);
                            setMandateDueDate(opp.deadline || '');
                            setMandateInstructions(
                              `Executive placement challenge mandated by ${principalName} (${executiveTitle}).\nRegistration link: ${opp.registrationUrl}`
                            );
                          }}
                          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs transition-all shadow-sm cursor-pointer"
                        >
                          Assign to Students
                        </button>
                        <a
                          href={opp.registrationUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          title="Open official portal"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 8: Executive Reports */}
      {activeTab === 'reports' && (
        <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
          <div>
            <h3 className="text-sm font-bold text-[#0A192F] dark:text-white uppercase tracking-wider">
              Autonomous College Executive Reports
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Generate standardized institutional compliance and placement readiness reports for NBA, NAAC, and governing body audits.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0A192F] dark:text-white">Annual Placement Coding Audit</h4>
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Consolidated student-level problem counts, verified platform URLs, and placement status across all final-year and pre-final-year batches.
              </p>
              <button
                type="button"
                onClick={() => {
                  exportConsolidatedBatchWorkbook(batchScopedStudents, commands);
                  onTriggerToast('success', 'Excel Export Generated', `Downloaded Placement Coding Audit for ${batchScopedStudents.length} students.`);
                }}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Download Excel (.xlsx)
              </button>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0A192F] dark:text-white">Department Benchmarking Summary</h4>
                <BarChart3 className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Comparative statistical distribution between CSE, IT, and AI&DS covering average solves, contest participations, and faculty directives.
              </p>
              <button
                type="button"
                onClick={() => {
                  const csvRows = [
                    ['Department', 'Students', 'Total Solved', 'Avg Solved', 'Tier 1 Ready (>=300)', 'In Progress (100-299)', 'Needs Intervention (<100)'],
                    ...deptStats.map((d) => [
                      d.department,
                      d.studentCount,
                      d.totalSolved,
                      d.avgSolved,
                      d.placementReadyCount,
                      d.inProgressCount,
                      d.needsInterventionCount,
                    ]),
                  ];
                  const csvContent = csvRows.map((row) => row.join(',')).join('\n');
                  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `NEC_Department_Benchmarking_${new Date().toISOString().slice(0, 10)}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                  onTriggerToast('success', 'Benchmarking CSV Downloaded', 'Exported verified department comparison.');
                }}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Download Benchmarking (.csv)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 9: INSTITUTIONAL ASSESSMENT GOVERNANCE */}
      {activeTab === 'assessments' && (
        <AssessmentManagementSuite
          userRole="principal"
          students={students}
          assessments={assessments}
          participants={assessmentParticipants}
          results={assessmentResults}
          scoringPolicies={scoringPolicies}
          onRefreshAssessments={onRefreshAssessments || onRefreshData || (() => {})}
          onTriggerToast={(msg, t) =>
            onTriggerToast(t === 'warning' ? 'error' : t || 'info', msg)
          }
        />
      )}

      {/* STUDENT DETAIL DOSSIER MODAL */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in-50">
          <div className="max-w-3xl w-full max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0E2033] rounded-3xl p-6 sm:p-7 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 flex items-center justify-center font-bold text-lg font-serif-display">
                  {selectedStudent.name.charAt(0)}
                </div>
                <div>
                  <h3 className="text-lg font-bold font-serif-display text-slate-900 dark:text-white">
                    {selectedStudent.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    {selectedStudent.rollNo} · {normalizeDept(selectedStudent.department)} · {formatBatchShortLabel(selectedStudent.batchYear, selectedStudent.rollNo)} · {getStudentForumName(selectedStudent)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-4 text-xs">
              <div>
                <span className="font-semibold text-slate-500 block mb-1">Career Goal / Target Track:</span>
                <p className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 leading-relaxed font-sans">
                  {selectedStudent.careerObjective || 'Product Development Engineer · Targeting Tier 1 Campus Placement'}
                </p>
              </div>

              <div>
                <span className="font-semibold text-slate-500 block mb-1">Problem-Solving Metrics:</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase">Total Solved</span>
                    <p className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {selectedStudent.totalSolved || 0}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase">Easy / Med / Hard</span>
                    <p className="text-xs font-bold font-mono text-slate-700 dark:text-slate-300 mt-1">
                      {selectedStudent.problemsEasy || 0}/{selectedStudent.problemsMedium || 0}/{selectedStudent.problemsHard || 0}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase">Weekly Solved</span>
                    <p className="text-base font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                      {selectedStudent.weeklyCurrentSolved || 0}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase">Placement Status</span>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300 mt-1">
                      {(selectedStudent.totalSolved || 0) >= 300 ? 'Tier 1 Ready' : 'In Progress'}
                    </p>
                  </div>
                </div>
              </div>

              <CodingActivityHeatmap student={selectedStudent} compact />

              <div>
                <span className="font-semibold text-slate-500 block mb-1.5">Connected Coding Platforms:</span>
                <div className="space-y-2">
                  {!selectedStudent.platforms || selectedStudent.platforms.length === 0 ? (
                    <p className="text-slate-400 italic">No external platforms verified yet.</p>
                  ) : (
                    selectedStudent.platforms.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50"
                      >
                        <div>
                          <strong className="text-slate-900 dark:text-white text-xs">{p.platform}</strong>
                          <span className="text-[11px] text-slate-400 font-mono ml-2">@{p.handle}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right font-mono">
                            <span className="font-bold text-emerald-600 dark:text-emerald-400 text-xs">
                              {p.solvedCount} {p.platform === 'GitHub' ? 'Repos' : 'Solved'}
                            </span>
                            {p.secondaryValue && (
                              <span className="text-[10px] text-slate-400 block">
                                {p.secondaryValue}
                              </span>
                            )}
                          </div>
                          {p.url && (
                            <a
                              href={p.url}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                              title="Open profile"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setCmdTargetStudent(selectedStudent.id);
                  setCmdTargetDept(selectedStudent.department === 'IT' ? 'IT' : selectedStudent.department === 'AI&DS' ? 'AI&DS' : 'CSE');
                  setCmdTitle(`Placement Target for ${selectedStudent.name}`);
                  setSelectedStudent(null);
                  setShowNewDirectiveModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 text-xs font-bold transition-all inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Assign Individual Directive</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer"
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXECUTIVE DIRECTIVE MODAL */}
      {showNewDirectiveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in-50">
          <div className="max-w-lg w-full bg-white dark:bg-[#0E2033] rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-lg font-bold font-serif-display text-slate-900 dark:text-white">
                Issue Institutional Placement Directive
              </h3>
              <button
                type="button"
                onClick={() => setShowNewDirectiveModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateExecutiveDirective} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Directive Title
                </label>
                <input
                  type="text"
                  required
                  value={cmdTitle}
                  onChange={(e) => setCmdTitle(e.target.value)}
                  placeholder="e.g. 7th Semester Mandatory Milestone: 350+ LeetCode Solves"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Scope / Department
                </label>
                <select
                  value={cmdTargetDept}
                  onChange={(e) => setCmdTargetDept(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                >
                  <option value="All">All Departments (Institutional Directive - CSE, IT, AI&DS)</option>
                  <option value="CSE">Computer Science & Engineering (CSE)</option>
                  <option value="IT">Information Technology (IT)</option>
                  <option value="AI&DS">Artificial Intelligence & Data Science (AI&DS)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Batch
                  </label>
                  <select
                    value={cmdTargetBatch}
                    onChange={(e) => setCmdTargetBatch(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                  >
                    <option value="All">All Batches</option>
                    {getAvailableBatches(students).map((b) => (
                      <option key={b} value={b}>
                        Batch {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Forum
                  </label>
                  <select
                    value={cmdTargetForum}
                    onChange={(e) => setCmdTargetForum(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                  >
                    <option value="All">All Forums</option>
                    {getAvailableForums(students).map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Cutoff Date & Submission Deadline
                </label>
                <input
                  type="date"
                  value={cmdDueDate}
                  onChange={(e) => setCmdDueDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Directive Instructions & Mandatory Requirements
                </label>
                <textarea
                  rows={4}
                  required
                  value={cmdDesc}
                  onChange={(e) => setCmdDesc(e.target.value)}
                  placeholder="Specify problem topics, mandatory platform profiles to sync, or eligibility criteria..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500 leading-relaxed"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewDirectiveModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCmd}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold transition-all shadow-sm disabled:opacity-50"
                >
                  {isSubmittingCmd ? 'Issuing...' : 'Broadcast Directive'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANDATE OPPORTUNITY MODAL */}
      {mandateTargetOpp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in-50">
          <div className="max-w-lg w-full bg-white dark:bg-[#0E2033] rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-500">
                  Opportunity Mandate
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Mandate "{mandateTargetOpp.title}"
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMandateTargetOpp(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleExecuteMandateOpp} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Department / Students
                </label>
                <select
                  value={mandateDept}
                  onChange={(e) => setMandateDept(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                >
                  <option value="All">All Departments (Institutional Challenge)</option>
                  <option value="CSE">CSE Department</option>
                  <option value="IT">IT Department</option>
                  <option value="AI&DS">AI&DS Department</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Submission / Cutoff Deadline
                </label>
                <input
                  type="date"
                  value={mandateDueDate}
                  onChange={(e) => setMandateDueDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Official Instructions
                </label>
                <textarea
                  rows={3}
                  value={mandateInstructions}
                  onChange={(e) => setMandateInstructions(e.target.value)}
                  placeholder="Instructions for students regarding registration confirmation..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white leading-relaxed"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMandateTargetOpp(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isMandating}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold transition-all shadow-sm disabled:opacity-50"
                >
                  {isMandating ? 'Mandating...' : 'Confirm Mandate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

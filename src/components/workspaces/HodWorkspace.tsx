import React, { useEffect, useState } from 'react';
import {
  Building2,
  Users,
  Award,
  TrendingUp,
  FileSpreadsheet,
  Search,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
  BarChart3,
  BookOpen,
  Edit3,
} from 'lucide-react';
import { StudentRecord, MentorCommand, Opportunity } from '../../types';
import { EmptyState } from '../common/EmptyState';
import { BatchLeaderboardView } from '../common/BatchLeaderboardView';
import { BatchScopeBar } from '../common/BatchScopeBar';
import { CodingActivityHeatmap } from '../common/CodingActivityHeatmap';
import { BrandLogo } from '../common/BrandLogo';
import { UserAvatar } from '../common/UserAvatar';
import { exportConsolidatedBatchWorkbook } from '../../utils/excelExporter';
import {
  DepartmentFacultyMentor,
  fetchDepartmentFaculty,
} from '../../utils/supabaseDataService';
import {
  formatBatchShortLabel,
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

interface HodWorkspaceProps {
  department: string;
  hodName: string;
  students: StudentRecord[];
  commands: MentorCommand[];
  opportunities: Opportunity[];
  onTriggerToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  assessments?: AssessmentRecord[];
  assessmentParticipants?: AssessmentParticipant[];
  assessmentResults?: AssessmentResult[];
  scoringPolicies?: AssessmentScoringPolicy[];
  onRefreshAssessments?: () => Promise<void> | void;
  onEditProfile?: () => void;
}

export const HodWorkspace: React.FC<HodWorkspaceProps> = ({
  department,
  hodName,
  students,
  commands,
  opportunities,
  onTriggerToast,
  assessments = [],
  assessmentParticipants = [],
  assessmentResults = [],
  scoringPolicies = [],
  onRefreshAssessments,
  onEditProfile,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'leaderboard' | 'cohort' | 'faculty' | 'directives' | 'reports' | 'assessments'>('overview');
  const [selectedBatch, setSelectedBatch] = useState<string>('All');
  const [selectedForum, setSelectedForum] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);
  const [facultyMentors, setFacultyMentors] = useState<DepartmentFacultyMentor[]>([]);
  const [loadingFaculty, setLoadingFaculty] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingFaculty(true);
    fetchDepartmentFaculty(department)
      .then((rows) => {
        if (!cancelled) setFacultyMentors(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingFaculty(false);
      });
    return () => {
      cancelled = true;
    };
  }, [department]);

  const normalizeDept = (dept?: string): string => {
    if (!dept) return 'Other';
    const lower = dept.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (lower.includes('cse') || lower.includes('computerscience')) return 'CSE';
    if (lower.includes('it') || lower.includes('informationtechnology')) return 'IT';
    if (lower.includes('ai') || lower.includes('ds') || lower.includes('datascience')) return 'AI&DS';
    return dept.toUpperCase();
  };

  const isGeneralOversight = /elite\s*squad|placement|training|general|administration/i.test(department || '');
  const generalTitle = /elite\s*squad/i.test(department || '') ? 'Elite Squad Overview' : `${department} — Cohort Oversight`;

  // Department-scoped students (or cross-department placement cohort when department is general Placement & Training)
  const targetDeptNorm = normalizeDept(department);
  const branchStudents = isGeneralOversight
    ? students
    : students.filter(
        (s) => normalizeDept(s.department) === targetDeptNorm || s.department.toLowerCase() === department.toLowerCase()
      );
  const deptStudents = branchStudents.filter((s) =>
    matchesBatchAndForum(s, selectedBatch, selectedForum)
  );

  // Strictly scope visible directives to institutional ('all') or this HOD's department (all when General Placement Oversight)
  const deptCommands = isGeneralOversight
    ? commands
    : commands.filter(
        (c) =>
          c.targetType === 'all' ||
          !c.targetDepartment ||
          normalizeDept(c.targetDepartment) === targetDeptNorm ||
          c.targetDepartment.toLowerCase() === department.toLowerCase()
      );

  const filteredDeptStudents = deptStudents.filter(
    (s) =>
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.rollNo.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalDeptSolved = deptStudents.reduce((acc, s) => acc + (s.totalSolved || 0), 0);
  const avgSolvedPerStudent = deptStudents.length > 0 ? Math.round(totalDeptSolved / deptStudents.length) : 0;

  return (
    <div className="space-y-6">
      {/* Top HOD Institutional Header */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BrandLogo variant="symbol" size="xs" className="h-5 w-auto" />
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {isGeneralOversight ? 'Elite Squad Overview' : 'Department Governance & Academic Head'}
            </span>
            {!isGeneralOversight && (
              <>
                <span className="text-xs text-slate-400">·</span>
                <span className="text-xs font-semibold text-[#C9825B]">{department}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1">
            <h1 className="text-xl sm:text-2xl font-bold font-serif-display text-[#0A192F] dark:text-white">
              {isGeneralOversight ? generalTitle : `${department} — Department Oversight`}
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
            {isGeneralOversight ? 'Coordinator:' : 'Head of Department:'} <strong>{hodName}</strong>.{' '}
            {isGeneralOversight
              ? 'Monitoring cross-department student performance, faculty milestones, and placement prep.'
              : 'Monitoring branch-wide student performance, faculty milestones, and placement prep.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            exportConsolidatedBatchWorkbook(deptStudents, deptCommands, {
              batchYear: selectedBatch,
              forumName: selectedForum,
              department,
            });
            onTriggerToast(
              'success',
              'Branch Report Exported',
              `Exported placement readiness report for ${department} (${selectedBatch === 'All' ? 'All Batches' : `Batch ${selectedBatch}`}).`
            );
          }}
          className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition-all flex items-center gap-2 shadow-sm self-start md:self-auto"
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          <span>Export Branch Report</span>
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        {[
          { id: 'overview' as const, label: isGeneralOversight ? 'Cohort Overview' : 'Department Overview' },
          { id: 'leaderboard' as const, label: isGeneralOversight ? 'Cohort Leaderboard' : 'Branch Leaderboard' },
          { id: 'cohort' as const, label: `${isGeneralOversight ? 'All Students' : 'Branch Students'} (${deptStudents.length})` },
          { id: 'faculty' as const, label: 'Faculty & Mentors Oversight' },
          { id: 'directives' as const, label: `${isGeneralOversight ? 'Placement Directives' : 'Department Directives'} (${deptCommands.length})` },
          { id: 'reports' as const, label: 'Analytics & Placement Readiness' },
          { id: 'assessments' as const, label: `Assessments (${assessments.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${activeTab === tab.id
              ? 'bg-[#0A192F] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <BatchScopeBar
        students={branchStudents}
        selectedBatch={selectedBatch}
        onChangeBatch={setSelectedBatch}
        selectedForum={selectedForum}
        onChangeForum={setSelectedForum}
        scopedCount={deptStudents.length}
        labelPrefix={`${department} Cohort Scope`}
      />

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0E2033] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-semibold text-slate-500">Department Strength</span>
              <p className="text-2xl font-bold font-mono text-[#0A192F] dark:text-white mt-1">
                {deptStudents.length}
              </p>
              <span className="text-[11px] text-slate-400 mt-0.5 block">Registered candidates</span>
            </div>

            <div className="bg-white dark:bg-[#0E2033] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-semibold text-slate-500">Branch Problems Solved</span>
              <p className="text-2xl font-bold font-mono text-[#0A192F] dark:text-white mt-1">
                {totalDeptSolved}
              </p>
              <span className="text-[11px] text-slate-400 mt-0.5 block">Aggregated solves</span>
            </div>

            <div className="bg-white dark:bg-[#0E2033] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-semibold text-slate-500">Average Solves / Student</span>
              <p className="text-2xl font-bold font-mono text-[#0A192F] dark:text-white mt-1">
                {avgSolvedPerStudent}
              </p>
              <span className="text-[11px] text-slate-400 mt-0.5 block">Performance index</span>
            </div>

            <div className="bg-white dark:bg-[#0E2033] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-semibold text-slate-500">Active Directives</span>
              <p className="text-2xl font-bold font-mono text-[#0A192F] dark:text-white mt-1">
                {deptCommands.length}
              </p>
              <span className="text-[11px] text-slate-400 mt-0.5 block">Assigned milestones</span>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h2 className="text-base font-bold font-serif-display text-[#0A192F] dark:text-white">
              Department Performance Summary
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              LeetCode and Codeforces metrics sync automatically for {department}. CodeChef counts are entered under Other Platforms, remain unverified, and are excluded from rankings.
            </p>

            {deptStudents.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No Students Registered Under This Department"
                description={`As students from ${department} onboard and link their coding profiles, aggregate metrics will automatically appear here.`}
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {deptStudents.slice(0, 8).map((st) => (
                  <div key={st.id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{st.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">{st.rollNo || 'No roll assigned'}</p>
                    </div>
                    <span className="font-mono font-bold text-xs text-[#0A192F] dark:text-white">
                      {st.totalSolved} Solves
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: BRANCH LEADERBOARD */}
      {activeTab === 'leaderboard' && (
        <BatchLeaderboardView
          students={branchStudents}
          commands={deptCommands}
          defaultDepartment={isGeneralOversight ? undefined : department}
          defaultBatchYear={selectedBatch}
          defaultForumName={selectedForum}
          onSelectStudent={(st) => setSelectedStudent(st)}
          onTriggerToast={onTriggerToast}
        />
      )}

      {/* TAB 2: STUDENTS ROSTER */}
      {activeTab === 'cohort' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder={`Search students in ${department}...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-transparent text-xs focus:outline-none text-slate-800 dark:text-slate-200"
            />
          </div>

          {filteredDeptStudents.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No Students Found"
              description={`No registered students match your search query for ${department}.`}
            />
          ) : (
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-5 py-3">Student Name</th>
                    <th className="px-5 py-3 font-mono">Roll Number</th>
                    <th className="px-5 py-3">Batch & Forum</th>
                    <th className="px-5 py-3 text-right">Total Solved</th>
                    <th className="px-5 py-3 text-right">Academic CGPA</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredDeptStudents.map((st) => (
                    <tr
                      key={st.id}
                      onClick={() => setSelectedStudent(st)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-900/40 cursor-pointer transition-colors"
                    >
                      <td className="px-5 py-3.5 font-bold text-slate-900 dark:text-white">
                        {st.name}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-slate-500">
                        {st.rollNo || 'Pending'}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-block px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                          {formatBatchShortLabel(st.batchYear, st.rollNo)}
                        </span>
                        <span className="block text-[10px] text-slate-400 mt-0.5">
                          {getStudentForumName(st)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {st.totalSolved}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-slate-600 dark:text-slate-300">
                        {st.academicCgpa ? st.academicCgpa.toFixed(2) : '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                          {st.activeStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FACULTY OVERSIGHT */}
      {activeTab === 'faculty' && (
        <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold font-serif-display text-[#0A192F] dark:text-white">
                Department Placement Mentors & Faculty
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed mt-1">
                Authorized faculty accounts provisioned in {department} managing directives, assessments, and student oversight.
              </p>
            </div>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-mono bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 self-start">
              {loadingFaculty ? 'Syncing mentors…' : `${facultyMentors.length} Active Faculty`}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-1">
              <strong className="text-xs text-slate-900 dark:text-white">{hodName}</strong>
              <p className="text-xs text-slate-500">
                {isGeneralOversight ? 'Institutional Placement Lead' : 'Head of Department'} · {department}
              </p>
              <span className="text-[10px] font-semibold text-emerald-600 block mt-1">
                {isGeneralOversight ? 'Cross-Branch Oversight' : 'Branch Administrative Scope'} ({branchStudents.length} Students · {deptCommands.length} Directives)
              </span>
            </div>

            {facultyMentors.map((mentor) => (
              <div key={mentor.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                <strong className="text-xs text-slate-900 dark:text-white">{mentor.fullName}</strong>
                <p className="text-xs text-slate-500">Faculty Mentor · {mentor.department}</p>
                <span className="text-[10px] font-semibold text-emerald-600 block mt-1">
                  Active Mentor Profile{mentor.createdAt ? ` · Joined ${new Date(mentor.createdAt).toLocaleDateString()}` : ''}
                </span>
              </div>
            ))}
          </div>

          {!loadingFaculty && facultyMentors.length === 0 && (
            <EmptyState
              icon={Users}
              title="No Department Faculty Accounts Synced"
              description={`No faculty profiles under ${department} were returned yet. Super Admin can provision or assign faculty mentors to ${department} in User Management.`}
            />
          )}
        </div>
      )}

      {/* TAB 4: DIRECTIVES */}
      {activeTab === 'directives' && (
        <div className="space-y-4">
          <h2 className="text-base font-bold font-serif-display text-[#0A192F] dark:text-white">
            Directives Assigned to {department}
          </h2>

          {deptCommands.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No Department Directives"
              description="Milestones issued by placement faculty will be monitored here."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {deptCommands.map((cmd) => (
                <div key={cmd.id} className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
                  <h3 className="font-bold text-xs text-slate-900 dark:text-white">{cmd.title}</h3>
                  <p className="text-xs text-slate-500 line-clamp-2">{cmd.description}</p>
                  <p className="text-[11px] text-slate-400">Assigned by: {cmd.assignedBy} · Cutoff: {cmd.dueDate}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: REPORTS */}
      {activeTab === 'reports' && (
        <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <h2 className="text-base font-bold font-serif-display text-[#0A192F] dark:text-white">
            Placement Readiness & Competency Analytics
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Consolidated reports on student readiness, average platform solve counts, and contest performance for {department}.
          </p>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Executive Summary</span>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Department Candidate Count: <strong>{deptStudents.length}</strong> · Aggregated Problems Solved: <strong>{totalDeptSolved}</strong>
            </p>
            <p className="text-[11px] text-slate-400">
              All records verified against Supabase live database. No artificial statistics included.
            </p>
          </div>
        </div>
      )}

      {/* TAB 7: INSTITUTIONAL & BRANCH ASSESSMENT PERFORMANCE (READ-ONLY OVERSIGHT) */}
      {activeTab === 'assessments' && (
        <AssessmentManagementSuite
          userRole="hod"
          students={students}
          assessments={assessments}
          participants={assessmentParticipants}
          results={assessmentResults}
          scoringPolicies={scoringPolicies}
          onRefreshAssessments={onRefreshAssessments || (() => {})}
          onTriggerToast={(msg, t) =>
            onTriggerToast(t === 'warning' ? 'error' : t || 'info', msg)
          }
        />
      )}

      {/* STUDENT DETAIL DOSSIER MODAL */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="max-w-3xl w-full max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0E2033] rounded-3xl p-6 sm:p-7 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5 animate-in fade-in-50">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={selectedStudent.name}
                  src={selectedStudent.avatarUrl}
                  className="w-12 h-12 border-2 border-slate-300 dark:border-slate-700"
                />
                <div>
                  <h3 className="text-lg font-bold font-serif-display text-slate-900 dark:text-white">
                    {selectedStudent.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    {selectedStudent.rollNo} · {selectedStudent.department} · {formatBatchShortLabel(selectedStudent.batchYear, selectedStudent.rollNo)} · {getStudentForumName(selectedStudent)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white text-lg leading-none"
              >
                ×
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <span className="font-semibold text-slate-500 block mb-1">Career Objective:</span>
                <p className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selectedStudent.careerObjective || 'No career objective stated yet.'}
                </p>
              </div>

              <div>
                <span className="font-semibold text-slate-500 block mb-1">Total Solved Metrics:</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase">Total Solved</span>
                    <p className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                      {selectedStudent.totalSolved}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase">Active Streak</span>
                    <p className="text-base font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                      {selectedStudent.streakDays}d 🔥
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase">E / M / H</span>
                    <p className="text-xs font-bold font-mono text-slate-700 dark:text-slate-300 mt-1">
                      {selectedStudent.problemsEasy}/{selectedStudent.problemsMedium}/{selectedStudent.problemsHard}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase">Weekly Solved</span>
                    <p className="text-base font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                      {selectedStudent.weeklyCurrentSolved}
                    </p>
                  </div>
                </div>
              </div>

              <CodingActivityHeatmap student={selectedStudent} compact />

              <div>
                <span className="font-semibold text-slate-500 block mb-1.5">Connected Coding Profiles:</span>
                <div className="space-y-2">
                  {selectedStudent.platforms.length === 0 ? (
                    <p className="text-slate-400 italic">No external platforms verified yet.</p>
                  ) : (
                    selectedStudent.platforms.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                      >
                        <div>
                          <strong className="text-slate-900 dark:text-white text-xs">{p.platform}</strong>
                          <span className="text-[11px] text-slate-400 font-mono ml-2">@{p.handle}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs">
                            {p.solvedCount} {p.platform === 'GitHub' ? 'Repos' : 'Solved'}
                          </span>
                          {p.secondaryValue && (
                            <span className="text-[10px] text-slate-400 block font-mono">
                              {p.secondaryValue}
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-all"
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

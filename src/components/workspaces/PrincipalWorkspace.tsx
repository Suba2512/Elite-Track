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
} from 'lucide-react';
import { StudentRecord, MentorCommand, Opportunity, UserRole } from '../../types';
import { EmptyState } from '../common/EmptyState';

interface PrincipalWorkspaceProps {
  principalName: string;
  userRole?: UserRole;
  students: StudentRecord[];
  commands: MentorCommand[];
  opportunities: Opportunity[];
  onTriggerToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const PrincipalWorkspace: React.FC<PrincipalWorkspaceProps> = ({
  principalName,
  userRole,
  students,
  commands,
  opportunities,
  onTriggerToast,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'departments' | 'placement' | 'governance' | 'reports'>('overview');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');

  // Extract unique departments
  const departments = Array.from(new Set(students.map((s) => s.department).filter(Boolean)));
  if (!departments.includes('CSE')) departments.push('CSE');
  if (!departments.includes('IT')) departments.push('IT');
  if (!departments.includes('AI&DS')) departments.push('AI&DS');

  // Department metrics calculation
  const deptStats = departments.map((dept) => {
    const deptStudents = students.filter((s) => s.department.toLowerCase() === dept.toLowerCase());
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

  const totalStudents = students.length;
  const totalSolvedInstitution = students.reduce((acc, s) => acc + (s.totalSolved || 0), 0);
  const avgSolvedInstitution = totalStudents > 0 ? Math.round(totalSolvedInstitution / totalStudents) : 0;
  const totalPlacementReady = students.filter((s) => (s.totalSolved || 0) >= 300).length;
  const totalInProgress = students.filter((s) => (s.totalSolved || 0) >= 100 && (s.totalSolved || 0) < 300).length;
  const totalNeedsIntervention = students.filter((s) => (s.totalSolved || 0) < 100).length;

  const filteredStudents = students.filter((s) => {
    const matchesDept = selectedDeptFilter === 'All' || s.department.toLowerCase() === selectedDeptFilter.toLowerCase();
    const matchesSearch =
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.rollNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.department.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesDept && matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Top Institutional Header */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#0A0A0E] text-amber-400 border border-amber-500/30">
              {userRole === 'super_admin'
                ? 'Institutional System Governance · Super Administrator'
                : 'Institutional Governance · Office of the Principal'}
            </span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">National Engineering College</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-display text-slate-900 dark:text-white mt-1">
            Executive Performance & Placement Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {userRole === 'super_admin' ? (
              <>
                Super Administrator: <strong className="text-slate-900 dark:text-white">{principalName}</strong> · Institutional System Administration & Unified Oversight across CSE, IT, and AI&DS departments.
              </>
            ) : (
              <>
                Principal: <strong className="text-slate-900 dark:text-white">{principalName}</strong> · Consolidated oversight across CSE, IT, and AI&DS departments.
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              onTriggerToast(
                'info',
                'Institutional Report Generated',
                'Consolidated executive report ready for academic audit.'
              );
            }}
            className="px-4 py-2.5 rounded-xl bg-[#0A192F] text-white hover:bg-[#162A45] text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span>Export Executive Audit</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        {[
          { id: 'overview' as const, label: 'Institution Overview' },
          { id: 'departments' as const, label: 'Department Analytics' },
          { id: 'placement' as const, label: 'Placement Readiness' },
          { id: 'governance' as const, label: `Directives & Milestones (${commands.length})` },
          { id: 'reports' as const, label: 'Executive Reports' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === tab.id
                ? 'bg-[#0A192F] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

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
              <p className="text-[11px] text-slate-500 mt-1">Across {departments.length} Autonomous Departments</p>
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
              <p className="text-2xl font-bold font-mono text-[#C9825B]">{totalPlacementReady}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                {totalStudents > 0 ? Math.round((totalPlacementReady / totalStudents) * 100) : 0}% cohort readiness
              </p>
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold">Active Mentor Directives</span>
                <Clock className="w-4 h-4 text-purple-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-purple-700 dark:text-purple-400">{commands.length}</p>
              <p className="text-[11px] text-slate-500 mt-1">Institutional academic milestones</p>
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
                  Benchmarking student coding metrics across engineering departments.
                </p>
              </div>
            </div>

            {deptStats.length === 0 ? (
              <EmptyState
                icon={Building}
                title="No Department Records"
                description="Department metrics will automatically aggregate when students complete onboarding."
              />
            ) : (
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
                            <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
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
                                <div className="bg-[#C9825B] h-1.5 rounded-full" style={{ width: `${rate}%` }} />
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
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Department Analytics */}
      {activeTab === 'departments' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500">Filter Branch:</span>
              <div className="flex gap-1">
                {['All', ...departments].map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setSelectedDeptFilter(dept)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      selectedDeptFilter === dept
                        ? 'bg-[#0A192F] text-white shadow-sm'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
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
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#0E2033] border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-1 focus:ring-slate-400"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-[#0A192F] dark:text-white uppercase tracking-wider">
              Enrolled Students ({filteredStudents.length})
            </h3>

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
                      <th className="py-3 px-4 font-semibold">Year</th>
                      <th className="py-3 px-4 font-semibold">Solved Problems</th>
                      <th className="py-3 px-4 font-semibold">Primary Platform</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-sans text-xs">
                    {filteredStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 font-bold text-[#0A192F] dark:text-white flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-xs">
                            {s.name.charAt(0)}
                          </div>
                          <div>
                            <p>{s.name}</p>
                            <p className="text-[10px] text-slate-400 font-normal">{s.email}</p>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">{s.rollNo || '—'}</td>
                        <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">{s.department || '—'}</td>
                        <td className="py-3 px-4 text-slate-500">{s.yearOfStudy ? `Year ${s.yearOfStudy}` : '—'}</td>
                        <td className="py-3 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {s.totalSolved || 0}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          {s.platforms && s.platforms.length > 0 ? s.platforms[0].platform : 'Unconnected'}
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Placement Readiness */}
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
                Students who have solved 300+ verified coding problems across LeetCode, CodeChef, and Codeforces.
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

      {/* Tab 4: Governance & Directives */}
      {activeTab === 'governance' && (
        <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0A192F] dark:text-white uppercase tracking-wider">
                Active Institutional Directives
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Directives issued by faculty and department heads across the college.
              </p>
            </div>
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
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {cmd.assignedBy}
                      </span>
                      <span className="text-xs font-bold text-[#0A192F] dark:text-white">{cmd.title}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{cmd.description}</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono shrink-0">
                    <span className="text-slate-400">Due: {cmd.dueDate}</span>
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

      {/* Tab 5: Executive Reports */}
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
                onClick={() => onTriggerToast('success', 'Report Exported', 'Downloaded Placement_Coding_Audit_2026.xlsx')}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors"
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
                onClick={() => onTriggerToast('success', 'Report Exported', 'Downloaded Department_Benchmarking_Summary.pdf')}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 transition-colors"
              >
                Download PDF Summary
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

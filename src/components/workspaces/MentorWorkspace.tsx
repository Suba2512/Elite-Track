import React, { useState, useEffect } from 'react';
import { HoldToConfirmButton } from '../common/UxEnhancements';
import {
  Users,
  CheckCircle2,
  Clock,
  Send,
  Search,
  Filter,
  FileText,
  Award,
  Calendar,
  ExternalLink,
  ChevronRight,
  Plus,
  ShieldCheck,
  XCircle,
  AlertCircle,
  MessageSquare,
  Share2,
  Edit3,
  X,
} from 'lucide-react';
import { StudentRecord, MentorCommand, Opportunity, UserRole } from '../../types';
import { EmptyState } from '../common/EmptyState';
import { BatchLeaderboardView } from '../common/BatchLeaderboardView';
import { BatchScopeBar } from '../common/BatchScopeBar';
import { CodingActivityHeatmap } from '../common/CodingActivityHeatmap';
import { api } from '../../utils/apiClient';
import {
  getExactOpportunityUrl,
  isFacultyReviewableOpportunity,
  isOpportunityExpired,
} from '../../utils/opportunitySync';
import {
  createMentorDirective,
  fetchPendingAchievements,
  fetchStudentMentorContact,
  PendingAchievementRecord,
  updateOpportunityApprovalInDb,
  verifyAchievementInDb,
} from '../../utils/supabaseDataService';
import { BrandLogo } from '../common/BrandLogo';
import { UserAvatar } from '../common/UserAvatar';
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

interface MentorWorkspaceProps {
  students: StudentRecord[];
  commands: MentorCommand[];
  opportunities: Opportunity[];
  mentorName: string;
  mentorDesignation?: string;
  mentorDept: string;
  onRefreshData: () => void;
  onTriggerToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  onEditProfile?: () => void;
  assessments?: AssessmentRecord[];
  assessmentParticipants?: AssessmentParticipant[];
  assessmentResults?: AssessmentResult[];
  scoringPolicies?: AssessmentScoringPolicy[];
  onRefreshAssessments?: () => Promise<void> | void;
}

export const MentorWorkspace: React.FC<MentorWorkspaceProps> = ({
  students,
  commands,
  opportunities,
  mentorName,
  mentorDesignation,
  mentorDept,
  onRefreshData,
  onTriggerToast,
  onEditProfile,
  assessments = [],
  assessmentParticipants = [],
  assessmentResults = [],
  scoringPolicies = [],
  onRefreshAssessments,
}) => {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'leaderboard' | 'students' | 'directives' | 'verifications' | 'opportunities' | 'assessments'>('dashboard');
  const [selectedBatch, setSelectedBatch] = useState<string>('All');
  const [selectedForum, setSelectedForum] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);
  const [selectedStudentContact, setSelectedStudentContact] = useState<{
    whatsappNumber: string;
    whatsappConsent: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!selectedStudent) {
      setSelectedStudentContact(null);
      return;
    }
    if (selectedStudent.whatsappNumber) {
      setSelectedStudentContact({
        whatsappNumber: selectedStudent.whatsappNumber,
        whatsappConsent: Boolean(selectedStudent.whatsappConsent),
      });
      return;
    }
    fetchStudentMentorContact(selectedStudent.id).then((contact) => {
      if (active) setSelectedStudentContact(contact);
    });
    return () => {
      active = false;
    };
  }, [selectedStudent]);

  // New Directive modal / form state
  const [showNewDirectiveModal, setShowNewDirectiveModal] = useState(false);
  const [cmdTitle, setCmdTitle] = useState('');
  const [cmdDesc, setCmdDesc] = useState('');
  const [cmdDueDate, setCmdDueDate] = useState('');
  const [cmdTargetType, setCmdTargetType] = useState<'all' | 'individual' | 'department'>('all');
  const [cmdTargetBatch, setCmdTargetBatch] = useState<string>('All');
  const [cmdTargetForum, setCmdTargetForum] = useState<string>('All');
  const [isSubmittingCmd, setIsSubmittingCmd] = useState(false);

  // WhatsApp Broadcast state
  const [showWhatsAppBroadcastModal, setShowWhatsAppBroadcastModal] = useState(false);
  const [broadcastMessage, setBroadcastMessage] = useState('');

  // Live student achievement verification queue
  const [achievementQueue, setAchievementQueue] = useState<PendingAchievementRecord[]>([]);
  const [loadingVerifications, setLoadingVerifications] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoadingVerifications(true);
    fetchPendingAchievements()
      .then((rows) => {
        if (mounted) setAchievementQueue(rows);
      })
      .finally(() => {
        if (mounted) setLoadingVerifications(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleReviewAchievement = async (item: PendingAchievementRecord, decision: 'verified' | 'rejected') => {
    const ok = await verifyAchievementInDb(item.id, decision, `${decision} by ${mentorName}`);
    if (ok) {
      setAchievementQueue((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, status: decision } : a))
      );
      onTriggerToast('success', `Achievement ${decision === 'verified' ? 'Verified' : 'Rejected'}`, `${item.studentName} · ${item.title}`);
    } else {
      onTriggerToast('error', 'Verification Update Failed', 'Could not persist achievement review in Supabase.');
    }
  };

  const handleOpportunityDecision = async (opp: Opportunity, decision: 'approved' | 'rejected') => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opp.id);
    if (isUuid) {
      const ok = await updateOpportunityApprovalInDb(opp.id, decision, `${decision} by ${mentorName}`);
      if (ok) {
        onTriggerToast('success', `Opportunity ${decision === 'approved' ? 'Approved' : 'Rejected'}`, opp.title);
        onRefreshData();
      } else {
        onTriggerToast('error', 'Persistence Failed', 'Could not update opportunity status in Supabase.');
      }
      return;
    }

    const res = await api.updateOpportunityStage(
      opp.id,
      decision === 'approved' ? 'Approved' : 'Rejected',
      `${decision} by ${mentorName}`
    );
    if (res.success) {
      onTriggerToast('success', `Opportunity ${decision === 'approved' ? 'Approved' : 'Rejected'}`, opp.title);
      onRefreshData();
    } else {
      onTriggerToast('error', 'Approval Failed', 'Could not update opportunity stage on backend.');
    }
  };

  // Scope students by active Batch & Forum first so different batches stay separated
  const scopedStudents = students.filter((s) =>
    matchesBatchAndForum(s, selectedBatch, selectedForum)
  );

  // Filter scoped students by search term
  const filteredStudents = scopedStudents.filter(
    (s) =>
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.rollNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.department.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const facultyReviewOpportunities = opportunities.filter(isFacultyReviewableOpportunity);

  const handleCreateDirective = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdTitle.trim() || !cmdDesc.trim()) {
      onTriggerToast('error', 'Incomplete Form', 'Please enter directive title and description.');
      return;
    }

    setIsSubmittingCmd(true);
    try {
      const ok = await createMentorDirective({
        title: cmdTitle.trim(),
        description: cmdDesc.trim(),
        dueDate: cmdDueDate ? new Date(cmdDueDate).toISOString() : new Date(Date.now() + 7 * 86400000).toISOString(),
        assignedBy: mentorName,
        targetType: cmdTargetType,
        targetDepartment: mentorDept,
        targetBatchYear: cmdTargetBatch,
        targetForumName: cmdTargetForum,
      });

      if (ok) {
        onTriggerToast('success', 'Directive Issued', 'Milestone broadcasted to students.');
        setShowNewDirectiveModal(false);
        setCmdTitle('');
        setCmdDesc('');
        setCmdDueDate('');
        onRefreshData();
      } else {
        throw new Error('Failed to save directive in database.');
      }
    } catch (err: any) {
      onTriggerToast('error', 'Error', err.message || 'Could not issue directive.');
    } finally {
      setIsSubmittingCmd(false);
    }
  };

  const handleMandateOppAsDirective = async (opp: Opportunity) => {
    try {
      const ok = await createMentorDirective({
        title: `[Mandatory Challenge] ${opp.title}`,
        description: `Official placement preparation challenge mandated by ${mentorName}.\n\nPortal: ${opp.source}\nRegistration: ${opp.registrationUrl}\nEligibility: ${opp.eligibility}`,
        dueDate: opp.deadline || new Date(Date.now() + 7 * 86400000).toISOString(),
        assignedBy: mentorName,
        targetType: 'all',
        targetDepartment: mentorDept,
      });
      if (ok) {
        onTriggerToast('success', 'Directive Broadcasted', `Mandated "${opp.title}" as required milestone.`);
        onRefreshData();
      } else {
        onTriggerToast('error', 'Assignment Failed', 'Could not persist directive to database.');
      }
    } catch (err: any) {
      onTriggerToast('error', 'Error', err.message || 'Could not mandate opportunity.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Mentor Header */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BrandLogo variant="symbol" size="xs" className="h-5 w-auto" />
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              Placement Faculty Workspace
            </span>
            {mentorDept && !/^(research\s*&?\s*development|dean|none|general)$/i.test(mentorDept.trim()) && (
              <>
                <span className="text-xs text-slate-400">·</span>
                <span className="text-xs text-slate-500">{mentorDept}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1">
            <h1 className="text-xl sm:text-2xl font-bold font-serif-display text-[#0A192F] dark:text-white">
              Welcome, {mentorName}
            </h1>
            {onEditProfile && (
              <button
                type="button"
                onClick={onEditProfile}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
                title="Edit Name & Designation"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {mentorDesignation ? `${mentorDesignation} · ` : ''}Manage student tasks, verify achievements, and oversee placement preparation.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Dedicated WhatsApp Broadcast Reminder Button */}
          <button
            type="button"
            onClick={() => {
              setBroadcastMessage(`📢 *NEC Placement Cell Notification*\n\nDear Placement Students,\nPlease check your pending directives and coding milestones on Elite Track. Maintain your streak daily!\n\n— ${mentorName}`);
              setShowWhatsAppBroadcastModal(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
            title="Broadcast reminder to students via WhatsApp"
          >
            <MessageSquare className="w-4 h-4" />
            <span>WhatsApp Reminder</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNewDirectiveModal(true)}
            className="px-4 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#163359] text-white text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Issue Directive</span>
          </button>
        </div>
      </div>

      {/* Primary Workspace Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        {[
          { id: 'dashboard' as const, label: 'Overview Dashboard' },
          { id: 'leaderboard' as const, label: 'Batch Leaderboard' },
          { id: 'students' as const, label: `Students (${scopedStudents.length})` },
          { id: 'directives' as const, label: `Directives (${commands.length})` },
          { id: 'verifications' as const, label: 'Achievement Verification Queue' },
          { id: 'opportunities' as const, label: 'Opportunity Hub Review' },
          { id: 'assessments' as const, label: `Assessments (${assessments.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setSelectedStudent(null);
            }}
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
        students={students}
        selectedBatch={selectedBatch}
        onChangeBatch={setSelectedBatch}
        selectedForum={selectedForum}
        onChangeForum={setSelectedForum}
        scopedCount={scopedStudents.length}
        labelPrefix="Batch & Forum Filter"
      />

      {/* TAB 1: OVERVIEW DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Editorial Metrics Strip (replaces repetitive individual cards while preserving exact color tokens) */}
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="px-6 py-5">
              <span className="text-xs font-medium tracking-wide text-slate-500">Registered Students</span>
              <p className="text-3xl font-bold font-mono tabular-nums text-[#0A192F] dark:text-white mt-1.5">
                {scopedStudents.length}
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {selectedBatch === 'All' ? 'All active batches' : `Batch ${selectedBatch}`}
              </span>
            </div>

            <div className="px-6 py-5">
              <span className="text-xs font-medium tracking-wide text-slate-500">Active Directives</span>
              <p className="text-3xl font-bold font-mono tabular-nums text-[#0A192F] dark:text-white mt-1.5">
                {commands.length}
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">Milestones assigned</span>
            </div>

            <div className="px-6 py-5">
              <span className="text-xs font-medium tracking-wide text-slate-500">Total Problems Solved</span>
              <p className="text-3xl font-bold font-mono tabular-nums text-[#0A192F] dark:text-white mt-1.5">
                {scopedStudents.reduce((acc, s) => acc + (s.totalSolved || 0), 0)}
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">Verified across platforms</span>
            </div>

            <div className="px-6 py-5">
              <span className="text-xs font-medium tracking-wide text-slate-500">Approved Opportunities</span>
              <p className="text-3xl font-bold font-mono tabular-nums text-[#0A192F] dark:text-white mt-1.5">
                {opportunities.filter((o) => o.pipelineStage === 'Approved' && !isOpportunityExpired(o)).length}
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">Upcoming & live for students</span>
            </div>
          </div>

          {/* Recent Directives Table */}
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-lg font-bold font-serif-display text-[#0A192F] dark:text-white">
                Active Placement Directives
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('directives')}
                className="text-xs font-semibold text-[#C9825B] hover:underline"
              >
                View All Directives →
              </button>
            </div>

            {commands.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No Directives Issued Yet"
                description="Click 'Issue Directive' to assign coding milestones, assessment challenges, or system design tasks to your students."
                actionText="Issue First Directive"
                onAction={() => setShowNewDirectiveModal(true)}
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {commands.slice(0, 5).map((cmd) => (
                  <div key={cmd.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {cmd.title}
                      </p>
                      <p className="text-[11px] text-slate-500 line-clamp-1 max-w-xl">
                        {cmd.description}
                      </p>
                      <div className="flex items-center gap-3 text-[10px] text-slate-400">
                        <span>Cutoff: <strong className="text-slate-600 dark:text-slate-300">{cmd.dueDate}</strong></span>
                        <span>Target: <strong>{cmd.targetType.toUpperCase()}</strong></span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono tabular-nums font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {cmd.studentReplies.filter((r) => r.status === 'Done').length} Completed
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BATCH LEADERBOARD */}
      {activeTab === 'leaderboard' && (
        <BatchLeaderboardView
          students={students}
          commands={commands}
          defaultDepartment="All"
          defaultBatchYear={selectedBatch}
          defaultForumName={selectedForum}
          onSelectStudent={(st) => setSelectedStudent(st)}
          onIssueDirectiveToStudent={(st) => {
            setCmdTargetType('individual');
            setShowNewDirectiveModal(true);
          }}
          onTriggerToast={onTriggerToast}
        />
      )}

      {/* TAB 2: STUDENTS LIST & DRILL-DOWN */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search student by name, roll number, or department..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-transparent text-xs focus:outline-none text-slate-800 dark:text-slate-200"
            />
          </div>

          {filteredStudents.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No Students Registered Yet"
              description="When students complete first-time onboarding with their college email, their profile and verified statistics will appear in this roster."
            />
          ) : (
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-5 py-3">Student Name & Roll No</th>
                    <th className="px-5 py-3">Batch & Forum</th>
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3 text-right">Total Solved</th>
                    <th className="px-5 py-3">Platforms</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStudents.map((st) => (
                    <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-slate-900 dark:text-white">{st.name}</p>
                        <p className="font-mono text-[11px] text-slate-400">{st.rollNo || 'Pending Roll No'}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-block px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                          {formatBatchShortLabel(st.batchYear, st.rollNo)}
                        </span>
                        <span className="block text-[10px] text-slate-400 mt-0.5">
                          {getStudentForumName(st)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                        {st.department}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {st.totalSolved}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {st.platforms.map((p) => (
                            <span
                              key={p.id}
                              className="px-2 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono"
                            >
                              {p.platform}: {p.solvedCount}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {st.whatsappNumber && (
                            <a
                              href={`https://wa.me/91${st.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello ${st.name},\nThis is ${mentorName} from NEC Placement Cell. Checking in regarding your coding targets on Elite Track.`)}`}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 transition-colors inline-flex items-center gap-1 text-xs font-semibold"
                              title={`Send WhatsApp message to ${st.name}`}
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="hidden sm:inline">WhatsApp</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedStudent(st)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-[#0A192F] hover:text-white transition-colors"
                          >
                            View Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DIRECTIVES MANAGEMENT */}
      {activeTab === 'directives' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold font-serif-display text-slate-900 dark:text-white">
              Institutional Directives & Milestones
            </h2>
            <button
              type="button"
              onClick={() => setShowNewDirectiveModal(true)}
              className="px-4 py-2 rounded-xl bg-[#0A192F] hover:bg-[#163359] text-white text-xs font-bold transition-all flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>New Directive</span>
            </button>
          </div>

          {commands.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No Directives Created"
              description="Placement faculty directives establish weekly problem targets and DSA milestones for students."
              actionText="Create Directive"
              onAction={() => setShowNewDirectiveModal(true)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {commands.map((cmd) => (
                <div key={cmd.id} className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                      {cmd.title}
                    </h3>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {cmd.targetType}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
                    {cmd.description}
                  </p>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
                    <span>Cutoff: <strong className="text-slate-700 dark:text-slate-300">{cmd.dueDate}</strong></span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const text = `📢 *Placement Directive Reminder*\n\n📌 *Directive:* ${cmd.title}\n📝 *Details:* ${cmd.description}\n📅 *Cutoff Date:* ${cmd.dueDate}\n\nAssigned by ${mentorName} for ${mentorDept} students. Please complete and submit your status on Elite Track today.`;
                          window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
                          onTriggerToast('success', 'Opening WhatsApp', 'Directive reminder pre-formatted.');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold text-[11px] inline-flex items-center gap-1 transition-colors"
                        title="Broadcast WhatsApp reminder to students"
                      >
                        <MessageSquare className="w-3 h-3 text-emerald-600" />
                        <span>WhatsApp Reminder</span>
                      </button>
                      <span className="font-mono font-semibold text-emerald-600">
                        {cmd.studentReplies.filter((r) => r.status === 'Done').length} Submissions
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ACHIEVEMENT VERIFICATION QUEUE */}
      {activeTab === 'verifications' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm">
            <h2 className="text-base font-bold font-serif-display text-slate-900 dark:text-white mb-2">
              Student Technical Achievement Verification
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed mb-6">
              Review and authenticate student-submitted hackathon wins, research publications, certifications, and contest rankings before they are recorded in institutional placement records.
            </p>

            {loadingVerifications ? (
              <p className="text-xs text-slate-400">Loading achievement verification queue...</p>
            ) : achievementQueue.length === 0 ? (
              <EmptyState
                icon={Award}
                title="Verification Queue Clear"
                description="No student achievements are currently pending faculty review. When students submit technical milestone proofs, they will appear here."
              />
            ) : (
              <div className="space-y-3">
                {achievementQueue.map((ach) => (
                  <div
                    key={ach.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            ach.status === 'verified'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ach.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {ach.status.replace('_', ' ')}
                        </span>
                        <strong className="text-xs text-slate-900 dark:text-white">{ach.title}</strong>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {ach.studentName} · {ach.category} · {ach.eventName} ({ach.monthYear})
                      </p>
                      {ach.proofUrl && (
                        <a
                          href={ach.proofUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-indigo-600 dark:text-indigo-400 underline inline-flex items-center gap-1"
                        >
                          <span>Inspect Proof</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReviewAchievement(ach, 'verified')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewAchievement(ach, 'rejected')}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: OPPORTUNITIES REVIEW */}
      {activeTab === 'opportunities' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm">
            <h2 className="text-base font-bold font-serif-display text-slate-900 dark:text-white mb-1">
              Company Opportunity Review
            </h2>
            <p className="text-xs text-slate-500 mb-6">
              Review company opportunities here. Codeforces, LeetCode, and CodeChef contests go directly to the student contest calendar and do not require faculty approval.
            </p>

            {facultyReviewOpportunities.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title="No Company Opportunities Awaiting Review"
                description="Company opportunities appear here for faculty review. Supported platform contests are published directly to the student calendar."
              />
            ) : (
              <div className="space-y-3">
                {facultyReviewOpportunities.map((opp) => (
                  <div key={opp.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${opp.pipelineStage === 'Approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : opp.pipelineStage === 'Rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                          }`}>
                          {opp.pipelineStage}
                        </span>
                        <strong className="text-xs text-slate-900 dark:text-white">{opp.title}</strong>
                      </div>
                      <p className="text-[11px] text-slate-500">{opp.company} · Deadline: {opp.deadline}</p>
                      {getExactOpportunityUrl(opp) && (
                        <a
                          href={getExactOpportunityUrl(opp)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                        >
                          Open exact event link
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 flex-wrap">
                      {opp.pipelineStage !== 'Approved' && (
                        <button
                          type="button"
                          onClick={() => handleOpportunityDecision(opp, 'approved')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                      )}
                      {opp.pipelineStage !== 'Rejected' && (
                        <HoldToConfirmButton
                          onConfirm={() => handleOpportunityDecision(opp, 'rejected')}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 font-semibold text-xs inline-flex items-center gap-1"
                          title="Hold to reject opportunity"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </HoldToConfirmButton>
                      )}
                      <button
                        type="button"
                        onClick={() => handleMandateOppAsDirective(opp)}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-black text-xs hover:from-amber-400 hover:to-amber-500 shadow-sm inline-flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Assign to Students</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const text = `🏆 *New Placement Challenge Mandated*\n\n📌 *Challenge:* ${opp.title}\n🏢 *Organizer:* ${opp.company}\n📅 *Deadline:* ${opp.deadline}\n🔗 *Register Here:* ${opp.registrationUrl || opp.officialEventUrl}\n\nAssigned by ${mentorName} for ${mentorDept} students. Ensure your registration is completed before the deadline.`;
                          window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
                          onTriggerToast('success', 'Opening WhatsApp', 'Challenge link formatted for WhatsApp.');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm"
                        title="Broadcast opportunity to students on WhatsApp"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WhatsApp Alert</span>
                      </button>
                      <a
                        href={opp.registrationUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                      >
                        <span>Official Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: ELITE SQUAD ASSESSMENTS & PERFORMANCE MANAGEMENT */}
      {activeTab === 'assessments' && (
        <AssessmentManagementSuite
          userRole="faculty"
          students={students}
          assessments={assessments}
          participants={assessmentParticipants}
          results={assessmentResults}
          scoringPolicies={scoringPolicies}
          onRefreshAssessments={onRefreshAssessments || onRefreshData}
          onTriggerToast={(msg, t) =>
            onTriggerToast(t === 'warning' ? 'error' : t || 'info', msg)
          }
        />
      )}

      {/* STUDENT DETAIL DOSSIER MODAL */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="max-w-3xl w-full max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0E2033] rounded-3xl p-6 sm:p-7 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5 animate-in fade-in-50">
            {/* Modal Header */}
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
                    {selectedStudent.rollNo} · {selectedStudent.department}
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

            {/* Modal Body */}
            <div className="space-y-4 text-xs">
              <div>
                <span className="font-semibold text-slate-500 block mb-1">Career Objective:</span>
                <p className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selectedStudent.careerObjective || 'No career objective stated yet.'}
                </p>
              </div>

              <div>
                <span className="font-semibold text-slate-500 block mb-1">Total Verified Solves:</span>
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
                    <span className="text-[10px] text-slate-400 uppercase">Easy / Med / Hard</span>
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

            {/* Modal Actions */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCmdTargetType('individual');
                    setCmdTitle(`Milestone Target for ${selectedStudent.name}`);
                    setSelectedStudent(null);
                    setShowNewDirectiveModal(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Assign Individual Directive</span>
                </button>

                {selectedStudentContact?.whatsappNumber ? (
                  <a
                    href={`https://wa.me/91${selectedStudentContact.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello ${selectedStudent.name},\nThis is ${mentorName} from NEC Placement Cell regarding your coding progress.`)}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-all inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                ) : (
                  <span className="text-[11px] text-slate-400 italic px-2">
                    WhatsApp number not shared / unavailable
                  </span>
                )}
              </div>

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

      {/* NEW DIRECTIVE MODAL */}
      {showNewDirectiveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="max-w-lg w-full bg-white dark:bg-[#0E2033] rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-lg font-bold font-serif-display text-slate-900 dark:text-white">
                Issue Faculty Placement Directive
              </h3>
              <button
                type="button"
                onClick={() => setShowNewDirectiveModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg p-1"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCreateDirective} className="space-y-4">
              <div>
                <label htmlFor="directive-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Directive Title
                </label>
                <input
                  id="directive-title"
                  type="text"
                  required
                  value={cmdTitle}
                  onChange={(e) => setCmdTitle(e.target.value)}
                  placeholder="e.g. Graph Algorithms: 5 LeetCode Mediums on BFS/DFS"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs"
                />
              </div>

              <div>
                <label htmlFor="directive-desc" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Instructions & Problem Links
                </label>
                <textarea
                  id="directive-desc"
                  rows={4}
                  required
                  value={cmdDesc}
                  onChange={(e) => setCmdDesc(e.target.value)}
                  placeholder="Specify problem numbers, required test case coverage, or repository submission guidelines..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="directive-due" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cutoff Date & Time
                  </label>
                  <input
                    id="directive-due"
                    type="datetime-local"
                    value={cmdDueDate}
                    onChange={(e) => setCmdDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="directive-target" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Scope
                  </label>
                  <select
                    id="directive-target"
                    value={cmdTargetType}
                    onChange={(e) => setCmdTargetType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs"
                  >
                    <option value="all">All Registered Students</option>
                    <option value="department">My Department Only</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="directive-batch" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Batch
                  </label>
                  <select
                    id="directive-batch"
                    value={cmdTargetBatch}
                    onChange={(e) => setCmdTargetBatch(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs"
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
                  <label htmlFor="directive-forum" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Forum
                  </label>
                  <select
                    id="directive-forum"
                    value={cmdTargetForum}
                    onChange={(e) => setCmdTargetForum(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-xs"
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

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewDirectiveModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCmd}
                  className="px-5 py-2 rounded-xl bg-[#0A192F] hover:bg-[#163359] text-white text-xs font-bold disabled:opacity-50"
                >
                  {isSubmittingCmd ? 'Issuing...' : 'Issue Directive'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* WHATSAPP BROADCAST MODAL */}
      {showWhatsAppBroadcastModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-md w-full bg-white dark:bg-[#0E2033] rounded-3xl p-6 sm:p-7 border border-emerald-500/30 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-600 flex items-center justify-center">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Send WhatsApp Reminder
                  </h3>
                  <p className="text-xs text-slate-500">Broadcast to placement WhatsApp groups.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWhatsAppBroadcastModal(false)}
                className="p-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Quick Message Template
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    {
                      label: 'Streak Reminder',
                      msg: `🔥 *Daily Coding Streak Alert*\n\nDear Students,\nKeep your daily problem-solving streak active on LeetCode & CodeChef today. Practice consistency is key to clearing technical placement rounds!\n\n— ${mentorName}, Placement Cell`,
                    },
                    {
                      label: 'Directives Reminder',
                      msg: `📢 *Placement Directive Reminder*\n\nPlease complete your pending mentor directives on Elite Track before the cutoff date.\n\n— ${mentorName}, Placement Cell`,
                    },
                    {
                      label: 'Contest Alert',
                      msg: `🏆 *Upcoming Contest Reminder*\n\nDon't forget to register and participate in the upcoming competitive contest rounds this week. Check timings on Elite Track Contest Calendar.\n\n— ${mentorName}, Placement Cell`,
                    },
                    {
                      label: 'Profile Verification',
                      msg: `✅ *Profile Verification Alert*\n\nStudents who have not connected their LeetCode and CodeChef handles on Elite Track, please update your profile today.\n\n— ${mentorName}, Placement Cell`,
                    },
                  ].map((tmpl) => (
                    <button
                      key={tmpl.label}
                      type="button"
                      onClick={() => setBroadcastMessage(tmpl.msg)}
                      className="p-2 rounded-xl text-left text-[11px] font-semibold bg-slate-50 dark:bg-slate-900/60 hover:bg-emerald-500/10 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      {tmpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Message Content (Editable)
                </label>
                <textarea
                  rows={4}
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  placeholder="Type your WhatsApp announcement message..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowWhatsAppBroadcastModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!broadcastMessage.trim()) {
                    onTriggerToast('error', 'Empty Message', 'Please enter a reminder message.');
                    return;
                  }
                  window.open(`https://wa.me/?text=${encodeURIComponent(broadcastMessage)}`, '_blank');
                  setShowWhatsAppBroadcastModal(false);
                  onTriggerToast('success', 'Opening WhatsApp', 'Choose your student group to broadcast.');
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Open WhatsApp & Send</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

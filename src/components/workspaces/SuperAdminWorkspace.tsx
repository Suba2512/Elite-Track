import React, { useCallback, useEffect, useState } from 'react';
import { HoldToConfirmButton } from '../common/UxEnhancements';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  CheckCircle2,
  Clock,
  Database,
  Info,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../utils/apiClient';
import { canPerformAction } from '../../utils/permissions';
import { BrandLogo } from '../common/BrandLogo';
import { EmptyState } from '../common/EmptyState';

type AdminTab = 'overview' | 'users' | 'security' | 'opportunities' | 'notifications' | 'health';

interface SuperAdminWorkspaceProps {
  adminName: string;
  adminEmail: string;
  onTriggerToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const ROLE_LABELS: Record<string, string> = {
  student: 'Student',
  faculty: 'Faculty Mentor',
  hod: 'Head of Department',
  principal: 'Principal',
  super_admin: 'Super Admin',
};

function getRoleDisplayLabel(role: string, email?: string, displayTitle?: string | null): string {
  if (displayTitle) return displayTitle;
  const normalizedEmail = email?.trim().toLowerCase();
  if (normalizedEmail === 'deanrd@nec.edu.in') return 'Dean';
  if (normalizedEmail === 'ganesh@uniqshift.com') return 'Elite Squad Overview';
  return ROLE_LABELS[role] || role;
}

const ROLE_BADGE_CLASSES: Record<string, string> = {
  super_admin: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40',
  principal: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
  hod: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  faculty: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  student: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-400/30',
};

function formatTimestamp(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SuperAdminWorkspace: React.FC<SuperAdminWorkspaceProps> = ({
  adminName,
  adminEmail,
  onTriggerToast,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);

  // State per domain
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [cohorts, setCohorts] = useState<any[]>([]);
  const [isActiveColumnSupported, setIsActiveColumnSupported] = useState(false);

  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [opportunityApprovals, setOpportunityApprovals] = useState<any[]>([]);
  const [securityCapabilities, setSecurityCapabilities] = useState<any>(null);

  const [adminOpps, setAdminOpps] = useState<any[]>([]);
  const [oppSummary, setOppSummary] = useState<any>(null);

  const [notifSummary, setNotifSummary] = useState<any>(null);
  const [notifLogs, setNotifLogs] = useState<any[]>([]);

  const [systemHealth, setSystemHealth] = useState<any>(null);

  // Filters & interactive controls
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('All');
  const [userDeptFilter, setUserDeptFilter] = useState('All');
  const [userStatusFilter, setUserStatusFilter] = useState('All');
  const [selectedUserDetail, setSelectedUserDetail] = useState<any>(null);
  const [roleEditDraft, setRoleEditDraft] = useState<{ role: 'student' | 'faculty' | 'hod' | 'principal'; department: string }>({
    role: 'faculty',
    department: 'Computer Science & Engineering',
  });

  // Add Allowlist User form
  const [newApprovalEmail, setNewApprovalEmail] = useState('');
  const [newApprovalRole, setNewApprovalRole] = useState<'student' | 'faculty' | 'hod' | 'principal'>('faculty');
  const [newApprovalDept, setNewApprovalDept] = useState('');
  const [newApprovalNotes, setNewApprovalNotes] = useState('');

  // Add Cohort form
  const [newCohortName, setNewCohortName] = useState('');
  const [newCohortBatch, setNewCohortBatch] = useState('2025-2029');
  const [newCohortForum, setNewCohortForum] = useState('CSE - Core');
  const [newCohortDept, setNewCohortDept] = useState('CSE');

  // Opportunity filters
  const [oppStageFilter, setOppStageFilter] = useState('All');
  const [oppStatusFilter, setOppStatusFilter] = useState('All');
  const [oppSearch, setOppSearch] = useState('');
  const [runningDiscovery, setRunningDiscovery] = useState(false);

  // Notification filters
  const [notifChannelFilter, setNotifChannelFilter] = useState('All');
  const [notifStatusFilter, setNotifStatusFilter] = useState('All');
  const [retryingNotifId, setRetryingNotifId] = useState<string | null>(null);

  const hasAdminPermission = canPerformAction('super_admin', 'admin:user_management');

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    setBackendError(null);
    try {
      const [
        ovRes,
        usersRes,
        appRes,
        cohortRes,
        auditRes,
        oppsRes,
        notifRes,
        healthRes,
      ] = await Promise.all([
        api.adminGetOverview(),
        api.adminGetUsers(),
        api.adminGetApprovals(),
        api.adminGetCohorts(),
        api.adminGetAuditLogs(),
        api.adminGetOpportunities(),
        api.adminGetNotifications(),
        api.adminGetSystemHealth(),
      ]);

      if (!ovRes.ok) {
        setBackendError(ovRes.error || 'Super Admin backend unavailable or unauthorized.');
        setLoading(false);
        return;
      }

      setOverview(ovRes.data);
      if (usersRes.ok && usersRes.data) {
        setUsers(usersRes.data.users || []);
        setIsActiveColumnSupported(Boolean(usersRes.data.isActiveColumnSupported));
      }
      if (appRes.ok && appRes.data) setApprovals(appRes.data.approvals || []);
      if (cohortRes.ok && cohortRes.data) setCohorts(cohortRes.data.cohorts || []);
      if (auditRes.ok && auditRes.data) {
        setAuditLogs(auditRes.data.auditLogs || []);
        setOpportunityApprovals(auditRes.data.opportunityApprovals || []);
        setSecurityCapabilities(auditRes.data.securityCapabilities || null);
      }
      if (oppsRes.ok && oppsRes.data) {
        setAdminOpps(oppsRes.data.opportunities || []);
        setOppSummary(oppsRes.data.summary || null);
      }
      if (notifRes.ok && notifRes.data) {
        setNotifSummary(notifRes.data.summary || null);
        setNotifLogs(notifRes.data.logs || []);
      }
      if (healthRes.ok && healthRes.data) setSystemHealth(healthRes.data);
    } catch (err: any) {
      setBackendError(err?.message || 'Failed to load Super Admin telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  if (!hasAdminPermission) {
    return (
      <EmptyState
        icon={Lock}
        title="Super Admin Authorization Required"
        description="Your current role lacks Super Admin governance permissions."
      />
    );
  }

  const handleOpenUserDetail = async (userRow: any) => {
    if (String(userRow.id).startsWith('pending:')) {
      onTriggerToast('info', 'Pending Account', 'This user has not completed registration yet.');
      return;
    }
    const res = await api.adminGetUserDetail(userRow.id);
    if (res.ok && res.data?.user) {
      setSelectedUserDetail(res.data.user);
      setRoleEditDraft({
        role: res.data.user.role === 'super_admin' ? 'faculty' : res.data.user.role,
        department: res.data.user.department || 'Computer Science & Engineering',
      });
    } else {
      onTriggerToast('error', 'Profile Lookup Failed', res.error || 'Could not load user profile.');
    }
  };

  const handleUpdateUserRole = async () => {
    if (!selectedUserDetail) return;
    const res = await api.adminUpdateUserRole(
      selectedUserDetail.id,
      roleEditDraft.role,
      roleEditDraft.department
    );
    if (res.ok) {
      onTriggerToast(
        'success',
        'Role Updated',
        `${selectedUserDetail.full_name} set to ${getRoleDisplayLabel(
          roleEditDraft.role,
          selectedUserDetail.email
        )}.`
      );
      setSelectedUserDetail(null);
      loadAllAdminData();
    } else {
      onTriggerToast('error', 'Role Update Blocked', res.error || 'Could not update role.');
    }
  };

  const handleToggleUserStatus = async (userId: string, nextActive: boolean) => {
    const res = await api.adminSetUserStatus(userId, nextActive, 'Super Admin dashboard toggle');
    if (res.ok) {
      onTriggerToast('success', nextActive ? 'Account Activated' : 'Account Deactivated');
      loadAllAdminData();
    } else {
      onTriggerToast('error', 'Status Update Blocked', res.error || 'Operation not supported.');
    }
  };

  const handleAddApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newApprovalEmail.trim()) return;
    const res = await api.adminUpsertApproval({
      email: newApprovalEmail.trim(),
      role: newApprovalRole,
      department: newApprovalDept.trim() || undefined,
      notes: newApprovalNotes.trim() || undefined,
    });
    if (res.ok) {
      onTriggerToast(
        'success',
        'Allowlist Updated',
        `Approved ${newApprovalEmail.trim()} as ${getRoleDisplayLabel(newApprovalRole, newApprovalEmail)}.`
      );
      setNewApprovalEmail('');
      setNewApprovalDept('');
      setNewApprovalNotes('');
      loadAllAdminData();
    } else {
      onTriggerToast('error', 'Allowlist Error', res.error || 'Failed to update approved_users.');
    }
  };

  const handleRevokeApproval = async (email: string) => {
    const res = await api.adminRevokeApproval(email);
    if (res.ok) {
      onTriggerToast('info', 'Allowlist Revoked', `Removed ${email} from pending allowlist.`);
      loadAllAdminData();
    } else {
      onTriggerToast('error', 'Revoke Blocked', res.error || 'Could not revoke entry.');
    }
  };

  const handleCreateCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCohortName.trim() || !newCohortBatch.trim() || !newCohortForum.trim()) return;
    const res = await api.adminCreateCohort({
      name: newCohortName.trim(),
      batch_year: newCohortBatch.trim(),
      forum_name: newCohortForum.trim(),
      department_scope: newCohortDept.trim(),
    });
    if (res.ok) {
      onTriggerToast('success', 'Cohort Created', `${newCohortName.trim()} added.`);
      setNewCohortName('');
      loadAllAdminData();
    } else {
      onTriggerToast('error', 'Cohort Error', res.error || 'Could not create cohort.');
    }
  };

  const handleToggleCohort = async (cohortId: string, nextActive: boolean) => {
    const res = await api.adminToggleCohort(cohortId, nextActive);
    if (res.ok) {
      onTriggerToast('success', nextActive ? 'Cohort Enabled' : 'Cohort Archived');
      loadAllAdminData();
    } else {
      onTriggerToast('error', 'Cohort Update Failed', res.error);
    }
  };

  const handleTriggerDiscovery = async (sourceId?: string) => {
    setRunningDiscovery(true);
    try {
      const res = await api.adminRunDiscovery(sourceId);
      if (res.ok && res.data?.summary) {
        const s = res.data.summary;
        onTriggerToast(
          'success',
          'Discovery Sweep Completed',
          `Found ${s.totalFound} records (${s.totalCreated} new, ${s.totalUpdated} updated).`
        );
        loadAllAdminData();
      } else {
        onTriggerToast('error', 'Discovery Failed', res.error || 'Could not run discovery.');
      }
    } finally {
      setRunningDiscovery(false);
    }
  };

  const handleToggleSource = async (sourceId: string, enabled: boolean) => {
    const res = await api.adminToggleSource(sourceId, enabled);
    if (res.ok) {
      onTriggerToast('info', enabled ? 'Source Enabled' : 'Source Disabled', sourceId);
      loadAllAdminData();
    } else {
      onTriggerToast('error', 'Source Toggle Failed', res.error);
    }
  };

  const handleOppStage = async (oppId: string, nextStage: 'Verified' | 'Approved' | 'Rejected') => {
    const res = await api.updateOpportunityStage(oppId, nextStage, `Super Admin action: ${nextStage}`);
    if (res.success) {
      onTriggerToast('success', `Opportunity ${nextStage}`);
      loadAllAdminData();
    } else {
      onTriggerToast('error', 'Stage Transition Failed');
    }
  };

  const handleRetryNotification = async (id: string) => {
    setRetryingNotifId(id);
    try {
      const res = await api.adminRetryNotification(id);
      if (res.ok && res.data?.success) {
        onTriggerToast('success', 'Notification Retried', res.data.message);
      } else {
        onTriggerToast('info', 'Retry Blocked / Recorded', res.data?.message || res.error || 'Not sent.');
      }
      loadAllAdminData();
    } finally {
      setRetryingNotifId(null);
    }
  };

  // Client-side filtered views backed by live API datasets
  const filteredUsers = users.filter((u) => {
    if (userRoleFilter !== 'All' && u.role !== userRoleFilter) return false;
    if (
      userDeptFilter !== 'All' &&
      !(u.department || '').toLowerCase().includes(userDeptFilter.toLowerCase()) &&
      !(userDeptFilter === 'AI&DS' && (u.department || '').toLowerCase().includes('ai'))
    ) {
      return false;
    }
    if (userStatusFilter !== 'All' && u.account_status !== userStatusFilter) return false;
    if (userSearch.trim()) {
      const q = userSearch.trim().toLowerCase();
      return (
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.roll_no || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredOpps = adminOpps.filter((o) => {
    if (oppStageFilter !== 'All' && o.approval_status !== oppStageFilter) return false;
    if (oppStatusFilter !== 'All' && o.event_status !== oppStatusFilter) return false;
    if (oppSearch.trim()) {
      const q = oppSearch.trim().toLowerCase();
      return (
        (o.title || '').toLowerCase().includes(q) ||
        (o.company || '').toLowerCase().includes(q) ||
        (o.platform || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredNotifLogs = notifLogs.filter((n) => {
    if (notifChannelFilter !== 'All' && n.channel !== notifChannelFilter) return false;
    if (notifStatusFilter !== 'All' && n.delivery_status !== notifStatusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white/85 dark:bg-[#0E2033]/90 backdrop-blur-xl rounded-2xl p-6 border border-amber-500/25 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <BrandLogo variant="symbol" size="xs" className="h-5 w-auto" />
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#050507] text-amber-400 border border-amber-500/40 inline-flex items-center gap-1">
              <Shield className="w-3 h-3" />
              System Administration Console · Super Admin
            </span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              National Engineering College
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-display text-slate-900 dark:text-white mt-1.5">
            Platform Governance, Security &amp; Operations
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Authenticated Administrator: <strong className="text-slate-900 dark:text-white">{adminName}</strong> ({adminEmail}) · Strictly separated from Principal oversight.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadAllAdminData}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-black/60 text-white hover:bg-slate-800 border border-slate-700/70 text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh Telemetry'}</span>
          </button>
        </div>
      </div>

      {/* Backend error banner (never masked with fake numbers) */}
      {backendError && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-3">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Super Admin API Error</p>
            <p className="mt-0.5 opacity-90">{backendError}</p>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        {[
          { id: 'overview' as const, label: 'Overview', icon: BarChart3 },
          { id: 'users' as const, label: `Users & Roles (${users.length})`, icon: Users },
          { id: 'security' as const, label: `Security & Audit (${auditLogs.length})`, icon: ShieldCheck },
          { id: 'opportunities' as const, label: `Opportunities (${adminOpps.length})`, icon: Briefcase },
          { id: 'notifications' as const, label: 'Notifications', icon: Bell },
          { id: 'health' as const, label: 'System Health', icon: Activity },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-2 transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 shadow-[0_4px_14px_rgba(245,158,11,0.35)]'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && overview && (
        <div className="space-y-6">
          {/* Role Breakdown KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total Users', value: overview.users?.totalRegisteredUsers ?? 0, accent: 'text-amber-600 dark:text-amber-400' },
              { label: 'Students', value: overview.users?.roleCounts?.student ?? 0, accent: 'text-slate-900 dark:text-white' },
              { label: 'Faculty Mentors', value: overview.users?.roleCounts?.faculty ?? 0, accent: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'HODs', value: overview.users?.roleCounts?.hod ?? 0, accent: 'text-blue-600 dark:text-blue-400' },
              { label: 'Principals', value: overview.users?.roleCounts?.principal ?? 0, accent: 'text-purple-600 dark:text-purple-400' },
              { label: 'Pending Signups', value: overview.users?.pendingApprovalsCount ?? 0, accent: 'text-amber-600 dark:text-amber-400' },
            ].map((card) => (
              <div
                key={card.label}
                className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm"
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  {card.label}
                </span>
                <p className={`text-2xl font-bold font-mono mt-1 ${card.accent}`}>{card.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Coding Activity + Department Engagement */}
            <div className="lg:col-span-2 bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Verified Coding Activity &amp; Department Engagement
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Strictly aggregated from server-verified <code className="font-mono">coding_profiles</code> (<code className="font-mono">auto_verified</code>).
                  </p>
                </div>
                <div className="text-right font-mono">
                  <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
                    {overview.codingActivity?.totalVerifiedSolved ?? 0}
                  </span>
                  <span className="block text-[10px] text-slate-400">
                    Total Verified Solves ({overview.codingActivity?.verifiedCodersCount ?? 0} coders)
                  </span>
                </div>
              </div>

              {overview.codingActivity?.available ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider">
                        <th className="py-2.5 px-3">Department</th>
                        <th className="py-2.5 px-3">Students</th>
                        <th className="py-2.5 px-3">Verified Coders</th>
                        <th className="py-2.5 px-3">Verified Solves</th>
                        <th className="py-2.5 px-3">Avg / Student</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {(overview.codingActivity?.departmentBreakdown || []).map((row: any) => (
                        <tr key={row.department}>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">{row.department}</td>
                          <td className="py-2.5 px-3 font-mono">{row.studentCount}</td>
                          <td className="py-2.5 px-3 font-mono text-amber-600 dark:text-amber-400">{row.verifiedCoders}</td>
                          <td className="py-2.5 px-3 font-mono text-emerald-600 dark:text-emerald-400 font-bold">{row.totalVerifiedSolved}</td>
                          <td className="py-2.5 px-3 font-mono">{row.avgVerifiedSolved}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-rose-500">{overview.codingActivity?.error || 'Coding metrics unavailable.'}</p>
              )}
            </div>

            {/* Opportunity Pipeline & System Health Summary */}
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Opportunity Discovery Pipeline
                </h3>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 block">Pending Review</span>
                    <span className="text-lg font-bold font-mono text-amber-500">{overview.opportunities?.pendingApproval ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 block">Approved</span>
                    <span className="text-lg font-bold font-mono text-emerald-500">{overview.opportunities?.approved ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 block">Expired</span>
                    <span className="text-lg font-bold font-mono text-slate-500">{overview.opportunities?.expired ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 block">Last Run Status</span>
                    <span className="text-xs font-bold font-mono uppercase text-blue-500">{overview.opportunities?.lastRunStatus || 'none'}</span>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5 text-xs">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Live System Status
                </h3>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Supabase Connection</span>
                  <span className={`font-mono font-bold ${overview.systemHealth?.supabaseConnected ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {overview.systemHealth?.supabaseConnected
                      ? `Connected (${overview.systemHealth.supabaseLatencyMs}ms)`
                      : 'Unavailable'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Obj3 Backend</span>
                  <span className="font-mono font-bold text-emerald-500">
                    Online ({overview.systemHealth?.backendUptimeSeconds ?? 0}s uptime)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">WhatsApp Automation</span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-mono text-[10px] font-bold">
                    {overview.systemHealth?.whatsappAutomationEnabled ? 'ENABLED' : 'DISABLED (Safe Mode)'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Transparent Unavailable Metrics Disclosure */}
          <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 text-xs flex items-start gap-3">
            <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-slate-800 dark:text-slate-200">
                Metrics Not Locally Instrumented (Zero Fabricated Numbers Displayed)
              </p>
              <ul className="list-disc list-inside text-slate-500 space-y-0.5">
                {(overview.unavailableMetrics || []).map((m: any) => (
                  <li key={m.metric}>
                    <strong className="text-slate-700 dark:text-slate-300">{m.metric}:</strong> {m.reason}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USER, ALLOWLIST, COHORT & ROLE MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          {/* Directory Filter Bar */}
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by name, email, or roll no..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                >
                  <option value="All">All Roles</option>
                  <option value="student">Students</option>
                  <option value="faculty">Faculty Mentors</option>
                  <option value="hod">HODs</option>
                  <option value="principal">Principals</option>
                  <option value="super_admin">Super Admins</option>
                </select>

                <select
                  value={userDeptFilter}
                  onChange={(e) => setUserDeptFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                >
                  <option value="All">All Departments</option>
                  <option value="Computer Science">CSE</option>
                  <option value="Information Technology">IT</option>
                  <option value="AI&DS">AI&amp;DS</option>
                </select>

                <select
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                >
                  <option value="All">All Account States</option>
                  <option value="active">Active</option>
                  <option value="inactive">Deactivated</option>
                  <option value="pending_signup">Pending Signup</option>
                </select>
              </div>
            </div>

            {!isActiveColumnSupported && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Account activation/deactivation requires applying prepared migration <code className="font-mono">supabase/migrations/20261208_super_admin_governance.sql</code> (<code className="font-mono">profiles.is_active</code>). Role assignments and allowlist approvals are live.
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-3">Account</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Department / Cohort</th>
                    <th className="py-3 px-3">State</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No accounts match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-amber-500/5 transition-colors">
                        <td className="py-3 px-3">
                          <p className="font-bold text-slate-900 dark:text-white">{u.full_name}</p>
                          <p className="text-[11px] text-slate-400 font-mono">
                            {u.email} {u.roll_no ? `· ${u.roll_no}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ROLE_BADGE_CLASSES[u.role] || ROLE_BADGE_CLASSES.student}`}>
                            {getRoleDisplayLabel(u.role, u.email)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          {u.department || 'Institutional'}
                          {u.batch_year ? (
                            <span className="block text-[10px] text-slate-400 font-mono">
                              {u.batch_year} {u.forum_name ? `· ${u.forum_name}` : ''}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              u.account_status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : u.account_status === 'pending_signup'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {u.account_status === 'pending_signup'
                              ? 'Pending Signup'
                              : u.account_status === 'inactive'
                              ? 'Deactivated'
                              : 'Active'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right space-x-2">
                          {u.account_status !== 'pending_signup' && (
                            <button
                              type="button"
                              onClick={() => handleOpenUserDetail(u)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              Manage
                            </button>
                          )}
                          {isActiveColumnSupported && u.role !== 'super_admin' && u.account_status !== 'pending_signup' && (
                            <button
                              type="button"
                              onClick={() => handleToggleUserStatus(u.id, u.account_status !== 'active')}
                              className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:border-amber-500 cursor-pointer"
                            >
                              {u.account_status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pending Approvals (Allowlist) + Cohort Management */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Approved Users Allowlist */}
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Institutional Allowlist &amp; Pre-Approved Accounts
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Backed by <code className="font-mono">public.approved_users</code> with audit logging. Existing Super Admin identity is locked.
                </p>
              </div>

              <form onSubmit={handleAddApproval} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input
                  type="email"
                  required
                  value={newApprovalEmail}
                  onChange={(e) => setNewApprovalEmail(e.target.value)}
                  placeholder="Institutional email (e.g. mentor@nec.edu.in)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <select
                  value={newApprovalRole}
                  onChange={(e) => setNewApprovalRole(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  <option value="faculty">Faculty Mentor</option>
                  <option value="hod">HOD</option>
                  <option value="principal">Principal</option>
                  <option value="student">Student</option>
                </select>
                <input
                  type="text"
                  required={newApprovalRole !== 'student'}
                  value={newApprovalDept}
                  onChange={(e) => setNewApprovalDept(e.target.value)}
                  placeholder="Department (optional for students)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newApprovalNotes}
                  onChange={(e) => setNewApprovalNotes(e.target.value)}
                  placeholder="Designation or approval notes"
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Provision Allowlist Entry</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto text-xs">
                {approvals.map((a) => (
                  <div key={a.email} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white font-mono text-[11px]">{a.email}</p>
                      <p className="text-[10px] text-slate-400">
                        {getRoleDisplayLabel(a.role, a.email, a.display_title)} · {a.department || 'Institutional'} ·{' '}
                        {a.registered ? 'Registered' : 'Pending Signup'}
                      </p>
                    </div>
                    {a.role !== 'super_admin' && (
                      <HoldToConfirmButton
                        onConfirm={() => handleRevokeApproval(a.email)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        title="Hold to revoke allowlist entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </HoldToConfirmButton>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Department & Cohort Management */}
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Cohorts, Batches &amp; Forums
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manage institutional batches in <code className="font-mono">public.cohorts</code>.
                </p>
              </div>

              <form onSubmit={handleCreateCohort} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input
                  type="text"
                  required
                  value={newCohortName}
                  onChange={(e) => setNewCohortName(e.target.value)}
                  placeholder="Cohort name (e.g. NEC CSE 2026-2030)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={newCohortBatch}
                  onChange={(e) => setNewCohortBatch(e.target.value)}
                  placeholder="Batch year (e.g. 2026-2030)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={newCohortForum}
                  onChange={(e) => setNewCohortForum(e.target.value)}
                  placeholder="Forum name"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-black/60 border border-slate-700 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:border-amber-500"
                >
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  <span>Add Institutional Cohort</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto text-xs">
                {cohorts.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                      <p className="text-[10px] text-slate-400 font-mono">
                        Batch {c.batch_year} · {c.forum_name} · {c.department_scope || 'All'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCohort(c.id, !c.is_active)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                        c.is_active
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          : 'bg-slate-500/10 text-slate-500 border-slate-400/30'
                      }`}
                    >
                      {c.is_active ? 'Active' : 'Archived'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SECURITY & AUDIT LOGS */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-3">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Authentication Telemetry Scope</p>
              <p className="mt-0.5">
                {securityCapabilities?.note ||
                  'Login history, failed password attempts, and suspicious sign-in heuristics are managed directly by Supabase Auth logs and are not fabricated here.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Immutable Super Admin Audit Trail (<code className="font-mono text-xs">super_admin_audit_logs</code>)
              </h3>
              {auditLogs.length === 0 ? (
                <EmptyState
                  icon={ShieldCheck}
                  title="No Super Admin Audit Events Yet"
                  description="Role edits, allowlist changes, and cohort actions appear here automatically."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                          {log.action}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">{formatTimestamp(log.created_at)}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 font-mono text-[11px] break-all">
                        Target: {log.target_type} {log.target_id ? `(${log.target_id})` : ''} · {JSON.stringify(log.details)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Opportunity Approval &amp; Moderation Audit (<code className="font-mono text-xs">opportunity_approvals</code>)
              </h3>
              {opportunityApprovals.length === 0 ? (
                <EmptyState
                  icon={Terminal}
                  title="No Approval Decisions Logged"
                  description="Verification, approval, and rejection transitions appear here."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
                  {opportunityApprovals.map((a) => (
                    <div key={a.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {a.action}: {a.previous_status} → {a.new_status}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">{formatTimestamp(a.approved_at)}</span>
                      </div>
                      <p className="text-slate-500 text-[11px]">
                        Opp ID: <code className="font-mono">{a.opportunity_id}</code> · {a.reason || 'No note'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: OPPORTUNITY MANAGEMENT & DISCOVERY SOURCES */}
      {activeTab === 'opportunities' && (
        <div className="space-y-6">
          {/* Discovery Source Health & Manual Trigger */}
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Discovery Integrations &amp; Pipeline Health
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manual runs require Super Admin JWT authorization. Fallback results never report as live <code className="font-mono">success</code>.
                </p>
              </div>
              <button
                type="button"
                disabled={runningDiscovery}
                onClick={() => handleTriggerDiscovery()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-black text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningDiscovery ? 'animate-spin' : ''}`} />
                <span>{runningDiscovery ? 'Running Discovery...' : 'Run Discovery Sweep'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {(oppSummary?.sources || []).map((s: any) => (
                <div
                  key={s.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-slate-900 dark:text-white">{s.name}</strong>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        s.integration_status === 'Active'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : s.integration_status === 'Unsupported'
                          ? 'bg-slate-500/15 text-slate-500'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {s.integration_status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">{s.fetching_method}</p>
                  <div className="text-[10px] font-mono text-slate-400 space-y-0.5">
                    <div>Last Live Fetch: {formatTimestamp(s.last_successful_fetch)}</div>
                    <div>Last Run Status: {s.last_run_status || 'none'} · Records: {s.records_fetched}</div>
                    {s.last_error_message && (
                      <div className="text-rose-500 truncate" title={s.last_error_message}>
                        Error: {s.last_error_message}
                      </div>
                    )}
                  </div>
                  <div className="pt-2 flex items-center justify-between border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleTriggerDiscovery(s.id)}
                      disabled={runningDiscovery}
                      className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      Sync Now
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSource(s.id, !s.enabled)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                    >
                      {s.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Opportunity Pipeline Table */}
          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={oppSearch}
                  onChange={(e) => setOppSearch(e.target.value)}
                  placeholder="Filter discovered opportunities..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <select
                  value={oppStageFilter}
                  onChange={(e) => setOppStageFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700"
                >
                  <option value="All">All Approval Stages</option>
                  <option value="Fetched">Pending Verification (Fetched)</option>
                  <option value="Verified">Pending Approval (Verified)</option>
                  <option value="Approved">Approved</option>
                  <option value="Rejected">Rejected</option>
                </select>
                <select
                  value={oppStatusFilter}
                  onChange={(e) => setOppStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700"
                >
                  <option value="All">All Event States</option>
                  <option value="Upcoming">Upcoming</option>
                  <option value="Registration Open">Registration Open</option>
                  <option value="Expired">Expired</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-3">Title &amp; Platform</th>
                    <th className="py-2.5 px-3">Verification</th>
                    <th className="py-2.5 px-3">Approval</th>
                    <th className="py-2.5 px-3">Event Status</th>
                    <th className="py-2.5 px-3">Deadline</th>
                    <th className="py-2.5 px-3 text-right">Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredOpps.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 px-3">
                        <p className="font-bold text-slate-900 dark:text-white">{o.title}</p>
                        <p className="text-[10px] text-slate-400">{o.platform} · {o.company}</p>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[10px]">{o.verification_status}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                          {o.approval_status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px]">{o.event_status}</td>
                      <td className="py-2.5 px-3 font-mono text-[10px]">{formatTimestamp(o.registration_deadline)}</td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {o.approval_status === 'Fetched' && (
                          <button
                            type="button"
                            onClick={() => handleOppStage(o.id, 'Verified')}
                            className="px-2 py-1 rounded bg-blue-500/15 text-blue-600 dark:text-blue-300 text-[10px] font-bold cursor-pointer"
                          >
                            Verify
                          </button>
                        )}
                        {o.approval_status !== 'Approved' && o.event_status !== 'Expired' && (
                          <button
                            type="button"
                            onClick={() => handleOppStage(o.id, 'Approved')}
                            className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {o.approval_status !== 'Rejected' && (
                          <button
                            type="button"
                            onClick={() => handleOppStage(o.id, 'Rejected')}
                            className="px-2 py-1 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[10px] font-bold cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: NOTIFICATION MONITORING */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                WhatsApp Cloud API Automation: {notifSummary?.whatsappAutomationEnabled ? 'ENABLED' : 'STRICTLY DISABLED'}
              </p>
              <p className="mt-0.5">
                Retrying a WhatsApp record respects <code className="font-mono">WHATSAPP_AUTOMATION_ENABLED = false</code> and idempotency keys; no live external WhatsApp messages will be transmitted while disabled.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'In-App Delivered', value: notifSummary?.inAppDelivered ?? 0, color: 'text-emerald-500' },
              { label: 'WhatsApp Queued', value: notifSummary?.whatsappQueued ?? 0, color: 'text-amber-500' },
              { label: 'WhatsApp Delivered', value: notifSummary?.whatsappDelivered ?? 0, color: 'text-blue-500' },
              { label: 'WhatsApp Failed', value: notifSummary?.whatsappFailed ?? 0, color: 'text-rose-500' },
            ].map((k) => (
              <div key={k.label} className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">{k.label}</span>
                <p className={`text-2xl font-bold font-mono mt-1 ${k.color}`}>{k.value}</p>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Delivery Logs &amp; Authorized Retry Queue
              </h3>
              <div className="flex items-center gap-2 text-xs">
                <select
                  value={notifChannelFilter}
                  onChange={(e) => setNotifChannelFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700"
                >
                  <option value="All">All Channels</option>
                  <option value="in_app">In-App</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
                <select
                  value={notifStatusFilter}
                  onChange={(e) => setNotifStatusFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700"
                >
                  <option value="All">All Statuses</option>
                  <option value="failed">Failed</option>
                  <option value="delivered">Delivered</option>
                  <option value="queued">Queued</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-3">Channel &amp; Type</th>
                    <th className="py-2.5 px-3">Student ID</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Failure Reason</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredNotifLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {l.channel} · {l.notification_type}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">{l.student_id}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            l.delivery_status === 'failed'
                              ? 'bg-rose-500/15 text-rose-500'
                              : 'bg-emerald-500/15 text-emerald-500'
                          }`}
                        >
                          {l.delivery_status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-500 max-w-xs truncate" title={l.failure_reason || ''}>
                        {l.failure_reason || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {l.delivery_status === 'failed' && (
                          <button
                            type="button"
                            disabled={retryingNotifId === l.id}
                            onClick={() => handleRetryNotification(l.id)}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-bold hover:bg-amber-500 hover:text-slate-950 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {retryingNotifId === l.id ? 'Retrying...' : 'Retry'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: SYSTEM HEALTH */}
      {activeTab === 'health' && systemHealth && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-slate-400">Supabase PostgreSQL</span>
                <Database className="w-4 h-4 text-amber-500" />
              </div>
              <p className={`text-lg font-bold font-mono ${systemHealth.supabase?.connected ? 'text-emerald-500' : 'text-rose-500'}`}>
                {systemHealth.supabase?.connected ? 'Healthy' : 'Disconnected'}
              </p>
              <p className="text-slate-500">
                Latency: {systemHealth.supabase?.latencyMs ?? 'N/A'}ms · `is_active`:{' '}
                {systemHealth.supabase?.isActiveColumnSupported ? 'Present' : 'Pending SQL'} · Obj3 Sync:{' '}
                {systemHealth.postgresSync?.opportunitiesExtended && systemHealth.postgresSync?.discoveryRunsTable
                  ? 'Full Postgres Sync'
                  : systemHealth.postgresSync?.configured
                  ? 'Compatibility Mode (Pending 20261208_obj3_postgres_sync.sql)'
                  : 'Local SQLite Only'}
              </p>
              {systemHealth.supabase?.error && (
                <p className="text-rose-500">{systemHealth.supabase.error}</p>
              )}
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-slate-400">Obj3 Express Service</span>
                <Server className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-lg font-bold font-mono text-emerald-500">{systemHealth.backend?.status?.toUpperCase()}</p>
              <p className="text-slate-500">
                Uptime: {systemHealth.backend?.uptimeSeconds ?? 0}s · WhatsApp Automation:{' '}
                {systemHealth.backend?.whatsappAutomationEnabled ? 'ON' : 'OFF'}
              </p>
            </div>

            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-slate-400">Background Scheduler</span>
                <Clock className="w-4 h-4 text-blue-500" />
              </div>
              <p className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                {systemHealth.scheduler?.activeTimers ?? 0} Active Timers
              </p>
              <p className="text-slate-500">
                Last Sync: {formatTimestamp(systemHealth.scheduler?.lastDiscoveryRunAt || systemHealth.lastDiscoveryExecution)}
              </p>
              <p className="text-[11px] text-slate-500">
                10:00 PM IST Coding Cron:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {systemHealth.scheduler?.nightlyReport?.lastDispatchedDateKey
                    ? `Sent (${systemHealth.scheduler.nightlyReport.lastDispatchedDateKey})`
                    : 'Scheduled (22:00 IST)'}
                </strong>
              </p>
              <button
                type="button"
                onClick={async () => {
                  onTriggerToast('info', 'Running 10 PM Coding Report', 'Syncing coding handles and compiling faculty summary...');
                  const res = await api.adminTriggerDailyCodingReport();
                  if (res.ok && res.data?.summary) {
                    const s = res.data.summary;
                    onTriggerToast(
                      'success',
                      'Faculty Daily Report Dispatched',
                      `Refreshed ${s.profilesRefreshed} handles · Notified ${s.notificationsSent} faculty mentors (LC ${s.totals?.leetcodeSolved ?? 0}, CF ${s.totals?.codeforcesSolved ?? 0})`
                    );
                    await loadAllAdminData();
                  } else {
                    onTriggerToast('error', 'Daily Report Failed', res.error || 'Could not dispatch daily report');
                  }
                }}
                className="mt-1 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-semibold text-[11px] cursor-pointer"
              >
                Run 10 PM Faculty Report Now
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Recent Discovery Run Logs
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider">
                    <th className="py-2 px-3">Source</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Found / Created / Updated</th>
                    <th className="py-2 px-3">Completed</th>
                    <th className="py-2 px-3">Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {(systemHealth.recentRuns || []).map((r: any) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-mono font-bold">{r.source_id}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            r.status === 'success'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : r.status === 'partial'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-rose-500/15 text-rose-500'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono">
                        {r.events_found} / {r.events_created} / {r.events_updated}
                      </td>
                      <td className="py-2 px-3 font-mono text-[10px]">{formatTimestamp(r.completed_at || r.started_at)}</td>
                      <td className="py-2 px-3 text-[11px] text-rose-500 max-w-xs truncate" title={r.errors || ''}>
                        {r.errors || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* USER PROFILE & ROLE ASSIGNMENT MODAL */}
      {selectedUserDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="max-w-lg w-full bg-white dark:bg-[#0E2033] rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedUserDetail.full_name}</h3>
                <p className="text-[11px] text-slate-400 font-mono">
                  {selectedUserDetail.email} · {selectedUserDetail.roll_no || 'Staff Account'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedUserDetail.role === 'super_admin' ? (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                Existing Super Admin role and status are protected and cannot be modified from the UI.
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Assigned Role</label>
                  <select
                    value={roleEditDraft.role}
                    onChange={(e) => setRoleEditDraft((prev) => ({ ...prev, role: e.target.value as any }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700"
                  >
                    <option value="student">Student</option>
                    <option value="faculty">Faculty Mentor</option>
                    <option value="hod">Head of Department</option>
                    <option value="principal">Principal</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Department</label>
                  <input
                    type="text"
                    value={roleEditDraft.department}
                    onChange={(e) => setRoleEditDraft((prev) => ({ ...prev, department: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#07131F] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleUpdateUserRole}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold cursor-pointer"
                >
                  Save Role Assignment (Audit Logged)
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

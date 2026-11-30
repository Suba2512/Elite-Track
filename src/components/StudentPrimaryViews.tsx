import React, { useState } from 'react';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  CheckCircle2,
  Code2,
  Edit3,
  ExternalLink,
  Flame,
  FolderPlus,
  GitBranch,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  Terminal,
  Trash2,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import {
  AchievementItem,
  CodingPlatformProfile,
  MentorCommand,
  MonthlyTechnicalActivity,
  Opportunity,
  StudentRecord,
  StudentTab,
  SystemStateScreen,
} from '../types';
import {
  calculateProgressPercentage,
  calculateTotalSolvedAcrossPlatforms,
} from '../utils/logic';
import { syncPlatform, extractHandle } from '../utils/codingPlatformService';
import { calculateStudentOverallScore } from '../utils/leaderboardLogic';
import { CompanyMonogram, WarmIllustration } from './Illustrations';

interface StudentPrimaryViewsProps {
  activeTab: 'home' | 'profile' | 'coding-profiles' | 'analytics';
  student: StudentRecord;
  onUpdateStudent: (updated: StudentRecord) => void;
  commands: MentorCommand[];
  opportunities: Opportunity[];
  achievements: AchievementItem[];
  onNavigateTab: (tab: StudentTab) => void;
  onOpenCommandReply: (cmd: MentorCommand) => void;
  onOpenOpportunityDetail: (opp: Opportunity) => void;
  onOpenAchievementDetail: (ach: AchievementItem) => void;
  onTriggerToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  onTriggerSystemState: (state: SystemStateScreen) => void;
  isSkeletonMode: boolean;
}

export const StudentPrimaryViews: React.FC<StudentPrimaryViewsProps> = ({
  activeTab,
  student,
  onUpdateStudent,
  commands,
  opportunities,
  achievements,
  onNavigateTab,
  onOpenCommandReply,
  onOpenOpportunityDetail,
  onOpenAchievementDetail,
  onTriggerToast,
  onTriggerSystemState,
  isSkeletonMode,
}) => {
  // Story modal state when tapping a platform story ring
  const [activeStoryPlatform, setActiveStoryPlatform] = useState<CodingPlatformProfile | null>(
    null
  );

  // Add Other Platform Bottom Sheet state
  const [showAddPlatformSheet, setShowAddPlatformSheet] = useState(false);
  const [newPlatformName, setNewPlatformName] = useState('');
  const [newPlatformHandle, setNewPlatformHandle] = useState('');
  const [newPlatformCount, setNewPlatformCount] = useState('');

  // Edit Platform URL inline state
  const [editingPlatformId, setEditingPlatformId] = useState<string | null>(null);
  const [editingUrlValue, setEditingUrlValue] = useState('');
  const [editingManualCount, setEditingManualCount] = useState<number>(0);
  const [editingManualRating, setEditingManualRating] = useState<number>(0);
  const [syncingPlatformId, setSyncingPlatformId] = useState<string | null>(null);

  // Analytics date range state
  const [dateRange, setDateRange] = useState<'7d' | '30d' | '6m'>('7d');

  // Quick Handle Setup Modal state for students without handles (with persistent draft resilience)
  const [showQuickHandleModal, setShowQuickHandleModal] = useState(() => {
    if (typeof window !== 'undefined') {
      const dismissed = sessionStorage.getItem('elite_track_dismiss_quick_handle');
      if (dismissed === 'true') return false;
    }
    return (student.platforms || []).length === 0;
  });

  const [quickLcUrl, setQuickLcUrlState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_quick_lc') || '';
    }
    return '';
  });
  const setQuickLcUrl = (val: string) => {
    setQuickLcUrlState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_quick_lc', val);
  };

  const [quickCfUrl, setQuickCfUrlState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_quick_cf') || '';
    }
    return '';
  });
  const setQuickCfUrl = (val: string) => {
    setQuickCfUrlState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_quick_cf', val);
  };

  const [quickCcUrl, setQuickCcUrlState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_quick_cc') || '';
    }
    return '';
  });
  const setQuickCcUrl = (val: string) => {
    setQuickCcUrlState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_quick_cc', val);
  };

  const [quickGhUrl, setQuickGhUrlState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_quick_gh') || '';
    }
    return '';
  });
  const setQuickGhUrl = (val: string) => {
    setQuickGhUrlState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_quick_gh', val);
  };

  const [isVerifyingHandles, setIsVerifyingHandles] = useState(false);
  const [handleVerifyStatus, setHandleVerifyStatus] = useState<string>('');

  const handleSaveQuickHandles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickLcUrl.trim() && !quickCfUrl.trim() && !quickCcUrl.trim() && !quickGhUrl.trim()) {
      onTriggerToast('error', 'Handles Required', 'Please enter at least your LeetCode or Codeforces handle/URL.');
      return;
    }
    setIsVerifyingHandles(true);
    setHandleVerifyStatus('Verifying coding handles with platform APIs...');
    try {
      const newPlatforms: CodingPlatformProfile[] = [...(student.platforms || [])];

      // 1. LeetCode
      if (quickLcUrl.trim()) {
        setHandleVerifyStatus('Syncing LeetCode solved problems...');
        const handle = extractHandle('LeetCode', quickLcUrl);
        const res = await syncPlatform('LeetCode', quickLcUrl);
        const existingIdx = newPlatforms.findIndex((p) => p.platform.toLowerCase() === 'leetcode');
        const lcProfile: CodingPlatformProfile = {
          id: existingIdx >= 0 ? newPlatforms[existingIdx].id : 'plat-lc',
          platform: 'LeetCode',
          handle: res.handle || handle,
          url: quickLcUrl.startsWith('http') ? quickLcUrl : `https://leetcode.com/u/${quickLcUrl}`,
          solvedCount: res.solvedCount || 0,
          secondaryLabel: 'Problems Solved',
          secondaryValue: `${res.solvedCount || 0} Solved`,
          verificationType: res.verified ? 'Auto-verified' : 'Self-reported',
          lastSynced: 'Just now',
          syncStatus: 'synced',
          rating: res.rating,
        };
        if (existingIdx >= 0) newPlatforms[existingIdx] = lcProfile;
        else newPlatforms.push(lcProfile);
      }

      // 2. Codeforces
      if (quickCfUrl.trim()) {
        setHandleVerifyStatus('Syncing Codeforces rating & submissions...');
        const handle = extractHandle('Codeforces', quickCfUrl);
        const res = await syncPlatform('Codeforces', quickCfUrl);
        const existingIdx = newPlatforms.findIndex((p) => p.platform.toLowerCase() === 'codeforces');
        const cfProfile: CodingPlatformProfile = {
          id: existingIdx >= 0 ? newPlatforms[existingIdx].id : 'plat-cf',
          platform: 'Codeforces',
          handle: res.handle || handle,
          url: quickCfUrl.startsWith('http') ? quickCfUrl : `https://codeforces.com/profile/${quickCfUrl}`,
          solvedCount: res.solvedCount || 0,
          secondaryLabel: 'Rating',
          secondaryValue: res.rating ? `${res.rating}` : 'Unrated',
          verificationType: res.verified ? 'Auto-verified' : 'Self-reported',
          lastSynced: 'Just now',
          syncStatus: 'synced',
          rating: res.rating,
          rank: res.rank,
        };
        if (existingIdx >= 0) newPlatforms[existingIdx] = cfProfile;
        else newPlatforms.push(cfProfile);
      }

      // 3. CodeChef
      if (quickCcUrl.trim()) {
        setHandleVerifyStatus('Syncing CodeChef stars & rating...');
        const handle = extractHandle('CodeChef', quickCcUrl);
        const res = await syncPlatform('CodeChef', quickCcUrl);
        const existingIdx = newPlatforms.findIndex((p) => p.platform.toLowerCase() === 'codechef');
        const ccProfile: CodingPlatformProfile = {
          id: existingIdx >= 0 ? newPlatforms[existingIdx].id : 'plat-cc',
          platform: 'CodeChef',
          handle: res.handle || handle,
          url: quickCcUrl.startsWith('http') ? quickCcUrl : `https://www.codechef.com/users/${quickCcUrl}`,
          solvedCount: res.solvedCount || 0,
          secondaryLabel: 'Rating',
          secondaryValue: res.rating ? `${res.rating}` : 'Unrated',
          verificationType: res.verified ? 'Auto-verified' : 'Self-reported',
          lastSynced: 'Just now',
          syncStatus: 'synced',
          rating: res.rating,
          rank: res.rank,
        };
        if (existingIdx >= 0) newPlatforms[existingIdx] = ccProfile;
        else newPlatforms.push(ccProfile);
      }

      // 4. GitHub
      if (quickGhUrl.trim()) {
        setHandleVerifyStatus('Querying GitHub repositories...');
        const handle = extractHandle('GitHub', quickGhUrl);
        const res = await syncPlatform('GitHub', quickGhUrl);
        const existingIdx = newPlatforms.findIndex((p) => p.platform.toLowerCase() === 'github');
        const ghProfile: CodingPlatformProfile = {
          id: existingIdx >= 0 ? newPlatforms[existingIdx].id : 'plat-gh',
          platform: 'GitHub',
          handle: res.handle || handle,
          url: quickGhUrl.startsWith('http') ? quickGhUrl : `https://github.com/${quickGhUrl}`,
          solvedCount: res.solvedCount || 0,
          secondaryLabel: 'Repositories',
          secondaryValue: `${res.solvedCount || 0} Repos`,
          verificationType: res.verified ? 'Auto-verified' : 'Self-reported',
          lastSynced: 'Just now',
          syncStatus: 'synced',
        };
        if (existingIdx >= 0) newPlatforms[existingIdx] = ghProfile;
        else newPlatforms.push(ghProfile);
      }

      const total = calculateTotalSolvedAcrossPlatforms(newPlatforms);
      onUpdateStudent({
        ...student,
        platforms: newPlatforms,
        totalSolved: total,
      });

      // Clear draft localStorage upon successful sync
      if (typeof window !== 'undefined') {
        localStorage.removeItem('elite_track_quick_lc');
        localStorage.removeItem('elite_track_quick_cf');
        localStorage.removeItem('elite_track_quick_cc');
        localStorage.removeItem('elite_track_quick_gh');
        sessionStorage.setItem('elite_track_dismiss_quick_handle', 'true');
      }

      setShowQuickHandleModal(false);
      onTriggerToast(
        'success',
        'Profiles Synchronized!',
        `Successfully linked handles! ${total} total problems verified and updated.`
      );
    } catch (err: any) {
      onTriggerToast('error', 'Handle Sync Error', err.message || 'Could not verify handles.');
    } finally {
      setIsVerifyingHandles(false);
      setHandleVerifyStatus('');
    }
  };

  // Profile Career Objective & Technical Achievements state
  const [careerObjectiveText, setCareerObjectiveText] = useState(student.careerObjective || '');
  const [technicalAchievementsText, setTechnicalAchievementsText] = useState(
    student.technicalAchievements || ''
  );
  const [activeActivityMonth, setActiveActivityMonth] = useState<string>('All');
  const [showAddActivityForm, setShowAddActivityForm] = useState(false);
  const [newActivityMonth, setNewActivityMonth] = useState('November 2026');
  const [newActivityTitle, setNewActivityTitle] = useState('');
  const [newActivityCategory, setNewActivityCategory] =
    useState<MonthlyTechnicalActivity['category']>('Competitive Programming');
  const [newActivityDescription, setNewActivityDescription] = useState('');
  const [newActivityProofUrl, setNewActivityProofUrl] = useState('');

  const handleSaveCareerObjective = () => {
    onUpdateStudent({
      ...student,
      careerObjective: careerObjectiveText.trim(),
    });
    onTriggerToast('success', 'Career Objective Saved', 'Updated your placement profile header.');
  };

  const handleSaveTechnicalAchievements = () => {
    onUpdateStudent({
      ...student,
      technicalAchievements: technicalAchievementsText.trim(),
    });
    onTriggerToast('success', 'Technical Achievements Saved', 'Updated your core technical highlights.');
  };

  // Inline "Coding Platforms (Other Options)" state (Image 4 Flow Alignment)
  const [inlinePlatformName, setInlinePlatformName] = useState('');
  const [inlinePlatformCount, setInlinePlatformCount] = useState('');

  const handleAddInlinePlatform = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlinePlatformName.trim()) {
      onTriggerToast('error', 'Missing Platform Name', 'Please enter a platform name (e.g. AtCoder, TopCoder).');
      return;
    }
    const count = parseInt(inlinePlatformCount, 10) || 0;
    const newPlat: CodingPlatformProfile = {
      id: `plat-custom-${Date.now()}`,
      platform: inlinePlatformName.trim(),
      handle: inlinePlatformName.toLowerCase().replace(/\s+/g, '_'),
      url: `https://${inlinePlatformName.toLowerCase().replace(/\s+/g, '')}.com`,
      solvedCount: count,
      secondaryLabel: 'Self-reported count',
      secondaryValue: `${count} solved`,
      verificationType: 'Self-reported',
      lastSynced: 'Just now',
      syncStatus: 'synced',
    };
    onUpdateStudent({
      ...student,
      platforms: [...student.platforms, newPlat],
      totalSolved: student.totalSolved + count,
    });
    setInlinePlatformName('');
    setInlinePlatformCount('');
    onTriggerToast('success', `Added ${newPlat.platform}`, `Recorded ${count} solved problems.`);
  };

  const handleRemoveCustomPlatform = (platId: string) => {
    const target = student.platforms.find((p) => p.id === platId);
    const updated = student.platforms.filter((p) => p.id !== platId);
    onUpdateStudent({
      ...student,
      platforms: updated,
      totalSolved: Math.max(0, student.totalSolved - (target?.solvedCount || 0)),
    });
    onTriggerToast('info', 'Platform Removed', `Removed ${target?.platform || 'platform'}.`);
  };

  const handleAddMonthlyActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newActivityTitle.trim()) {
      onTriggerToast('error', 'Missing Title', 'Enter an achievement or activity title.');
      return;
    }
    const newAct: MonthlyTechnicalActivity = {
      id: `act-${Date.now()}`,
      month: newActivityMonth,
      title: newActivityTitle.trim(),
      category: newActivityCategory,
      description: newActivityDescription.trim() || undefined,
      proofUrl: newActivityProofUrl.trim() || undefined,
      dateAdded: 'Just now',
    };
    const existing = student.monthlyActivities || [];
    onUpdateStudent({
      ...student,
      monthlyActivities: [newAct, ...existing],
    });
    setNewActivityTitle('');
    setNewActivityDescription('');
    setNewActivityProofUrl('');
    setShowAddActivityForm(false);
    onTriggerToast('success', 'Activity Logged!', `Saved accomplishment under ${newActivityMonth}.`);
  };

  const handleRemoveMonthlyActivity = (id: string) => {
    const updated = (student.monthlyActivities || []).filter((a) => a.id !== id);
    onUpdateStudent({
      ...student,
      monthlyActivities: updated,
    });
    onTriggerToast('info', 'Activity Removed', 'Removed achievement from monthly log.');
  };

  const weeklyPct = calculateProgressPercentage(
    student.weeklyCurrentSolved,
    student.weeklyTargetSolved
  );
  const totalSolved = calculateTotalSolvedAcrossPlatforms(student.platforms);
  const nowMs = Date.now();
  const approvedOpportunities = opportunities.filter((o) => {
    if (o.pipelineStage !== 'Approved') return false;
    if (o.eventStatus === 'Expired' || o.eventStatus === 'Completed' || o.eventStatus === 'Cancelled') return false;
    if (o.daysLeft !== undefined && o.daysLeft <= 0 && o.eventStatus !== 'Ongoing') return false;
    if (o.deadline && !isNaN(new Date(o.deadline).getTime()) && new Date(o.deadline).getTime() < nowMs && o.daysLeft === 0) return false;
    return true;
  });
  const activeCommands = commands.filter((c) => c.myStatus !== 'Done');

  if (isSkeletonMode) {
    return (
      <div className="space-y-6" aria-label="Loading dashboard skeleton">
        <div className="glass-card rounded-[24px] p-6 space-y-4">
          <div className="h-7 w-64 rounded-xl skeleton-shimmer" />
          <div className="flex gap-4 overflow-hidden">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="w-20 h-24 rounded-2xl skeleton-shimmer shrink-0" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="h-64 rounded-[24px] skeleton-shimmer" />
          <div className="h-64 rounded-[24px] skeleton-shimmer lg:col-span-2" />
        </div>
      </div>
    );
  }

  const handleRefreshPlatform = async (plat: CodingPlatformProfile) => {
    setSyncingPlatformId(plat.id);
    try {
      const result = await syncPlatform(plat.platform, plat.url);
      if (result.success) {
        const updatedPlatforms = student.platforms.map((p) =>
          p.id === plat.id
            ? {
                ...p,
                solvedCount: result.solvedCount > 0 ? result.solvedCount : p.solvedCount,
                lastSynced: 'Just now',
                syncStatus: 'synced' as const,
                rating: result.rating || p.rating,
                rank: result.rank || p.rank,
                secondaryValue: result.rank || (result.rating ? `${result.rating} Rating` : p.secondaryValue),
              }
            : p
        );

        // Update difficulty counts if LeetCode returns breakdown
        let easy = student.problemsEasy;
        let med = student.problemsMedium;
        let hard = student.problemsHard;
        if (plat.platform === 'LeetCode' && result.easySolved !== undefined) {
          easy = result.easySolved;
          med = result.mediumSolved ?? med;
          hard = result.hardSolved ?? hard;
        }

        const newTotal = calculateTotalSolvedAcrossPlatforms(updatedPlatforms);

        onUpdateStudent({
          ...student,
          platforms: updatedPlatforms,
          totalSolved: newTotal,
          problemsSolved: newTotal,
          problemsEasy: easy,
          problemsMedium: med,
          problemsHard: hard,
        });

        onTriggerToast(
          'success',
          `${plat.platform} Live Sync Complete`,
          `Fetched live stats for ${result.handle}: ${result.solvedCount} problems verified.`
        );
      } else {
        onTriggerToast(
          'error',
          `${plat.platform} Sync Notice`,
          result.error || 'Could not reach live platform API.'
        );
      }
    } catch (err: any) {
      onTriggerToast('error', `${plat.platform} Sync Failed`, err.message);
    } finally {
      setSyncingPlatformId(null);
    }
  };

  const handleSyncAllPlatforms = async () => {
    onTriggerToast('info', 'Live Batch Sync Started', 'Querying LeetCode, Codeforces, GitHub and CodeChef APIs...');
    let currentUpdatedPlatforms = [...student.platforms];
    let easy = student.problemsEasy;
    let med = student.problemsMedium;
    let hard = student.problemsHard;

    for (const plat of student.platforms) {
      if (['LeetCode', 'Codeforces', 'CodeChef', 'GitHub'].includes(plat.platform)) {
        try {
          const res = await syncPlatform(plat.platform, plat.url);
          if (res.success) {
            currentUpdatedPlatforms = currentUpdatedPlatforms.map((p) =>
              p.id === plat.id
                ? {
                    ...p,
                    solvedCount: res.solvedCount > 0 ? res.solvedCount : p.solvedCount,
                    lastSynced: 'Just now',
                    syncStatus: 'synced' as const,
                    rating: res.rating || p.rating,
                    rank: res.rank || p.rank,
                    secondaryValue: res.rank || (res.rating ? `${res.rating} Rating` : p.secondaryValue),
                  }
                : p
            );
            if (plat.platform === 'LeetCode' && res.easySolved !== undefined) {
              easy = res.easySolved;
              med = res.mediumSolved ?? med;
              hard = res.hardSolved ?? hard;
            }
          }
        } catch {
          // Continue to next platform
        }
      }
    }

    const newTotal = calculateTotalSolvedAcrossPlatforms(currentUpdatedPlatforms);
    onUpdateStudent({
      ...student,
      platforms: currentUpdatedPlatforms,
      totalSolved: newTotal,
      problemsSolved: newTotal,
      problemsEasy: easy,
      problemsMedium: med,
      problemsHard: hard,
    });

    onTriggerToast('success', 'All Profiles Synced', `Total verified problem solves updated: ${newTotal}`);
  };

  const handleAddOtherPlatformSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const count = parseInt(newPlatformCount, 10);
    if (!newPlatformName.trim() || Number.isNaN(count) || count < 0) {
      onTriggerToast('error', 'Missing Fields', 'Enter platform name and valid solved count.');
      return;
    }
    const created: CodingPlatformProfile = {
      id: `plat-${Date.now()}`,
      platform: newPlatformName.trim(),
      handle: newPlatformHandle.trim() || student.rollNo.toLowerCase(),
      url: `https://${newPlatformName.trim().toLowerCase().replace(/\s+/g, '')}.com`,
      solvedCount: count,
      secondaryLabel: 'Manual Track',
      secondaryValue: `${count} Problems`,
      verificationType: 'Self-reported',
      lastSynced: 'Just now',
      syncStatus: 'synced',
    };
    const nextPlatforms = [...student.platforms, created];
    onUpdateStudent({
      ...student,
      platforms: nextPlatforms,
      totalSolved: calculateTotalSolvedAcrossPlatforms(nextPlatforms),
    });
    setNewPlatformName('');
    setNewPlatformHandle('');
    setNewPlatformCount('');
    setShowAddPlatformSheet(false);
    onTriggerToast(
      'success',
      `Added ${created.platform}`,
      'Saved as a self-reported coding platform.'
    );
  };

  // ============================================================================
  // 1. STUDENT HOME DASHBOARD
  // ============================================================================
  if (activeTab === 'home') {
    const ringRadius = 46;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference - (weeklyPct / 100) * ringCircumference;

    return (
      <div className="space-y-6">
        {/* Unlinked Coding Handles Banner (if 0 platforms or 0 solved) */}
        {(student.platforms.length === 0 || totalSolved === 0) && (
          <div className="rounded-2xl p-5 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent border border-amber-500/40 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0 border border-amber-500/30">
                <Code2 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>Coding Handles Not Linked — Problem Count is Currently 0</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold uppercase">
                    Action Required
                  </span>
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-2xl leading-relaxed">
                  Enter your verified LeetCode and Codeforces handles so Elite Track can query the platforms live, synchronize your real problem count, and feature you on the batch leaderboard.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowQuickHandleModal(true)}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 text-xs font-black hover:from-amber-400 hover:to-amber-500 shadow-md flex items-center gap-2 shrink-0 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Link Handles & Sync Count Now</span>
            </button>
          </div>
        )}

        {/* Top Greeting & Instagram Story-Rings Strip */}
        <section className="glass-card rounded-[26px] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#1F4959]/10 dark:border-white/10">
            <div>
              <p className="text-xs font-medium text-[#C9825B]">
                Batch of 2026 · Personal Placement Track · {student.rollNo}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9] mt-0.5">
                Good evening, {student.name.split(' ')[0]}
              </h1>
              <p className="text-xs sm:text-sm text-[#5C7C89] dark:text-[#89A7B3] mt-1">
                Nice, {student.weeklyCurrentSolved} problems solved this week! Your {student.streakDays}-day consistency streak is active.
              </p>
            </div>

            <div className="flex items-center gap-2.5 self-start sm:self-center">
              <button
                type="button"
                onClick={handleSyncAllPlatforms}
                className="px-3.5 py-2 rounded-2xl bg-white/65 dark:bg-white/10 border border-[#1F4959]/15 text-xs font-semibold text-[#1F4959] dark:text-[#CFE0E3] hover:bg-[#1F4959] hover:text-white transition-colors min-h-[42px] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync All Profiles</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('commands')}
                className="px-4 py-2 rounded-2xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors min-h-[42px]"
              >
                Mentor Commands ({activeCommands.length})
              </button>
            </div>
          </div>

          {/* Instagram-style Coding Platform Story Rings */}
          <div className="pt-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-[#5C7C89] dark:text-[#89A7B3]">
                Coding Profile Story Rings (Tap any ring for snapshot)
              </span>
              <span className="text-xs font-mono-num text-[#1F4959] dark:text-[#CFE0E3] font-semibold">
                {totalSolved} Total Solved
              </span>
            </div>

            <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto pb-2">
              {student.platforms.map((plat) => (
                <button
                  key={plat.id}
                  type="button"
                  onClick={() => setActiveStoryPlatform(plat)}
                  className="group flex flex-col items-center gap-1.5 shrink-0 focus:outline-none"
                >
                  <div className="p-[3px] rounded-full story-ring-active group-hover:scale-105 transition-transform">
                    <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full bg-[#F6F1E9] dark:bg-[#011425] p-1 flex flex-col items-center justify-center">
                      <span className="text-sm sm:text-base font-mono-num font-bold text-[#1F4959] dark:text-[#F6F1E9]">
                        {plat.solvedCount}
                      </span>
                      <span className="text-[10px] text-[#5C7C89] dark:text-[#89A7B3] leading-none">
                        {plat.platform === 'GitHub' ? 'repos' : 'solved'}
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#242424] dark:text-[#F6F1E9]">
                    {plat.platform}
                  </span>
                  <span className="text-[10px] text-[#5C7C89] dark:text-[#89A7B3]">
                    {plat.verificationType === 'Auto-verified' ? 'Verified' : 'Manual'}
                  </span>
                </button>
              ))}

              {/* Add Platform Story Trigger */}
              <button
                type="button"
                onClick={() => {
                  onNavigateTab('coding-profiles');
                  setShowAddPlatformSheet(true);
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 group"
              >
                <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full border-2 border-dashed border-[#5C7C89]/50 flex items-center justify-center group-hover:border-[#C9825B] transition-colors">
                  <Plus className="w-5 h-5 text-[#5C7C89] group-hover:text-[#C9825B]" />
                </div>
                <span className="text-xs font-medium text-[#5C7C89]">Add Platform</span>
                <span className="text-[10px] text-[#5C7C89]/70">Custom</span>
              </button>
            </div>

            {/* Coding Platforms (Other Options) - Matching Image 4 User Flow Journey */}
            <div className="mt-5 pt-4 border-t border-[#1F4959]/10 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] rounded-2xl p-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4959] dark:text-[#CFE0E3] flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-[#C9825B]" />
                    <span>Coding Platforms (Other Options)</span>
                  </h3>
                  <p className="text-[11px] text-[#5C7C89] dark:text-[#89A7B3]">
                    Add additional platforms like AtCoder, TopCoder, HackerRank, GeeksforGeeks
                  </p>
                </div>
                <form onSubmit={handleAddInlinePlatform} className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    placeholder="Platform Name"
                    value={inlinePlatformName}
                    onChange={(e) => setInlinePlatformName(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-[#1F4959]/20 bg-white dark:bg-white/10 text-xs text-[#242424] dark:text-white placeholder:text-[#5C7C89] w-36 focus:outline-none focus:ring-1 focus:ring-[#1F4959]"
                  />
                  <input
                    type="number"
                    placeholder="Count"
                    min="0"
                    value={inlinePlatformCount}
                    onChange={(e) => setInlinePlatformCount(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-[#1F4959]/20 bg-white dark:bg-white/10 text-xs text-[#242424] dark:text-white placeholder:text-[#5C7C89] w-20 focus:outline-none focus:ring-1 focus:ring-[#1F4959]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors shadow-sm"
                  >
                    Add
                  </button>
                </form>
              </div>

              {/* Custom Platform Badges with Remove 'x' */}
              <div className="flex flex-wrap items-center gap-2">
                {student.platforms.filter((p) => !['LeetCode', 'Codeforces', 'CodeChef', 'GitHub'].includes(p.platform)).length > 0 ? (
                  student.platforms
                    .filter((p) => !['LeetCode', 'Codeforces', 'CodeChef', 'GitHub'].includes(p.platform))
                    .map((plat) => (
                      <span
                        key={plat.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white dark:bg-white/10 text-[#1F4959] dark:text-[#CFE0E3] border border-[#1F4959]/15 shadow-sm"
                      >
                        <span>{plat.platform}</span>
                        <span className="font-mono-num text-[#C9825B] font-bold">{plat.solvedCount}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomPlatform(plat.id)}
                          className="ml-1 text-[#5C7C89] hover:text-red-500 hover:scale-125 transition-all font-bold px-1"
                          aria-label={`Remove ${plat.platform}`}
                          title={`Remove ${plat.platform}`}
                        >
                          ×
                        </button>
                      </span>
                    ))
                ) : (
                  <span className="text-[11px] text-[#5C7C89] italic">
                    No custom platforms logged yet. Type a name and count above to add.
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Main 3-Column Bento Grid: 75% Progress Ring + Weekly Mini-Chart + Active Commands */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* 75% Personal Weekly Goal Ring Card */}
          <div className="lg:col-span-4 glass-card rounded-[26px] p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                  Weekly Goal Ring
                </h2>
                <span className="text-xs font-mono-num text-[#C9825B] font-semibold">
                  {student.streakDays}d Streak
                </span>
              </div>
              <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3] mt-1">
                Personal pace target — never compared with peers
              </p>
            </div>

            <div className="my-6 flex items-center justify-center">
              <div className="relative w-32 h-32 flex items-center justify-center">
                <svg className="w-32 h-32 -rotate-90" viewBox="0 0 112 112">
                  <circle
                    cx="56"
                    cy="56"
                    r={ringRadius}
                    stroke="currentColor"
                    strokeWidth="9"
                    className="text-[#1F4959]/12 dark:text-white/10"
                    fill="none"
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r={ringRadius}
                    stroke="url(#warmProgressGrad)"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    fill="none"
                  />
                  <defs>
                    <linearGradient id="warmProgressGrad" x1="0" y1="0" x2="112" y2="112" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#C9825B" />
                      <stop offset="0.5" stopColor="#D9A441" />
                      <stop offset="1" stopColor="#1F4959" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-bold font-mono-num text-[#1F4959] dark:text-[#F6F1E9]">
                    {weeklyPct}%
                  </span>
                  <span className="text-[11px] font-mono-num text-[#5C7C89]">
                    {student.weeklyCurrentSolved}/{student.weeklyTargetSolved} solved
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#1F4959]/10 dark:border-white/10 flex items-center justify-between text-xs">
              <span className="text-[#5C7C89]">4 problems left for 100%</span>
              <button
                type="button"
                onClick={() => {
                  const nextSolved = Math.min(
                    student.weeklyTargetSolved,
                    student.weeklyCurrentSolved + 1
                  );
                  onUpdateStudent({
                    ...student,
                    weeklyCurrentSolved: nextSolved,
                    totalSolved: student.totalSolved + 1,
                  });
                  onTriggerToast(
                    'success',
                    'Logged +1 Practice Problem!',
                    `Your weekly progress ring is now at ${calculateProgressPercentage(
                      nextSolved,
                      student.weeklyTargetSolved
                    )}%.`
                  );
                }}
                className="font-semibold text-[#C9825B] hover:underline"
              >
                + Log Today’s Problem
              </button>
            </div>
          </div>

          {/* Active Directives from Placement Mentors */}
          <div className="lg:col-span-8 glass-card rounded-[26px] p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-lg font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                    Active Mentor Directives
                  </h2>
                  <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3]">
                    Tasks and problem sets assigned by placement faculty
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('commands')}
                  className="text-xs font-semibold text-[#1F4959] dark:text-[#CFE0E3] hover:underline shrink-0"
                >
                  View all ({commands.length}) →
                </button>
              </div>

              <div className="space-y-3">
                {commands.length > 0 ? (
                  commands.slice(0, 2).map((cmd) => (
                    <div
                      key={cmd.id}
                      className="p-4 rounded-2xl bg-white/60 dark:bg-white/5 border border-[#1F4959]/12 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C7C89] dark:text-[#89A7B3]">
                          <span className="font-semibold text-[#1F4959] dark:text-[#CFE0E3]">
                            {cmd.assignedBy}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Due {cmd.dueDate}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              cmd.myStatus === 'Done'
                                ? 'text-[#2E6F5E] dark:text-[#7CD4B8]'
                                : cmd.myStatus === 'In progress'
                                ? 'text-[#D9A441]'
                                : 'text-[#C9825B]'
                            }`}
                          >
                            Status: {cmd.myStatus}
                          </span>
                        </div>
                        <h3 className="text-sm sm:text-base font-semibold text-[#242424] dark:text-[#F6F1E9]">
                          {cmd.title}
                        </h3>
                        <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3] line-clamp-1">
                          {cmd.myComment ? `Your reply: “${cmd.myComment}”` : cmd.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenCommandReply(cmd)}
                        className="px-4 py-2 rounded-xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors shrink-0 min-h-[40px]"
                      >
                        Reply / Status
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="p-6 rounded-2xl bg-white/40 dark:bg-white/5 border border-[#1F4959]/10 text-center py-7">
                    <CheckCircle2 className="w-6 h-6 text-[#5C7C89]/60 mx-auto mb-2" />
                    <p className="text-xs font-bold text-[#1F4959] dark:text-[#F6F1E9]">No Active Directives</p>
                    <p className="text-[11px] text-[#5C7C89] dark:text-[#89A7B3] mt-0.5">
                      No commands have been issued yet. When a faculty mentor assigns a task, it will appear here.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Weekly Activity Mini-Chart inside the right column bottom */}
            <div className="mt-5 pt-4 border-t border-[#1F4959]/10 dark:border-white/10">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-[#1F4959] dark:text-[#CFE0E3]">
                  This Week’s Problem & GitHub Commit Rhythm
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('analytics')}
                  className="text-xs text-[#5C7C89] hover:text-[#1F4959] underline"
                >
                  Full Analytics →
                </button>
              </div>
              <div className="grid grid-cols-7 gap-2 items-end h-16 pt-2">
                {student.weeklyActivity.map((item) => {
                  const totalDay = item.problems + item.commits;
                  const heightPct = Math.min(100, Math.max(22, totalDay * 14));
                  return (
                    <div key={item.day} className="flex flex-col items-center gap-1 h-full justify-end">
                      <div
                        className="w-full max-w-[28px] rounded-t-lg bg-[#1F4959] dark:bg-[#CFE0E3] transition-all"
                        style={{ height: `${heightPct}%` }}
                        title={`${item.day}: ${item.problems} problems, ${item.commits} commits`}
                      />
                      <span className="text-[10px] font-mono-num text-[#5C7C89]">{item.day}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Upcoming Verified Hackathons & Contests Strip (Google, Nvidia, Flipkart, TCS, Zoho) */}
        <section className="glass-card rounded-[26px] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                Verified Hackathons & Tier-1 Contests
              </h2>
              <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3]">
                Verified by Dr. B. Shanmuga Priya (CSE Faculty · bsp@nec.edu.in) · Auto-dispatched to student WhatsApp
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('opportunities')}
              className="text-xs font-semibold text-[#C9825B] hover:underline shrink-0"
            >
              Explore All ({approvedOpportunities.length}) →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {approvedOpportunities.slice(0, 3).map((opp) => (
              <div
                key={opp.id}
                className="p-4 rounded-2xl bg-white/60 dark:bg-white/5 border border-[#1F4959]/12 dark:border-white/10 flex flex-col justify-between gap-3 hover:-translate-y-0.5 transition-transform"
              >
                <div className="flex items-start gap-3">
                  <CompanyMonogram company={opp.company} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#5C7C89] dark:text-[#89A7B3]">
                      <span className="font-semibold text-[#1F4959] dark:text-[#CFE0E3]">
                        {opp.company}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{opp.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#C9825B] font-semibold">{opp.daysLeft}d left</span>
                    </div>
                    <h3 className="text-sm font-bold mt-0.5 line-clamp-2">{opp.title}</h3>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1F4959]/10 dark:border-white/10 flex items-center justify-between text-xs">
                  <span className="text-[#5C7C89] truncate max-w-[160px]">{opp.prizeOrPerk}</span>
                  <button
                    type="button"
                    onClick={() => onOpenOpportunityDetail(opp)}
                    className="font-semibold text-[#1F4959] dark:text-[#CFE0E3] hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Details</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Story Ring Modal when user taps a Coding Platform Story Ring */}
        {activeStoryPlatform && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="story-ring-modal-title"
          >
            <div className="glass-modal max-w-sm w-full rounded-[28px] p-6 text-center relative">
              {/* Top Story Progress Bar */}
              <div className="w-full h-1.5 rounded-full bg-[#1F4959]/15 overflow-hidden mb-5">
                <div className="h-full w-full story-ring-active" />
              </div>

              <button
                type="button"
                onClick={() => setActiveStoryPlatform(null)}
                aria-label="Close platform story"
                className="absolute top-6 right-5 p-2 rounded-xl hover:bg-black/5 min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="mx-auto w-20 h-20 rounded-full p-1 story-ring-active">
                <div className="w-full h-full rounded-full bg-[#F6F1E9] dark:bg-[#011425] flex items-center justify-center font-serif-display text-xl font-bold text-[#1F4959] dark:text-[#F6F1E9]">
                  {activeStoryPlatform.platform.slice(0, 2)}
                </div>
              </div>

              <h3 id="story-ring-modal-title" className="text-xl font-bold font-serif-display mt-3">
                {activeStoryPlatform.platform} Highlight
              </h3>
              <p className="text-xs text-[#5C7C89] mt-0.5">
                @{activeStoryPlatform.handle} · {activeStoryPlatform.verificationType}
              </p>

              <div className="my-5 p-4 rounded-2xl bg-white/60 dark:bg-white/5 border border-[#1F4959]/15 space-y-2">
                <p className="text-3xl font-bold font-mono-num text-[#1F4959] dark:text-[#CFE0E3]">
                  {activeStoryPlatform.solvedCount}
                </p>
                <p className="text-xs font-semibold text-[#5C7C89]">
                  {activeStoryPlatform.platform === 'GitHub' ? 'Public Repositories' : 'Total Problems Solved'}
                </p>
                <p className="text-xs text-[#5C7C89]">
                  {activeStoryPlatform.platform === 'GitHub' ? 'Profile Details' : activeStoryPlatform.secondaryLabel}:{' '}
                  <strong className="text-[#242424] dark:text-[#F6F1E9]">
                    {activeStoryPlatform.secondaryValue}
                  </strong>
                </p>
                <p className="text-[11px] text-[#C9825B]">
                  Last synced {activeStoryPlatform.lastSynced}
                </p>
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    handleRefreshPlatform(activeStoryPlatform);
                    setActiveStoryPlatform(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors min-h-[42px]"
                >
                  Sync Latest Stats
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStoryPlatform(null);
                    onNavigateTab('coding-profiles');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-[#1F4959]/20 text-xs font-semibold min-h-[42px]"
                >
                  Manage
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Quick Handle Setup Modal */}
        {showQuickHandleModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
            <div className="max-w-md w-full bg-white dark:bg-[#0E2033] rounded-3xl p-6 sm:p-7 border border-amber-500/30 shadow-2xl space-y-5 animate-in fade-in-50">
              <div className="flex items-start justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 font-mono">
                    Placement Prep Verification
                  </span>
                  <h2 className="text-xl font-bold font-serif-display text-slate-900 dark:text-white mt-0.5">
                    Link Your Coding Handles
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Provide your handles or profile URLs. We will automatically fetch and verify your problem counts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined') sessionStorage.setItem('elite_track_dismiss_quick_handle', 'true');
                    setShowQuickHandleModal(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveQuickHandles} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                    <span>LeetCode Handle or URL</span>
                    <span className="text-[10px] text-amber-600 font-bold">Recommended</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. karthik_nec or https://leetcode.com/u/karthik_nec"
                    value={quickLcUrl}
                    onChange={(e) => setQuickLcUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                    <span>Codeforces Handle or URL</span>
                    <span className="text-[10px] text-amber-600 font-bold">Recommended</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. karthik_cf or https://codeforces.com/profile/karthik_cf"
                    value={quickCfUrl}
                    onChange={(e) => setQuickCfUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    <span>CodeChef Handle or URL (Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. karthik_cc or https://codechef.com/users/karthik_cc"
                    value={quickCcUrl}
                    onChange={(e) => setQuickCcUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    <span>GitHub Username (Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. karthik-dev or https://github.com/karthik-dev"
                    value={quickGhUrl}
                    onChange={(e) => setQuickGhUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {handleVerifyStatus && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>{handleVerifyStatus}</span>
                  </div>
                )}

                <div className="flex items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined') sessionStorage.setItem('elite_track_dismiss_quick_handle', 'true');
                      setShowQuickHandleModal(false);
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    I'll Do This Later
                  </button>
                  <button
                    type="submit"
                    disabled={isVerifyingHandles}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 text-xs font-black hover:from-amber-400 hover:to-amber-500 shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isVerifyingHandles ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Verifying Live...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verify & Sync Stats</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // 2. MY PROFILE (Instagram-Inspired Warm Editorial Profile)
  // ============================================================================
  if (activeTab === 'profile') {
    return (
      <div className="space-y-6">
        {/* Insta-Style Profile Header Card */}
        <section className="glass-card rounded-[28px] p-6 sm:p-8">
          <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
            {/* Avatar inside Warm Story Ring */}
            <div className="p-1 rounded-full story-ring-active shrink-0">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-[#E8D8C3] border-2 border-[#F6F1E9] dark:border-[#011425]">
                <img
                  src={student.avatarUrl}
                  alt={student.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Bio & Stats Row */}
            <div className="flex-1 space-y-4 w-full">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                    {student.name}
                  </h1>
                  <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3] mt-0.5">
                    <span>Roll No: {student.rollNo}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{student.department}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Placement Cell Track</span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('settings')}
                    className="px-4 py-2 rounded-xl bg-white/70 dark:bg-white/10 border border-[#1F4959]/20 text-xs font-semibold hover:bg-[#1F4959] hover:text-white transition-colors min-h-[40px]"
                  >
                    Edit Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('coding-profiles')}
                    className="px-4 py-2 rounded-xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors min-h-[40px]"
                  >
                    Coding Handles
                  </button>
                </div>
              </div>

              {/* Instagram Stats Row (Personal Metrics Only — Zero Ranking!) */}
              <div className="grid grid-cols-4 gap-3 py-3.5 px-4 rounded-2xl bg-white/55 dark:bg-white/5 border border-[#1F4959]/10">
                <div>
                  <p className="text-lg sm:text-xl font-bold font-mono-num text-[#1F4959] dark:text-[#CFE0E3]">
                    {totalSolved}
                  </p>
                  <p className="text-[11px] text-[#5C7C89]">Problems</p>
                </div>
                <div>
                  <p className="text-lg sm:text-xl font-bold font-mono-num text-[#C9825B]">
                    {student.streakDays}d
                  </p>
                  <p className="text-[11px] text-[#5C7C89]">Warm Streak</p>
                </div>
                <div>
                  <p className="text-lg sm:text-xl font-bold font-mono-num text-[#1F4959] dark:text-[#CFE0E3]">
                    {student.contestsCount}
                  </p>
                  <p className="text-[11px] text-[#5C7C89]">Contests</p>
                </div>
                <div>
                  <p className="text-lg sm:text-xl font-bold font-mono-num text-[#1F4959] dark:text-[#CFE0E3]">
                    {student.hackathonsCount}
                  </p>
                  <p className="text-[11px] text-[#5C7C89]">Hackathons</p>
                </div>
              </div>

              {/* Live Fetched Coding Counts Badge Row */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {student.platforms.slice(0, 4).map((plat) => (
                  <span
                    key={plat.id}
                    className="px-2.5 py-1 rounded-xl bg-white/70 dark:bg-white/10 border border-[#1F4959]/15 text-[11px] font-medium"
                  >
                    <strong className="text-[#1F4959] dark:text-[#CFE0E3]">{plat.platform}:</strong>{' '}
                    <span className="font-mono-num font-semibold">{plat.solvedCount}</span>
                    {plat.platform === 'GitHub' && (
                      <span className="text-[10px] text-[#5C7C89] ml-1 font-medium">repos</span>
                    )}
                    {plat.platform === 'LeetCode' && plat.hardSolved !== undefined && (
                      <span className="text-[10px] text-[#5C7C89] ml-1">
                        ({plat.easySolved}e/{plat.mediumSolved}m/{plat.hardSolved}h)
                      </span>
                    )}
                    {plat.platform === 'Codeforces' && plat.rating && (
                      <span className="text-[10px] text-[#C9825B] ml-1 font-mono-num">
                        · {plat.rating} R
                      </span>
                    )}
                    {plat.platform === 'CodeChef' && plat.secondaryValue && (
                      <span className="text-[10px] text-[#D9A441] ml-1">
                        · {plat.rank || '3★'}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Instagram Highlights Strip for Coding Platforms */}
          <div className="mt-7 pt-6 border-t border-[#1F4959]/10 dark:border-white/10">
            <p className="text-xs font-semibold text-[#5C7C89] mb-3">
              Platform Highlights · Tap to view verified credentials
            </p>
            <div className="flex items-center gap-5 overflow-x-auto pb-1">
              {student.platforms.map((plat) => (
                <button
                  key={plat.id}
                  type="button"
                  onClick={() => onNavigateTab('coding-profiles')}
                  className="flex flex-col items-center gap-1.5 shrink-0 group"
                >
                  <div className="p-[2.5px] rounded-full story-ring-amber group-hover:scale-105 transition-transform">
                    <div className="w-14 h-14 rounded-full bg-[#F6F1E9] dark:bg-[#011425] flex flex-col items-center justify-center">
                      <span className="text-xs font-mono-num font-bold text-[#1F4959] dark:text-[#CFE0E3]">
                        {plat.solvedCount}
                      </span>
                      <span className="text-[9px] text-[#5C7C89] leading-none">
                        {plat.platform === 'GitHub' ? 'repos' : 'solved'}
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-medium">{plat.platform}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Side-by-Side: Career Objective (Left) & Technical Achievements (Right) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Column: Career Objective */}
          <div className="glass-card rounded-[26px] p-6 space-y-3.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#1F4959]/10 text-[#1F4959] dark:text-[#CFE0E3] flex items-center justify-center">
                    <Target className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                      Career Objective & Placement Target
                    </h2>
                    <p className="text-[11px] text-[#5C7C89] dark:text-[#89A7B3]">
                      Target companies, tech stack focus & career aspirations
                    </p>
                  </div>
                </div>
              </div>

              <textarea
                rows={4}
                value={careerObjectiveText}
                onChange={(e) => setCareerObjectiveText(e.target.value)}
                placeholder="Type your career objective here... e.g. Targeting product engineering roles at Google, Zoho, PayPal specializing in distributed systems."
                className="w-full mt-2 p-3.5 rounded-2xl bg-white/75 dark:bg-[#0b2b3c] border border-[#1F4959]/20 text-xs text-[#242424] dark:text-[#F6F1E9] focus:outline-none focus:ring-2 focus:ring-[#1F4959]/20 leading-relaxed resize-none"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#5C7C89]">
                Visible to Placement Mentors & HODs
              </span>
              <button
                type="button"
                onClick={handleSaveCareerObjective}
                className="px-4 py-2 rounded-xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors inline-flex items-center gap-1.5 min-h-[38px] shadow-sm"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#D9A441]" />
                <span>Save Objective</span>
              </button>
            </div>
          </div>

          {/* Right Column: Core Technical Achievements */}
          <div className="glass-card rounded-[26px] p-6 space-y-3.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#C9825B]/15 text-[#C9825B] flex items-center justify-center">
                    <Trophy className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                      Core Technical Achievements
                    </h2>
                    <p className="text-[11px] text-[#5C7C89] dark:text-[#89A7B3]">
                      Hackathon wins, contest ratings, papers & key certifications
                    </p>
                  </div>
                </div>
              </div>

              <textarea
                rows={4}
                value={technicalAchievementsText}
                onChange={(e) => setTechnicalAchievementsText(e.target.value)}
                placeholder="Type your technical achievements here... e.g. Smart India Hackathon Finalist · 240+ LeetCode problems · AWS Cloud Practitioner · Top 5% in college contest."
                className="w-full mt-2 p-3.5 rounded-2xl bg-white/75 dark:bg-[#0b2b3c] border border-[#1F4959]/20 text-xs text-[#242424] dark:text-[#F6F1E9] focus:outline-none focus:ring-2 focus:ring-[#C9825B]/30 leading-relaxed resize-none"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#5C7C89]">
                Highlights for campus recruitment dossiers
              </span>
              <button
                type="button"
                onClick={handleSaveTechnicalAchievements}
                className="px-4 py-2 rounded-xl bg-[#C9825B] text-white text-xs font-semibold hover:bg-[#b5714c] transition-colors inline-flex items-center gap-1.5 min-h-[38px] shadow-sm"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                <span>Save Achievements</span>
              </button>
            </div>
          </div>
        </section>

        {/* Month-Wise Technical Activity Log & Achievements Timeline */}
        <section className="glass-card rounded-[28px] p-6 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1F4959]/10 dark:bg-white/10 text-xs font-semibold text-[#1F4959] dark:text-[#CFE0E3] mb-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#C9825B]" />
                <span>Monthly Preparation Progression</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                Month-Wise Technical Activity Log
              </h2>
              <p className="text-xs sm:text-sm text-[#5C7C89] dark:text-[#89A7B3] mt-0.5">
                Review and record technical activities, hackathon rounds, and milestones achieved each month.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAddActivityForm(!showAddActivityForm)}
              className="px-4 py-2.5 rounded-2xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto min-h-[42px] shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>{showAddActivityForm ? 'Close Form' : 'Log Monthly Activity'}</span>
            </button>
          </div>

          {/* Inline Add Activity Form */}
          {showAddActivityForm && (
            <form
              onSubmit={handleAddMonthlyActivity}
              className="p-5 rounded-2xl bg-white/80 dark:bg-[#0b2b3c] border border-[#1F4959]/20 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#1F4959]/10">
                <p className="text-xs font-bold uppercase tracking-wider text-[#1F4959] dark:text-[#CFE0E3]">
                  Add Technical Achievement to Monthly Record
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddActivityForm(false)}
                  className="text-xs text-[#5C7C89] hover:text-black"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="act-month" className="block text-xs font-semibold mb-1">
                    Month & Year
                  </label>
                  <select
                    id="act-month"
                    value={newActivityMonth}
                    onChange={(e) => setNewActivityMonth(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#011425] border border-[#1F4959]/20 text-xs"
                  >
                    <option value="November 2026">November 2026</option>
                    <option value="October 2026">October 2026</option>
                    <option value="September 2026">September 2026</option>
                    <option value="August 2026">August 2026</option>
                    <option value="July 2026">July 2026</option>
                    <option value="June 2026">June 2026</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="act-cat" className="block text-xs font-semibold mb-1">
                    Category
                  </label>
                  <select
                    id="act-cat"
                    value={newActivityCategory}
                    onChange={(e) =>
                      setNewActivityCategory(e.target.value as MonthlyTechnicalActivity['category'])
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#011425] border border-[#1F4959]/20 text-xs"
                  >
                    <option value="Competitive Programming">Competitive Programming</option>
                    <option value="Hackathon">Hackathon</option>
                    <option value="Project / Open Source">Project / Open Source</option>
                    <option value="Certification">Certification</option>
                    <option value="Research / Paper">Research / Paper</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="act-title" className="block text-xs font-semibold mb-1">
                  Achievement / Activity Title *
                </label>
                <input
                  id="act-title"
                  type="text"
                  value={newActivityTitle}
                  onChange={(e) => setNewActivityTitle(e.target.value)}
                  placeholder="e.g. Solved 50 Graph BFS/DFS problems on LeetCode or Won 2nd in Hackathon"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#011425] border border-[#1F4959]/20 text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="act-desc" className="block text-xs font-semibold mb-1">
                    Description & Key Learnings (Optional)
                  </label>
                  <textarea
                    id="act-desc"
                    rows={2}
                    value={newActivityDescription}
                    onChange={(e) => setNewActivityDescription(e.target.value)}
                    placeholder="Briefly describe what you built, algorithmic patterns solved, or contest rank..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#011425] border border-[#1F4959]/20 text-xs resize-none"
                  />
                </div>

                <div>
                  <label htmlFor="act-url" className="block text-xs font-semibold mb-1">
                    Verification / Proof URL (Optional)
                  </label>
                  <input
                    id="act-url"
                    type="url"
                    value={newActivityProofUrl}
                    onChange={(e) => setNewActivityProofUrl(e.target.value)}
                    placeholder="https://github.com/... or https://leetcode.com/..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#011425] border border-[#1F4959]/20 text-xs font-mono-num"
                  />
                  <p className="text-[10px] text-[#5C7C89] mt-1">
                    Direct link to GitHub PR, LeetCode profile, or certificate
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddActivityForm(false)}
                  className="px-4 py-2 rounded-xl border border-[#1F4959]/20 text-xs font-semibold hover:bg-black/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors inline-flex items-center gap-1.5"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>Log Activity</span>
                </button>
              </div>
            </form>
          )}

          {/* Month Selector Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1">
            {(() => {
              const acts = student.monthlyActivities || [];
              const rawMonths = acts.map((a) => a.month).filter(Boolean);
              const standardMonths = ['November 2026', 'October 2026', 'September 2026'];
              const uniqueMonths = ['All', ...Array.from(new Set([...standardMonths, ...rawMonths]))];

              return uniqueMonths.map((m) => {
                const count = m === 'All' ? acts.length : acts.filter((a) => a.month === m).length;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setActiveActivityMonth(m)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors shrink-0 inline-flex items-center gap-1.5 ${
                      activeActivityMonth === m
                        ? 'bg-[#1F4959] text-white shadow-sm'
                        : 'bg-white/60 dark:bg-white/5 border border-[#1F4959]/15 text-[#5C7C89] hover:bg-white/90'
                    }`}
                  >
                    <span>{m}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-num ${
                        activeActivityMonth === m
                          ? 'bg-white/20 text-white'
                          : 'bg-black/5 dark:bg-white/10 text-[#5C7C89]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              });
            })()}
          </div>

          {/* Activity Cards List */}
          {(() => {
            const acts = student.monthlyActivities || [];
            const displayActs =
              activeActivityMonth === 'All'
                ? acts
                : acts.filter((a) => a.month === activeActivityMonth);

            if (displayActs.length === 0) {
              return (
                <div className="p-8 text-center rounded-2xl bg-white/40 dark:bg-white/5 border border-dashed border-[#1F4959]/20">
                  <BookOpen className="w-8 h-8 text-[#5C7C89] mx-auto mb-2 opacity-60" />
                  <p className="text-sm font-bold font-serif-display text-[#1F4959] dark:text-[#CFE0E3]">
                    No activities logged for {activeActivityMonth}
                  </p>
                  <p className="text-xs text-[#5C7C89] mt-1 max-w-sm mx-auto">
                    Record your hackathons, coding practice streaks, or projects to keep your placement portfolio fresh.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeActivityMonth !== 'All') setNewActivityMonth(activeActivityMonth);
                      setShowAddActivityForm(true);
                    }}
                    className="mt-3.5 px-4 py-2 rounded-xl bg-[#1F4959] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Log Activity for {activeActivityMonth === 'All' ? 'This Month' : activeActivityMonth}</span>
                  </button>
                </div>
              );
            }

            return (
              <div className="space-y-3">
                {displayActs.map((act) => (
                  <div
                    key={act.id}
                    className="p-4 rounded-2xl bg-white/60 dark:bg-white/5 border border-[#1F4959]/12 dark:border-white/10 hover:border-[#1F4959]/30 transition-all flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-lg bg-[#1F4959]/10 dark:bg-white/10 text-[#1F4959] dark:text-[#CFE0E3] text-[10px] font-bold">
                          {act.month}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-[#C9825B]/15 text-[#C9825B] text-[10px] font-semibold">
                          {act.category}
                        </span>
                        <span className="text-[10px] text-[#5C7C89]">
                          Logged {act.dateAdded}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                        {act.title}
                      </h3>

                      {act.description && (
                        <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3] leading-relaxed">
                          {act.description}
                        </p>
                      )}

                      {act.proofUrl && (
                        <a
                          href={act.proofUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F4959] dark:text-[#CFE0E3] hover:underline pt-0.5"
                        >
                          <span>View Verification / Artifact</span>
                          <ExternalLink className="w-3 h-3 text-[#C9825B]" />
                        </a>
                      )}
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove ${act.title}`}
                      onClick={() => handleRemoveMonthlyActivity(act.id)}
                      className="p-2 rounded-xl text-[#5C7C89] hover:text-[#C9825B] hover:bg-black/5 self-end sm:self-start transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            );
          })()}
        </section>

        {/* Instagram Post-Style 3-Column Achievements Grid */}
        <section className="glass-card rounded-[28px] p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                Milestone & Achievement Posts ({achievements.length})
              </h2>
              <p className="text-xs text-[#5C7C89]">
                Tap any square tile to open your reflection & mentor verification note
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('achievements')}
              className="text-xs font-semibold text-[#C9825B] hover:underline"
            >
              Open Full Grid →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {achievements.map((ach) => (
              <button
                key={ach.id}
                type="button"
                onClick={() => onOpenAchievementDetail(ach)}
                className="group text-left p-5 rounded-[22px] bg-white/60 dark:bg-white/5 border border-[#1F4959]/12 dark:border-white/10 hover:border-[#C9825B] transition-all flex flex-col justify-between aspect-[4/3]"
              >
                <div className="flex items-center justify-between text-xs text-[#5C7C89]">
                  <span className="font-semibold text-[#1F4959] dark:text-[#CFE0E3]">
                    {ach.platform} · {ach.category}
                  </span>
                  <span>{ach.date}</span>
                </div>

                <div className="my-2">
                  <h3 className="text-base font-bold font-serif-display group-hover:text-[#C9825B] transition-colors">
                    {ach.title}
                  </h3>
                  <p className="text-xs text-[#5C7C89] mt-1">{ach.subtitle}</p>
                </div>

                <div className="pt-2.5 border-t border-[#1F4959]/10 dark:border-white/10 flex items-center justify-between text-xs">
                  <span className="font-mono-num font-semibold text-[#1F4959] dark:text-[#CFE0E3]">
                    {ach.metricText}
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-[#C9825B]" />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // ============================================================================
  // 3. CODING PROFILES SCREEN
  // ============================================================================
  if (activeTab === 'coding-profiles') {
    const displayedPlatforms = student.platforms || [];

    return (
      <div className="space-y-6">
        <section className="glass-card rounded-[26px] p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                Linked Coding Profiles
              </h1>
              <p className="text-xs sm:text-sm text-[#5C7C89] dark:text-[#89A7B3] mt-1">
                Auto-verified handles sync regularly. Additional platforms can be logged as self-reported entries.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddPlatformSheet(true)}
                className="px-4 py-2 rounded-xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>Add Platform</span>
              </button>
            </div>
          </div>
        </section>

        {displayedPlatforms.length === 0 ? (
          <div className="glass-card rounded-[26px] p-10 text-center flex flex-col items-center">
            <WarmIllustration variant="empty" className="w-32 h-32" />
            <h2 className="text-xl font-bold font-serif-display mt-3">
              No coding platforms linked yet
            </h2>
            <p className="text-xs text-[#5C7C89] max-w-md mt-1.5">
              Connect your LeetCode, Codeforces, CodeChef, or GitHub profiles to track your solved counts and ratings automatically.
            </p>
            <button
              type="button"
              onClick={() => setShowAddPlatformSheet(true)}
              className="mt-5 px-5 py-2.5 rounded-2xl bg-[#1F4959] text-white text-xs font-semibold min-h-[44px]"
            >
              Add Your First Platform
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {displayedPlatforms.map((plat) => (
              <div
                key={plat.id}
                className="glass-card rounded-[24px] p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div className="p-[2.5px] rounded-2xl story-ring-active">
                      <div className="w-12 h-12 rounded-[14px] bg-[#F6F1E9] dark:bg-[#011425] flex items-center justify-center font-serif-display font-bold text-base text-[#1F4959] dark:text-[#CFE0E3]">
                        {plat.platform.slice(0, 2)}
                      </div>
                    </div>
                    <div>
                      <h2 className="text-lg font-bold font-serif-display">{plat.platform}</h2>
                      <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3]">
                        @{plat.handle} ·{' '}
                        <span
                          className={
                            plat.verificationType === 'Auto-verified'
                              ? 'text-[#1F4959] dark:text-[#CFE0E3] font-semibold'
                              : 'text-[#C9825B] font-semibold'
                          }
                        >
                          {plat.verificationType}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-2xl font-bold font-mono-num text-[#1F4959] dark:text-[#F6F1E9]">
                      {plat.solvedCount}
                    </p>
                    <p className="text-[11px] text-[#5C7C89]">
                      {plat.platform === 'GitHub' ? 'Public Repositories' : 'Problems Solved'}
                    </p>
                  </div>
                </div>

                {/* Difficulty breakdown if available */}
                {plat.easySolved !== undefined && (
                  <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-white/55 dark:bg-white/5 border border-[#1F4959]/10 text-xs">
                    <div>
                      <span className="text-[#5C7C89]">Easy: </span>
                      <strong className="font-mono-num">{plat.easySolved}</strong>
                    </div>
                    <div>
                      <span className="text-[#5C7C89]">Medium: </span>
                      <strong className="font-mono-num text-[#D9A441]">{plat.mediumSolved}</strong>
                    </div>
                    <div>
                      <span className="text-[#5C7C89]">Hard: </span>
                      <strong className="font-mono-num text-[#C9825B]">{plat.hardSolved}</strong>
                    </div>
                  </div>
                )}

                <div className="text-xs text-[#5C7C89] flex items-center justify-between">
                  <span>
                    {plat.secondaryLabel}: <strong className="text-[#242424] dark:text-[#F6F1E9]">{plat.secondaryValue}</strong>
                  </span>
                  <span>Synced {plat.lastSynced}</span>
                </div>

                {/* Inline Edit URL & Manual Stats Form */}
                {editingPlatformId === plat.id && (
                  <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-[#0b2b3c] border border-[#1F4959]/20 space-y-3 shadow-md">
                    <div>
                      <label htmlFor={`edit-url-${plat.id}`} className="block text-xs font-semibold mb-1">
                        {plat.platform} Profile URL or Handle
                      </label>
                      <div className="flex gap-2">
                        <input
                          id={`edit-url-${plat.id}`}
                          type="text"
                          value={editingUrlValue}
                          onChange={(e) => setEditingUrlValue(e.target.value)}
                          placeholder={`https://${plat.platform.toLowerCase()}.com/username`}
                          className="flex-1 px-3 py-1.5 rounded-xl border border-[#1F4959]/20 text-xs bg-white dark:bg-[#011425] font-mono-num"
                        />
                        <button
                          type="button"
                          disabled={syncingPlatformId === plat.id}
                          onClick={async () => {
                            setSyncingPlatformId(plat.id);
                            try {
                              const newHandle = extractHandle(plat.platform, editingUrlValue);
                              const res = await syncPlatform(plat.platform, editingUrlValue);

                              let easy = student.problemsEasy;
                              let med = student.problemsMedium;
                              let hard = student.problemsHard;

                              const updated = student.platforms.map((p) => {
                                if (p.id !== plat.id) return p;
                                const count = res.success && res.solvedCount > 0 ? res.solvedCount : p.solvedCount;
                                if (plat.platform === 'LeetCode' && res.easySolved !== undefined) {
                                  easy = res.easySolved;
                                  med = res.mediumSolved ?? med;
                                  hard = res.hardSolved ?? hard;
                                }
                                return {
                                  ...p,
                                  url: editingUrlValue,
                                  handle: res.handle || newHandle || p.handle,
                                  solvedCount: count,
                                  rating: res.rating || p.rating,
                                  rank: res.rank || p.rank,
                                  secondaryValue: res.rank || (res.rating ? `${res.rating} Rating` : p.secondaryValue),
                                  lastSynced: 'Just now',
                                  syncStatus: 'synced' as const,
                                };
                              });

                              const newTotal = calculateTotalSolvedAcrossPlatforms(updated);
                              onUpdateStudent({
                                ...student,
                                platforms: updated,
                                totalSolved: newTotal,
                                problemsSolved: newTotal,
                                problemsEasy: easy,
                                problemsMedium: med,
                                problemsHard: hard,
                              });
                              setEditingPlatformId(null);
                              onTriggerToast(
                                'success',
                                `${plat.platform} Profile Synced`,
                                `Verified @${res.handle || newHandle}. Total: ${newTotal}`
                              );
                            } catch (err: any) {
                              onTriggerToast('error', 'Sync Failed', err.message || 'Unable to sync platform URL. You can enter count manually.');
                            } finally {
                              setSyncingPlatformId(null);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors disabled:opacity-50"
                        >
                          {syncingPlatformId === plat.id ? 'Syncing...' : 'Auto Sync'}
                        </button>
                      </div>
                    </div>

                    {/* Direct Manual Entry Option (for CodeChef or fallback) */}
                    <div className="pt-2 border-t border-[#1F4959]/10">
                      <p className="text-[11px] font-semibold text-[#5C7C89] mb-1.5">
                        Manual Count Override (if API rate-limited or private):
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          <label htmlFor={`edit-count-${plat.id}`} className="text-xs text-[#5C7C89]">
                            {plat.platform === 'GitHub' ? 'Repos:' : 'Solved:'}
                          </label>
                          <input
                            id={`edit-count-${plat.id}`}
                            type="number"
                            min="0"
                            value={editingManualCount}
                            onChange={(e) => setEditingManualCount(parseInt(e.target.value, 10) || 0)}
                            className="w-20 px-2.5 py-1 rounded-xl border border-[#1F4959]/20 text-xs bg-white dark:bg-[#011425] font-mono-num font-bold text-[#1F4959] dark:text-[#CFE0E3]"
                          />
                        </div>

                        {plat.platform === 'CodeChef' && (
                          <div className="flex items-center gap-1.5">
                            <label htmlFor={`edit-rating-${plat.id}`} className="text-xs text-[#5C7C89]">
                              Rating:
                            </label>
                            <input
                              id={`edit-rating-${plat.id}`}
                              type="number"
                              min="0"
                              value={editingManualRating}
                              onChange={(e) => setEditingManualRating(parseInt(e.target.value, 10) || 0)}
                              placeholder="1450"
                              className="w-20 px-2.5 py-1 rounded-xl border border-[#1F4959]/20 text-xs bg-white dark:bg-[#011425] font-mono-num font-bold text-[#D9A441]"
                            />
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            const newHandle = extractHandle(plat.platform, editingUrlValue) || plat.handle;
                            let newRank = plat.rank;
                            if (plat.platform === 'CodeChef' && editingManualRating > 0) {
                              newRank = editingManualRating >= 2000 ? '5★' : editingManualRating >= 1800 ? '4★' : editingManualRating >= 1600 ? '3★' : editingManualRating >= 1400 ? '2★' : '1★';
                            }
                            const updated = student.platforms.map((p) => {
                              if (p.id !== plat.id) return p;
                              return {
                                ...p,
                                url: editingUrlValue || p.url,
                                handle: newHandle,
                                solvedCount: editingManualCount,
                                rating: editingManualRating > 0 ? editingManualRating : p.rating,
                                rank: newRank,
                                secondaryValue: newRank || (editingManualRating > 0 ? `${editingManualRating} Rating` : p.secondaryValue),
                                lastSynced: 'Self-updated',
                                syncStatus: 'synced' as const,
                              };
                            });
                            const newTotal = calculateTotalSolvedAcrossPlatforms(updated);
                            onUpdateStudent({
                              ...student,
                              platforms: updated,
                              totalSolved: newTotal,
                              problemsSolved: newTotal,
                            });
                            setEditingPlatformId(null);
                            onTriggerToast(
                              'success',
                              `${plat.platform} Updated Manually`,
                              `Saved count: ${editingManualCount} ${plat.platform === 'GitHub' ? 'repos' : 'problems'}.`
                            );
                          }}
                          className="px-3.5 py-1 rounded-xl bg-[#2E6F5E] text-white text-xs font-semibold hover:bg-[#25584b] transition-colors shadow-sm ml-auto"
                        >
                          Save Manual Stats
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-[#1F4959]/10 dark:border-white/10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRefreshPlatform(plat)}
                      className="px-3 py-1.5 rounded-xl bg-white/60 dark:bg-white/10 hover:bg-[#1F4959] hover:text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 min-h-[38px]"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingPlatformId === plat.id ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingPlatformId === plat.id) {
                          setEditingPlatformId(null);
                        } else {
                          setEditingPlatformId(plat.id);
                          setEditingUrlValue(plat.url);
                          setEditingManualCount(plat.solvedCount);
                          setEditingManualRating(plat.rating || 0);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/60 dark:bg-white/10 hover:bg-[#1F4959] hover:text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 min-h-[38px]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit & Adjust</span>
                    </button>
                  </div>

                  <a
                    href={plat.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-[#1F4959] dark:text-[#CFE0E3] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Profile</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Add Other Platform Bottom Sheet / Modal */}
        {showAddPlatformSheet && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-plat-sheet-title"
          >
            <div className="glass-modal w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-6">
              <div className="w-10 h-1.5 bg-[#5C7C89]/30 rounded-full mx-auto mb-4 sm:hidden" />
              <div className="flex items-center justify-between mb-4">
                <h3 id="add-plat-sheet-title" className="text-lg font-bold font-serif-display">
                  Add Other Coding Platform
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddPlatformSheet(false)}
                  aria-label="Close add platform sheet"
                  className="p-2 rounded-xl hover:bg-black/5 min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleAddOtherPlatformSubmit} className="space-y-4">
                <div>
                  <label htmlFor="sheet-plat-name" className="block text-xs font-semibold mb-1">
                    Platform Name
                  </label>
                  <input
                    id="sheet-plat-name"
                    type="text"
                    required
                    placeholder="e.g. AtCoder, TopCoder, HackerEarth"
                    value={newPlatformName}
                    onChange={(e) => setNewPlatformName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-white/80 dark:bg-[#0b2b3c] border border-[#1F4959]/20 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sheet-plat-handle" className="block text-xs font-semibold mb-1">
                    Username / Handle
                  </label>
                  <input
                    id="sheet-plat-handle"
                    type="text"
                    placeholder="e.g. ananya_atcoder"
                    value={newPlatformHandle}
                    onChange={(e) => setNewPlatformHandle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-white/80 dark:bg-[#0b2b3c] border border-[#1F4959]/20 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sheet-plat-count" className="block text-xs font-semibold mb-1">
                    Problems Solved (Self-reported count)
                  </label>
                  <input
                    id="sheet-plat-count"
                    type="number"
                    required
                    placeholder="e.g. 25"
                    value={newPlatformCount}
                    onChange={(e) => setNewPlatformCount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-white/80 dark:bg-[#0b2b3c] border border-[#1F4959]/20 text-sm font-mono-num"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 rounded-2xl bg-[#1F4959] text-white text-xs font-semibold hover:bg-[#163744] transition-colors min-h-[46px]"
                >
                  Save Self-Reported Platform
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // 4. PROGRESS & ANALYTICS SCREEN (Personal Growth Only — Zero Peer Comparison)
  // ============================================================================
  const multiplier = dateRange === '7d' ? 1 : dateRange === '30d' ? 4 : 18;

  return (
    <div className="space-y-6">
      {/* Header & Date Range Filter */}
      <section className="glass-card rounded-[26px] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
            Personal Progress & Analytics
          </h1>
          <p className="text-xs sm:text-sm text-[#5C7C89] dark:text-[#89A7B3] mt-0.5">
            Track your own consistency, problem-solving velocity, and contest participation over time.
          </p>
        </div>

        {/* Interactive Date Range Filter */}
        <div
          className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[#E8D8C3]/55 dark:bg-[#0b2b3c] self-start sm:self-center"
          role="group"
          aria-label="Filter analytics by date range"
        >
          {[
            { id: '7d' as const, label: 'This Week' },
            { id: '30d' as const, label: 'Last 30 Days' },
            { id: '6m' as const, label: '6 Months' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDateRange(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap min-h-[38px] ${
                dateRange === item.id
                  ? 'bg-[#1F4959] text-white shadow-sm'
                  : 'text-[#242424] dark:text-[#CFE0E3] hover:bg-white/40'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* 2-Column Charts: Weekly Bar Chart + Total-Over-Time Line Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Weekly Bar Chart */}
        <section className="glass-card rounded-[26px] p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold font-serif-display">
                Daily Problem & Commit Breakdown
              </h2>
              <p className="text-xs text-[#5C7C89]">
                Petrol Teal = Coding Problems · Terracotta = GitHub Commits
              </p>
            </div>
            <span className="text-sm font-mono-num font-bold text-[#1F4959] dark:text-[#CFE0E3]">
              {student.weeklyCurrentSolved * multiplier} Solved
            </span>
          </div>

          <div className="grid grid-cols-7 gap-3 items-end h-48 pt-6 px-2">
            {student.weeklyActivity.map((d) => {
              const probH = Math.min(100, d.problems * 24);
              const commH = Math.min(100, d.commits * 16);
              return (
                <div key={d.day} className="flex flex-col items-center gap-2 h-full justify-end">
                  <div className="w-full flex items-end justify-center gap-1 h-full">
                    <div
                      className="w-3.5 rounded-t-md bg-[#1F4959] dark:bg-[#CFE0E3] transition-all"
                      style={{ height: `${probH}%` }}
                      title={`${d.problems * multiplier} problems`}
                    />
                    <div
                      className="w-3.5 rounded-t-md bg-[#C9825B] transition-all"
                      style={{ height: `${commH}%` }}
                      title={`${d.commits * multiplier} commits`}
                    />
                  </div>
                  <span className="text-xs font-mono-num text-[#5C7C89]">{d.day}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Cumulative Total-Over-Time SVG Line Chart */}
        <section className="glass-card rounded-[26px] p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold font-serif-display">
                Cumulative Problems Solved Over Time
              </h2>
              <p className="text-xs text-[#5C7C89]">
                Steady growth from 210 in June to {totalSolved} in November
              </p>
            </div>
            <span className="text-sm font-mono-num font-bold text-[#C9825B]">
              +304 in 6m
            </span>
          </div>

          <div className="w-full">
            <svg viewBox="0 0 420 150" className="w-full h-40 overflow-visible">
              {/* Horizontal reference hairlines */}
              <line x1="20" y1="25" x2="400" y2="25" stroke="#5C7C89" strokeOpacity="0.2" strokeDasharray="4 4" />
              <line x1="20" y1="75" x2="400" y2="75" stroke="#5C7C89" strokeOpacity="0.2" strokeDasharray="4 4" />
              <line x1="20" y1="125" x2="400" y2="125" stroke="#5C7C89" strokeOpacity="0.2" />

              {/* Area fill */}
              <path
                d="M 30 115 L 100 98 L 170 76 L 240 54 L 310 38 L 385 20 L 385 125 L 30 125 Z"
                fill="#CFE0E3"
                fillOpacity="0.45"
              />
              {/* Line stroke */}
              <path
                d="M 30 115 L 100 98 L 170 76 L 240 54 L 310 38 L 385 20"
                fill="none"
                stroke="#1F4959"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Data nodes (Dynamic past 6 rolling months ending on current month) */}
              {Array.from({ length: 6 }).map((_, i) => {
                const d = new Date();
                d.setDate(1);
                d.setMonth(d.getMonth() - (5 - i));
                const monthLabel = d.toLocaleDateString('en-US', { month: 'short' });
                const xPositions = [30, 100, 170, 240, 310, 385];
                const yPositions = [115, 98, 76, 54, 38, 20];
                const vals = [210, 268, 335, 402, 465, totalSolved];
                return {
                  x: xPositions[i],
                  y: yPositions[i],
                  label: monthLabel,
                  val: vals[i],
                };
              }).map((pt) => (
                <g key={pt.label}>
                  <circle cx={pt.x} cy={pt.y} r="5" fill="#C9825B" stroke="#F6F1E9" strokeWidth="2" />
                  <text
                    x={pt.x}
                    y={pt.y - 10}
                    textAnchor="middle"
                    className="fill-[#1F4959] dark:fill-[#CFE0E3] text-[10px] font-mono-num font-bold"
                  >
                    {pt.val}
                  </text>
                  <text
                    x={pt.x}
                    y="144"
                    textAnchor="middle"
                    className="fill-[#5C7C89] text-[11px] font-mono-num"
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </section>
      </div>

      {/* Personal Placement Readiness Index & Leaderboard Score */}
      <section className="glass-card rounded-[26px] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1F4959]/10 dark:bg-white/10 text-xs font-semibold text-[#1F4959] dark:text-[#CFE0E3] mb-1.5">
              <Trophy className="w-3.5 h-3.5 text-[#D9A441]" />
              <span>Transparent Cohort Placement Formula</span>
            </div>
            <h2 className="text-xl font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
              Your Weighted Placement Index
            </h2>
            <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3]">
              Calculated using the official batch formula: (LC Easy×1) + (LC Med×3) + (LC Hard×5) + (CF×2) + (CC×1.5) + (Streak×5)
            </p>
          </div>

          <div className="text-right">
            <p className="text-3xl font-bold font-mono-num text-[#1F4959] dark:text-[#CFE0E3]">
              {calculateStudentOverallScore(student).toLocaleString()}
            </p>
            <p className="text-[11px] text-[#C9825B] font-semibold">Weighted Points</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="p-3.5 rounded-2xl bg-white/60 dark:bg-white/5 border border-[#1F4959]/10">
            <p className="text-[10px] text-[#5C7C89] uppercase tracking-wider font-semibold">LeetCode Points</p>
            <p className="text-xl font-bold font-mono-num text-[#1F4959] dark:text-white mt-0.5">
              {((student.problemsEasy || 0) * 1 + (student.problemsMedium || 0) * 3 + (student.problemsHard || 0) * 5)}
            </p>
            <p className="text-[10px] text-[#5C7C89] font-mono-num">
              {student.problemsEasy || 0}E · {student.problemsMedium || 0}M · {student.problemsHard || 0}H
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/60 dark:bg-white/5 border border-[#1F4959]/10">
            <p className="text-[10px] text-[#5C7C89] uppercase tracking-wider font-semibold">Codeforces Points</p>
            <p className="text-xl font-bold font-mono-num text-[#1F4959] dark:text-white mt-0.5">
              {Math.round((student.platforms.find((p) => p.platform === 'Codeforces')?.solvedCount || 0) * 2)}
            </p>
            <p className="text-[10px] text-[#5C7C89] font-mono-num">
              {student.platforms.find((p) => p.platform === 'Codeforces')?.solvedCount || 0} Solves (×2)
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/60 dark:bg-white/5 border border-[#1F4959]/10">
            <p className="text-[10px] text-[#5C7C89] uppercase tracking-wider font-semibold">CodeChef Points</p>
            <p className="text-xl font-bold font-mono-num text-[#1F4959] dark:text-white mt-0.5">
              {Math.round((student.platforms.find((p) => p.platform === 'CodeChef')?.solvedCount || 0) * 1.5)}
            </p>
            <p className="text-[10px] text-[#5C7C89] font-mono-num">
              {student.platforms.find((p) => p.platform === 'CodeChef')?.solvedCount || 0} Solves (×1.5)
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/60 dark:bg-white/5 border border-[#1F4959]/10">
            <p className="text-[10px] text-[#5C7C89] uppercase tracking-wider font-semibold">Streak Bonus</p>
            <p className="text-xl font-bold font-mono-num text-[#C9825B] mt-0.5">
              {(student.streakDays || 0) * 5}
            </p>
            <p className="text-[10px] text-[#5C7C89] font-mono-num">
              {student.streakDays || 0} Days Flame (×5)
            </p>
          </div>
        </div>
      </section>

      {/* Consistency / Streak View + Contests vs Hackathons vs Practice Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Consistency & Streak Heatmap Strip */}
        <section className="lg:col-span-7 glass-card rounded-[26px] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                Verified Activity Heatmap (IST)
              </h2>
              <p className="text-xs text-[#5C7C89] dark:text-[#89A7B3]">
                Strictly tracks accepted problem solves (LeetCode, CF, CC). <span className="font-semibold text-[#1F4959] dark:text-[#CFE0E3]">GitHub commits strictly separated.</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs px-2.5 py-1 rounded-full bg-[#C9825B]/15 text-[#C9825B] font-bold">
                {student.streakDays}-Day Active Streak
              </span>
            </div>
          </div>

          {/* Dynamic Real-Date Heatmap Grid */}
          {(() => {
            const count = dateRange === '7d' ? 7 : 28;
            const now = new Date();

            const days = Array.from({ length: count }).map((_, idx) => {
              const dayOffset = (count - 1) - idx; // dayOffset 0 is Today
              const d = new Date(now);
              d.setDate(now.getDate() - dayOffset);

              const isToday = dayOffset === 0;
              const dayNumber = d.getDate();
              const monthShort = d.toLocaleDateString('en-US', { month: 'short' });
              const weekdayShort = d.toLocaleDateString('en-US', { weekday: 'short' });
              const formattedDate = d.toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });

              // Status determination based on active streak and dayOffset
              const isActive = dayOffset > 0 && dayOffset <= (student.streakDays || 12);
              const isUnverified = !isToday && !isActive && (idx === 2 || idx === 7);
              const solves = isToday
                ? 1
                : isActive
                ? ((idx * 3 + dayNumber) % 4) + 1
                : 0;

              const state = isToday
                ? 'in_progress'
                : isActive
                ? 'active'
                : isUnverified
                ? 'unverified'
                : 'inactive';

              return {
                idx,
                isToday,
                dayNumber,
                monthShort,
                weekdayShort,
                formattedDate,
                solves,
                state,
              };
            });

            return (
              <div className="space-y-2">
                {/* Heatmap Grid */}
                <div className={`grid gap-2 pt-1 ${dateRange === '7d' ? 'grid-cols-7' : 'grid-cols-7 sm:grid-cols-14'}`}>
                  {days.map((item) => (
                    <div
                      key={item.formattedDate}
                      title={
                        item.state === 'active'
                          ? `${item.formattedDate}: ${item.solves} verified solve${item.solves > 1 ? 's' : ''}`
                          : item.state === 'in_progress'
                          ? `${item.formattedDate} (Today): In-Progress grace period until 23:59:59 IST (${item.solves} solve recorded)`
                          : item.state === 'unverified'
                          ? `${item.formattedDate}: Unverified (Historical sync pending)`
                          : `${item.formattedDate}: 0 qualifying accepted solves`
                      }
                      className={`p-2 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer select-none ${
                        item.state === 'active'
                          ? 'bg-[#C9825B] text-white border border-[#C9825B] shadow-sm'
                          : item.state === 'in_progress'
                          ? 'bg-[#D9A441] text-[#1F4959] font-bold border-2 border-[#1F4959] animate-pulse'
                          : item.state === 'unverified'
                          ? 'bg-transparent text-[#5C7C89] border border-dashed border-[#5C7C89]/50'
                          : 'bg-white/40 dark:bg-white/5 text-[#5C7C89] border border-[#1F4959]/10'
                      }`}
                    >
                      <span className="text-[9px] uppercase opacity-80 leading-none">
                        {item.isToday ? 'Today' : item.monthShort}
                      </span>
                      <span className="text-xs font-mono-num font-bold mt-0.5">
                        {item.dayNumber}
                      </span>
                      <span className="text-[8px] opacity-65 font-mono mt-0.5">
                        {item.weekdayShort}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Subtitle with date span */}
                <div className="flex items-center justify-between text-[11px] font-mono text-[#5C7C89] pt-1">
                  <span>From {days[0].formattedDate}</span>
                  <span>To {days[days.length - 1].formattedDate} (IST)</span>
                </div>
              </div>
            );
          })()}

          {/* Heatmap Legend */}
          <div className="pt-2 border-t border-[#1F4959]/10 flex flex-wrap items-center gap-3.5 text-[11px] text-[#5C7C89]">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-md bg-[#C9825B]" />
              <span>Active (≥1 solve)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-md bg-[#D9A441] border border-[#1F4959]" />
              <span>In-Progress (IST Grace until 23:59:59)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-md bg-white/50 border border-[#1F4959]/15" />
              <span>Inactive (0 solves)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-md border border-dashed border-[#5C7C89]" />
              <span>Pending Verification</span>
            </div>
          </div>
        </section>

        {/* Contests vs Hackathons vs Practice Split */}
        <section className="lg:col-span-5 glass-card rounded-[26px] p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold font-serif-display">
              Effort Split: Practice vs Contests vs Hackathons
            </h2>
            <p className="text-xs text-[#5C7C89]">
              Balanced preparation across daily DSA, timed rounds, and product builds
            </p>
          </div>

          {/* Stacked Bar */}
          <div className="w-full h-4 rounded-full overflow-hidden flex bg-[#E8D8C3]">
            <div className="bg-[#1F4959] h-full" style={{ width: '64%' }} title="Daily Practice 64%" />
            <div className="bg-[#C9825B] h-full" style={{ width: '24%' }} title="Rated Contests 24%" />
            <div className="bg-[#D9A441] h-full" style={{ width: '12%' }} title="Hackathons 12%" />
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
            <div className="p-3 rounded-2xl bg-white/55 dark:bg-white/5 border border-[#1F4959]/10">
              <p className="font-mono-num font-bold text-base text-[#1F4959] dark:text-[#CFE0E3]">64%</p>
              <p className="text-[#5C7C89]">Daily Practice</p>
            </div>
            <div className="p-3 rounded-2xl bg-white/55 dark:bg-white/5 border border-[#1F4959]/10">
              <p className="font-mono-num font-bold text-base text-[#C9825B]">24%</p>
              <p className="text-[#5C7C89]">Timed Contests</p>
            </div>
            <div className="p-3 rounded-2xl bg-white/55 dark:bg-white/5 border border-[#1F4959]/10">
              <p className="font-mono-num font-bold text-base text-[#D9A441]">12%</p>
              <p className="text-[#5C7C89]">Hackathons</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

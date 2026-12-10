import React, { useState } from 'react';
import {
  Trophy,
  Medal,
  Award,
  Flame,
  Search,
  X,
  Eye,
  FileSpreadsheet,
  Send,
  User,
} from 'lucide-react';
import { StudentRecord, MentorCommand } from '../../types';
import {
  computeLeaderboard,
  LeaderboardDimension,
  LeaderboardTimeWindow,
  ELIGIBLE_DEPARTMENTS,
} from '../../utils/leaderboardLogic';
import {
  formatBatchShortLabel,
  getAvailableBatches,
  getAvailableForums,
  getStudentForumName,
} from '../../utils/batchUtils';
import { exportConsolidatedBatchWorkbook } from '../../utils/excelExporter';
import { EmptyState } from './EmptyState';

interface BatchLeaderboardViewProps {
  students: StudentRecord[];
  commands?: MentorCommand[];
  defaultDepartment?: string;
  defaultBatchYear?: string;
  defaultForumName?: string;
  onSelectStudent: (student: StudentRecord) => void;
  onIssueDirectiveToStudent?: (student: StudentRecord) => void;
  onTriggerToast?: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const BatchLeaderboardView: React.FC<BatchLeaderboardViewProps> = ({
  students,
  commands = [],
  defaultDepartment = 'All',
  defaultBatchYear = 'All',
  defaultForumName = 'All',
  onSelectStudent,
  onIssueDirectiveToStudent,
  onTriggerToast,
}) => {
  const [dimension, setDimension] = useState<LeaderboardDimension>('overall');
  const [timeWindow, setTimeWindow] = useState<LeaderboardTimeWindow>('all-time');
  const [department, setDepartment] = useState<string>(defaultDepartment);
  const [batchYear, setBatchYear] = useState<string>(defaultBatchYear);
  const [forumName, setForumName] = useState<string>(defaultForumName);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const batchOptions = ['All', ...getAvailableBatches(students)];
  const forumOptions = ['All', ...getAvailableForums(students)];

  const rankedEntries = computeLeaderboard(students, {
    dimension,
    timeWindow,
    department,
    batchYear,
    forumName,
    searchQuery,
  });

  const topThree = rankedEntries.slice(0, 3);

  const departmentOptions = ['All', ...ELIGIBLE_DEPARTMENTS];

  const dimensionTabs: { id: LeaderboardDimension; label: string; icon: any }[] = [
    { id: 'overall', label: 'Overall Weighted Score', icon: Trophy },
    { id: 'leetcode', label: 'LeetCode Solves', icon: Medal },
    { id: 'codeforces', label: 'Codeforces Rating', icon: Award },
    { id: 'codechef', label: 'CodeChef Stars', icon: Award },
    { id: 'streaks', label: 'Consistency Streaks', icon: Flame },
  ];

  const timeWindowOptions: { id: LeaderboardTimeWindow; label: string }[] = [
    { id: 'all-time', label: 'All-Time' },
    { id: 'monthly', label: 'This Month' },
    { id: 'weekly', label: 'This Week' },
  ];

  const handleExport = () => {
    try {
      exportConsolidatedBatchWorkbook(
        rankedEntries.map((r) => r.student),
        commands,
        { batchYear, forumName, department }
      );
      if (onTriggerToast) {
        onTriggerToast(
          'success',
          'Leaderboard Exported',
          `Consolidated workbook downloaded for ${batchYear === 'All' ? 'All Batches' : `Batch ${batchYear}`}.`
        );
      }
    } catch (err: any) {
      if (onTriggerToast) {
        onTriggerToast('error', 'Export Failed', err.message || 'Could not export Excel workbook.');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner Card */}
      <section className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-semibold mb-2">
              <Trophy className="w-3.5 h-3.5" />
              <span>Multi-Platform Verified Rankings</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold font-serif-display text-[#0A192F] dark:text-white">
              Batch Leaderboard & Performance Standings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Transparent multi-dimensional tracking across students with automated LeetCode, Codeforces, and CodeChef synchronization.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Time Window Switcher */}
            <div className="p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center gap-1">
              {timeWindowOptions.map((tw) => (
                <button
                  key={tw.id}
                  type="button"
                  onClick={() => setTimeWindow(tw.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    timeWindow === tw.id
                      ? 'bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 dark:font-bold shadow-sm'
                      : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {tw.label}
                </button>
              ))}
            </div>

            {/* Export Workbook */}
            <button
              type="button"
              onClick={handleExport}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-all inline-flex items-center gap-2 shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Dimension Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pt-4 mt-5 border-t border-slate-100 dark:border-slate-800 pb-1">
          {dimensionTabs.map((dim) => {
            const Icon = dim.icon;
            const isActive = dimension === dim.id;
            return (
              <button
                key={dim.id}
                type="button"
                onClick={() => setDimension(dim.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 inline-flex items-center gap-2 ${
                  isActive
                    ? 'bg-[#0A0A0E] text-amber-400 font-bold border border-amber-500/50 shadow-[0_4px_14px_rgba(245,158,11,0.3),inset_0_1px_1px_rgba(255,255,255,0.2)]'
                    : 'bg-white/80 dark:bg-slate-800/60 border border-slate-300/80 dark:border-slate-700 text-slate-800 dark:text-slate-300 hover:bg-amber-500/10 hover:text-amber-600'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
                <span>{dim.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Formula Transparency Card */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
            ∑
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              Formula: {dimension === 'overall' ? 'Weighted Placement Score' : dimension.toUpperCase()}
            </p>
            <p className="text-[11px] text-slate-500 font-mono">
              {dimension === 'overall'
                ? 'Score = (LC Easy × 1) + (LC Med × 3) + (LC Hard × 5) + (CF Solves × 4) + (CC Solves × 1) + (Streak × 5)'
                : dimension === 'leetcode'
                ? 'Ranked strictly by verified LeetCode problem solve count (with Hard problem tie-break)'
                : dimension === 'codeforces'
                ? 'Ranked by official Codeforces contest rating and solved problems count'
                : dimension === 'codechef'
                ? 'Ranked by verified CodeChef division rating and star tier'
                : 'Ranked by active consecutive daily coding streaks in IST'}
            </p>
          </div>
        </div>
        <span className="text-[11px] font-medium text-slate-500 shrink-0">
          Ranked: <strong className="text-slate-800 dark:text-slate-200">{rankedEntries.length}</strong> students
        </span>
      </div>

      {/* Podium Showcase (Top 3) — Skeuomorphic Liquid Crystal Pedestals */}
      {topThree.length >= 3 && !searchQuery && department === 'All' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-end pt-3">
          {/* #2 Silver Liquid Glass Pedestal */}
          <div className="order-2 md:order-1 bg-gradient-to-b from-slate-200/40 via-white/95 to-slate-100/70 dark:from-slate-700/30 dark:via-[#0E2033]/90 dark:to-[#071320]/80 backdrop-blur-2xl rounded-3xl p-6 text-center border-t-4 border-slate-400 dark:border-slate-500 border-x border-b border-slate-300 dark:border-white/10 shadow-[0_18px_42px_-10px_rgba(148,163,184,0.3),inset_0_1.5px_1px_0_rgba(255,255,255,0.95)] flex flex-col items-center transition-all hover:translate-y-[-2px]">
            <div className="w-8 h-8 rounded-full bg-slate-300/30 dark:bg-slate-700/80 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center mb-3 shadow-sm border border-slate-400/40">
              #2
            </div>
            <div className="relative mb-2">
              <img
                src={topThree[1].student.avatarUrl}
                alt={topThree[1].student.name}
                className="w-16 h-16 rounded-full border-2 border-slate-400 dark:border-slate-500 object-cover shadow-md"
              />
            </div>
            <h3 className="text-base font-black text-slate-950 dark:text-white">
              {topThree[1].student.name}
            </h3>
            <p className="text-[11px] text-slate-700 dark:text-slate-400 font-mono font-bold">
              {topThree[1].student.rollNo} · {topThree[1].student.department.split('&')[0]}
            </p>

            <div className="my-3 px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800/80 backdrop-blur-md w-full border border-slate-300/80 dark:border-slate-700/50 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]">
              <p className="text-[10px] text-slate-900 dark:text-slate-400 uppercase tracking-wider font-extrabold">{topThree[1].primaryMetricLabel}</p>
              <p className="text-xl font-black font-mono text-slate-950 dark:text-white">
                {topThree[1].primaryMetricValue}
              </p>
            </div>

            <div className="w-full text-xs text-slate-800 dark:text-slate-300 space-y-1 mb-4 font-semibold">
              <p>LC Solved: <strong className="font-mono text-slate-950 dark:text-slate-200 font-black">{topThree[1].lcTotal}</strong></p>
              <p>CF Solves: <strong className="font-mono text-slate-950 dark:text-slate-200 font-black">{topThree[1].cfSolves}</strong> (R: {topThree[1].cfRating})</p>
              <p>Streak: <strong className="font-mono text-amber-700 dark:text-amber-400 font-black">{topThree[1].streakDays} Days 🔥</strong></p>
            </div>

            <button
              type="button"
              onClick={() => onSelectStudent(topThree[1].student)}
              className="w-full py-2.5 rounded-xl bg-[#0A0A0E] hover:bg-[#18181E] text-amber-400 text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 border border-amber-500/30 shadow-md"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Inspect Profile</span>
            </button>
          </div>

          {/* #1 Gold - Batch Leader Liquid Crystal Centerpiece */}
          <div className="order-1 md:order-2 bg-gradient-to-b from-amber-500/25 via-white/95 to-amber-50/90 dark:from-amber-500/25 dark:via-[#0E2033]/95 dark:to-[#071320]/90 backdrop-blur-2xl rounded-3xl p-7 text-center border-2 border-amber-500 dark:border-amber-400 shadow-[0_24px_55px_-8px_rgba(217,164,65,0.4),inset_0_2px_1px_0_rgba(255,255,255,0.95)] ring-4 ring-amber-400/25 flex flex-col items-center relative -mt-3 md:-mt-5 transition-all hover:translate-y-[-2px]">
            <div className="absolute -top-3.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 text-[10px] font-black uppercase tracking-wider shadow-[0_4px_16px_rgba(245,158,11,0.6),inset_0_1px_1px_rgba(255,255,255,0.7)] flex items-center gap-1.5 border border-amber-300">
              <Trophy className="w-3 h-3 text-slate-950" />
              <span>★ Batch Leader</span>
            </div>
            <div className="w-9 h-9 rounded-full bg-amber-400/30 text-amber-800 dark:text-amber-300 font-black text-sm flex items-center justify-center mb-3 mt-1.5 shadow-sm border border-amber-400/50">
              #1
            </div>
            <div className="relative mb-2">
              <div className="absolute -inset-1 rounded-full bg-gradient-to-r from-amber-400 to-amber-600 opacity-60 blur-sm animate-pulse" />
              <img
                src={topThree[0].student.avatarUrl}
                alt={topThree[0].student.name}
                className="relative w-20 h-20 rounded-full border-4 border-amber-400 object-cover shadow-xl"
              />
            </div>
            <h3 className="text-lg font-black text-slate-950 dark:text-white mt-1">
              {topThree[0].student.name}
            </h3>
            <p className="text-[11px] text-slate-700 dark:text-amber-300 font-mono font-bold">
              {topThree[0].student.rollNo} · {topThree[0].student.department.split('&')[0]}
            </p>

            <div className="my-3 px-4 py-2.5 rounded-2xl bg-amber-500/20 dark:bg-amber-500/20 backdrop-blur-md w-full border border-amber-500/40 shadow-[inset_0_1px_2px_rgba(217,164,65,0.25)]">
              <p className="text-[10px] text-slate-900 dark:text-amber-300 uppercase tracking-wider font-extrabold">
                {topThree[0].primaryMetricLabel}
              </p>
              <p className="text-2xl font-black font-mono text-amber-700 dark:text-amber-400">
                {topThree[0].primaryMetricValue}
              </p>
            </div>

            <div className="w-full text-xs text-slate-800 dark:text-slate-300 space-y-1 mb-4 font-semibold">
              <p>LC Solved: <strong className="font-mono text-amber-700 dark:text-amber-400 font-black">{topThree[0].lcTotal}</strong> (H: {topThree[0].lcHard})</p>
              <p>CF Solves: <strong className="font-mono text-slate-950 dark:text-slate-200 font-black">{topThree[0].cfSolves}</strong> (R: {topThree[0].cfRating})</p>
              <p>Streak: <strong className="font-mono text-amber-700 dark:text-amber-400 font-black">{topThree[0].streakDays} Days 🔥</strong></p>
            </div>

            <button
              type="button"
              onClick={() => onSelectStudent(topThree[0].student)}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 text-xs font-black tracking-wide uppercase transition-all shadow-[0_4px_16px_rgba(245,158,11,0.45),inset_0_1px_1px_rgba(255,255,255,0.7)]"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Inspect Profile</span>
            </button>
          </div>

          {/* #3 Bronze Liquid Glass Pedestal */}
          <div className="order-3 md:order-3 bg-gradient-to-b from-amber-800/25 via-white/95 to-amber-900/10 dark:from-amber-800/25 dark:via-[#0E2033]/90 dark:to-[#071320]/80 backdrop-blur-2xl rounded-3xl p-6 text-center border-t-4 border-amber-700 border-x border-b border-amber-700/30 dark:border-white/10 shadow-[0_18px_42px_-10px_rgba(180,83,9,0.25),inset_0_1.5px_1px_0_rgba(255,255,255,0.95)] flex flex-col items-center transition-all hover:translate-y-[-2px]">
            <div className="w-8 h-8 rounded-full bg-amber-900/30 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center justify-center mb-3 shadow-sm border border-amber-700/40">
              #3
            </div>
            <div className="relative mb-2">
              <img
                src={topThree[2].student.avatarUrl}
                alt={topThree[2].student.name}
                className="w-16 h-16 rounded-full border-2 border-amber-700 object-cover shadow-md"
              />
            </div>
            <h3 className="text-base font-black text-slate-950 dark:text-white">
              {topThree[2].student.name}
            </h3>
            <p className="text-[11px] text-slate-700 dark:text-slate-400 font-mono font-bold">
              {topThree[2].student.rollNo} · {topThree[2].student.department.split('&')[0]}
            </p>

            <div className="my-3 px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800/80 backdrop-blur-md w-full border border-slate-300/80 dark:border-slate-700/50 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]">
              <p className="text-[10px] text-slate-900 dark:text-slate-400 uppercase tracking-wider font-extrabold">{topThree[2].primaryMetricLabel}</p>
              <p className="text-xl font-black font-mono text-slate-950 dark:text-white">
                {topThree[2].primaryMetricValue}
              </p>
            </div>

            <div className="w-full text-xs text-slate-800 dark:text-slate-300 space-y-1 mb-4 font-semibold">
              <p>LC Solved: <strong className="font-mono text-slate-950 dark:text-slate-200 font-black">{topThree[2].lcTotal}</strong></p>
              <p>CF Solves: <strong className="font-mono text-slate-950 dark:text-slate-200 font-black">{topThree[2].cfSolves}</strong> (R: {topThree[2].cfRating})</p>
              <p>Streak: <strong className="font-mono text-amber-700 dark:text-amber-400 font-black">{topThree[2].streakDays} Days 🔥</strong></p>
            </div>

            <button
              type="button"
              onClick={() => onSelectStudent(topThree[2].student)}
              className="w-full py-2.5 rounded-xl bg-[#0A0A0E] hover:bg-[#18181E] text-amber-400 text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 border border-amber-500/30 shadow-md"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Inspect Profile</span>
            </button>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student or roll number..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none text-slate-900 dark:text-white font-mono placeholder:font-sans"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter leaderboard by batch year"
              value={batchYear}
              onChange={(e) => setBatchYear(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
            >
              {batchOptions.map((b) => (
                <option key={b} value={b}>
                  {b === 'All' ? 'All Batches' : `Batch ${b}`}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter leaderboard by forum"
              value={forumName}
              onChange={(e) => setForumName(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
            >
              {forumOptions.map((f) => (
                <option key={f} value={f}>
                  {f === 'All' ? 'All Forums' : f}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full lg:w-auto pb-1 sm:pb-0">
            {departmentOptions.map((dept) => (
              <button
                key={dept}
                type="button"
                onClick={() => setDepartment(dept)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 border ${
                  department === dept
                    ? 'bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 dark:font-bold border-[#0A192F] dark:border-amber-400 shadow-sm'
                    : 'bg-slate-100 dark:bg-white/10 border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-white/20'
                }`}
              >
                {dept === 'All' ? 'All Eligible Depts' : dept.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>

        {/* Full Table */}
        {rankedEntries.length === 0 ? (
          <EmptyState
            icon={Trophy}
            title="No Matching Students Found"
            description={
              searchQuery
                ? `No student matches "${searchQuery}" in ${department}.`
                : "No registered students are available in the selected category yet."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                  <th className="py-3 px-3 w-14">Rank</th>
                  <th className="py-3 px-3">Student</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">LeetCode (E/M/H)</th>
                  <th className="py-3 px-3">Codeforces</th>
                  <th className="py-3 px-3">CodeChef</th>
                  <th className="py-3 px-3">Streak</th>
                  <th className="py-3 px-3 text-right font-mono">
                    {dimensionTabs.find((d) => d.id === dimension)?.label || 'Score'}
                  </th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rankedEntries.map((entry) => (
                  <tr
                    key={entry.student.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {/* Rank Badge */}
                    <td className="py-3.5 px-3">
                      {entry.badge === 'gold' ? (
                        <span className="w-6 h-6 rounded-full bg-amber-500 text-white font-bold text-xs inline-flex items-center justify-center shadow-sm">
                          1
                        </span>
                      ) : entry.badge === 'silver' ? (
                        <span className="w-6 h-6 rounded-full bg-slate-400 text-white font-bold text-xs inline-flex items-center justify-center shadow-sm">
                          2
                        </span>
                      ) : entry.badge === 'bronze' ? (
                        <span className="w-6 h-6 rounded-full bg-amber-700 text-white font-bold text-xs inline-flex items-center justify-center shadow-sm">
                          3
                        </span>
                      ) : (
                        <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono font-semibold text-xs inline-flex items-center justify-center">
                          {entry.rank}
                        </span>
                      )}
                    </td>

                    {/* Student Info */}
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={entry.student.avatarUrl}
                          alt={entry.student.name}
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                        />
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            {entry.student.name}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {entry.student.rollNo} · {formatBatchShortLabel(entry.student.batchYear, entry.student.rollNo)}
                          </p>
                          <p className="text-[9px] text-amber-600 dark:text-amber-400 font-semibold">
                            {getStudentForumName(entry.student)}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Department */}
                    <td className="py-3.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {entry.student.department.split('&')[0].trim()}
                      </span>
                    </td>

                    {/* LeetCode Breakdown */}
                    <td className="py-3.5 px-3 font-mono">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {entry.lcTotal}
                      </span>
                      <span className="text-[10px] text-slate-400 ml-1.5">
                        ({entry.lcEasy}/{entry.lcMedium}/{entry.lcHard})
                      </span>
                    </td>

                    {/* Codeforces */}
                    <td className="py-3.5 px-3 font-mono">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {entry.cfSolves}
                      </span>
                      <span className="text-[10px] text-slate-400 ml-1.5">
                        (R: {entry.cfRating})
                      </span>
                    </td>

                    {/* CodeChef */}
                    <td className="py-3.5 px-3 font-mono">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {entry.ccSolves}
                      </span>
                      <span className="text-[10px] text-slate-400 ml-1.5">
                        ({entry.ccStars})
                      </span>
                    </td>

                    {/* Streak */}
                    <td className="py-3.5 px-3 font-mono">
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                        <Flame className="w-3.5 h-3.5" />
                        <span>{entry.streakDays}d</span>
                      </span>
                    </td>

                    {/* Metric Score */}
                    <td className="py-3.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                      {entry.primaryMetricValue}
                    </td>

                    {/* Action Buttons */}
                    <td className="py-3.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectStudent(entry.student)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-[#0A192F] hover:text-white text-xs font-semibold transition-all inline-flex items-center gap-1"
                          title="Inspect Student Profile"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Profile</span>
                        </button>
                        {onIssueDirectiveToStudent && (
                          <button
                            type="button"
                            onClick={() => onIssueDirectiveToStudent(entry.student)}
                            className="px-2 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600 hover:text-white text-xs font-semibold transition-all"
                            title="Issue Directive to this Student"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

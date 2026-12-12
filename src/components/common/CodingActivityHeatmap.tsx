import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Flame, Info, RefreshCw } from 'lucide-react';
import { DailySolveEntry, StudentRecord } from '../../types';
import { fetchDailyActivityCalendar } from '../../utils/codingPlatformService';
import {
  buildRollingYearMonths,
  buildSingleMonthRows,
  computeHeatmapStats,
  formatHeatmapTooltipDate,
  getHeatmapPeriodOptions,
  HeatmapDayCell,
  resolveStudentDailyMap,
} from '../../utils/heatmapUtils';

interface CodingActivityHeatmapProps {
  student: StudentRecord;
  compact?: boolean;
  onDailyDataSynced?: (entries: Record<string, DailySolveEntry>) => void;
}

interface HeatmapCalendarCache {
  entries: Record<string, DailySolveEntry>;
  syncedPlatforms: { leetcode: boolean; codeforces: boolean };
}

function isDailySolveRecord(value: unknown): value is Record<string, DailySolveEntry> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value).every(
    (entry) =>
      Boolean(entry) &&
      typeof entry === 'object' &&
      typeof (entry as DailySolveEntry).date === 'string' &&
      typeof (entry as DailySolveEntry).leetcode === 'number' &&
      typeof (entry as DailySolveEntry).codeforces === 'number'
  );
}

function readHeatmapCache(key: string): HeatmapCalendarCache | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const record = parsed as Record<string, unknown>;

    if (isDailySolveRecord(record.entries)) {
      const synced = record.syncedPlatforms as Record<string, unknown> | undefined;
      return {
        entries: record.entries,
        syncedPlatforms: {
          leetcode: synced?.leetcode === true,
          codeforces: synced?.codeforces === true,
        },
      };
    }

    if (isDailySolveRecord(parsed)) {
      return {
        entries: parsed,
        syncedPlatforms: {
          leetcode: Object.values(parsed).some((entry) => entry.leetcode > 0),
          codeforces: Object.values(parsed).some((entry) => entry.codeforces > 0),
        },
      };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#E8D8C3]/55 dark:bg-[#1E222B] border-[#1F4959]/12 dark:border-white/5',
  1: 'bg-[#FDE68A] dark:bg-[#5C3A12] border-[#F59E0B]/40 dark:border-amber-700/60',
  2: 'bg-[#FBBF24] dark:bg-[#92580A] border-[#D97706]/55 dark:border-amber-600/80',
  3: 'bg-[#C9825B] dark:bg-[#D97706] border-[#B45309]/65 dark:border-amber-400',
  4: 'bg-[#1F4959] dark:bg-[#FBBF24] border-[#1F4959] dark:border-[#FDE047] shadow-[0_0_6px_rgba(245,158,11,0.35)]',
};

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * LeetCode-inspired 12-month & month-wise activity heatmap styled strictly with Elite-Track's
 * Warm Amber Gold / Terracotta / Deep Teal palette (zero green).
 * Hovering or dragging across tiles displays exact per-day LeetCode and Codeforces solve counts.
 */
export const CodingActivityHeatmap: React.FC<CodingActivityHeatmapProps> = ({
  student,
  compact = false,
  onDailyDataSynced,
}) => {
  const [selectedPeriod, setSelectedPeriod] = useState<string>('current');
  const calendarCacheKey = useMemo(() => {
    const profiles = student.platforms || [];
    const lc = profiles.find((profile) => profile.platform.toLowerCase() === 'leetcode');
    const cf = profiles.find((profile) => profile.platform.toLowerCase() === 'codeforces');
    const identity = [lc, cf]
      .map((profile) =>
        profile
          ? `${profile.handle || ''}|${profile.url || ''}|${profile.linkedAt || ''}`
          : ''
      )
      .join('|');
    return `elite_track_heatmap_${student.id}_${encodeURIComponent(identity)}`;
  }, [student.id, student.platforms]);
  const [calendarCache, setCalendarCache] = useState<HeatmapCalendarCache | undefined>(() =>
    readHeatmapCache(calendarCacheKey)
  );
  const liveOverrides = calendarCache?.entries;
  const [isSyncing, setIsSyncing] = useState(false);
  const [hoveredState, setHoveredState] = useState<{
    cell: HeatmapDayCell;
    x: number;
    y: number;
    alignRight: boolean;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const referenceDate = useMemo(() => new Date(), []);
  const periodOptions = useMemo(() => getHeatmapPeriodOptions(referenceDate), [referenceDate]);

  const lcProfile = useMemo(
    () => (student.platforms || []).find((p) => p.platform.toLowerCase() === 'leetcode'),
    [student.platforms]
  );
  const cfProfile = useMemo(
    () => (student.platforms || []).find((p) => p.platform.toLowerCase() === 'codeforces'),
    [student.platforms]
  );

  // Sync live LeetCode & Codeforces daily calendars on demand or when handles change without cached live logs
  const handleSyncLiveCalendars = async () => {
    const lcHandle = lcProfile?.url || lcProfile?.handle;
    const cfHandle = cfProfile?.url || cfProfile?.handle;
    if (!lcHandle && !cfHandle) return;

    setIsSyncing(true);
    try {
      const { entries, lcSynced, cfSynced } = await fetchDailyActivityCalendar(lcHandle, cfHandle);
      if (lcSynced || cfSynced) {
        const existingCache = readHeatmapCache(calendarCacheKey);
        const existingEntries = existingCache?.entries || {};
        const mergedEntries: Record<string, DailySolveEntry> = {};
        for (const [date, entry] of Object.entries(existingEntries)) {
          const next = {
            ...entry,
            leetcode: lcSynced ? 0 : entry.leetcode,
            codeforces: cfSynced ? 0 : entry.codeforces,
          };
          if (next.leetcode > 0 || next.codeforces > 0) mergedEntries[date] = next;
        }
        for (const [date, entry] of Object.entries(entries)) {
          const next = mergedEntries[date] || { date, leetcode: 0, codeforces: 0 };
          if (lcSynced) next.leetcode = entry.leetcode;
          if (cfSynced) next.codeforces = entry.codeforces;
          if (next.leetcode > 0 || next.codeforces > 0) mergedEntries[date] = next;
        }

        const nextCache: HeatmapCalendarCache = {
          entries: mergedEntries,
          syncedPlatforms: {
            leetcode: Boolean(existingCache?.syncedPlatforms.leetcode || lcSynced),
            codeforces: Boolean(existingCache?.syncedPlatforms.codeforces || cfSynced),
          },
        };
        setCalendarCache(nextCache);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(calendarCacheKey, JSON.stringify(nextCache));
          } catch (error) {
            console.warn('[CodingActivityHeatmap] Could not cache daily activity calendars:', error);
          }
        }
        onDailyDataSynced?.(mergedEntries);
      }
    } catch (error) {
      console.warn('[CodingActivityHeatmap] Could not sync daily activity calendars:', error);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    setCalendarCache(readHeatmapCache(calendarCacheKey));
    setHoveredState(null);
  }, [calendarCacheKey]);

  useEffect(() => {
    const hasHandle = Boolean(lcProfile?.handle || cfProfile?.handle);
    let cachedCalendar = false;
    if (typeof window !== 'undefined') {
      try {
        cachedCalendar = localStorage.getItem(calendarCacheKey) !== null;
      } catch {
        cachedCalendar = false;
      }
    }
    if (hasHandle && !cachedCalendar) {
      void handleSyncLiveCalendars();
    }
  }, [calendarCacheKey, lcProfile?.handle, cfProfile?.handle]);

  const { entries: dailyMap, isLiveSynced } = useMemo(
    () => resolveStudentDailyMap(student, liveOverrides, calendarCache?.syncedPlatforms),
    [student, liveOverrides, calendarCache?.syncedPlatforms]
  );

  const rollingMonths = useMemo(
    () => buildRollingYearMonths(dailyMap, referenceDate),
    [dailyMap, referenceDate]
  );

  const singleMonth = useMemo(
    () =>
      selectedPeriod !== 'current'
        ? buildSingleMonthRows(dailyMap, selectedPeriod, referenceDate)
        : null,
    [dailyMap, selectedPeriod, referenceDate]
  );

  const activeCells = useMemo(() => {
    if (singleMonth) {
      return singleMonth.rows.flat();
    }
    return rollingMonths.flatMap((m) => m.weeks.flat());
  }, [rollingMonths, singleMonth]);

  const stats = useMemo(() => computeHeatmapStats(activeCells), [activeCells]);

  const handleTileInspect = (cell: HeatmapDayCell, targetEl: HTMLElement) => {
    if (cell.isPadding || cell.isFuture) {
      setHoveredState(null);
      return;
    }
    const wrapper = containerRef.current;
    if (!wrapper) return;
    const wrapperRect = wrapper.getBoundingClientRect();
    const cellRect = targetEl.getBoundingClientRect();
    const relX = cellRect.left - wrapperRect.left + cellRect.width / 2;
    const relY = cellRect.top - wrapperRect.top;
    const alignRight = relX > wrapperRect.width * 0.68;

    setHoveredState({
      cell,
      x: relX,
      y: relY,
      alignRight,
    });
  };

  return (
    <section
      ref={containerRef}
      onMouseLeave={() => setHoveredState(null)}
      className={`relative glass-card rounded-[26px] ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      {/* Floating Hover / Drag Tooltip */}
      {hoveredState && (
        <div
          role="tooltip"
          style={{
            left: hoveredState.x,
            top: Math.max(8, hoveredState.y - 10),
            transform: hoveredState.alignRight
              ? 'translate(-88%, -100%)'
              : hoveredState.x < 110
              ? 'translate(-12%, -100%)'
              : 'translate(-50%, -100%)',
          }}
          className="pointer-events-none absolute z-40 min-w-[205px] rounded-2xl bg-[#0A0A0F]/95 text-slate-100 border border-amber-500/45 px-3.5 py-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all duration-75"
        >
          <p className="text-[11px] font-mono text-slate-400">
            {formatHeatmapTooltipDate(hoveredState.cell.date)}
          </p>
          <p className="text-xs font-bold text-white mt-0.5">
            {hoveredState.cell.total === 0
              ? 'No problems solved'
              : `${hoveredState.cell.total} problem${hoveredState.cell.total === 1 ? '' : 's'} solved`}
          </p>
          <div className="mt-1.5 pt-1.5 border-t border-white/10 space-y-1 text-[11px] font-mono">
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                <span>LeetCode</span>
              </span>
              <strong className="text-white">{hoveredState.cell.leetcode} solved</strong>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[#E8A988]">
                <span className="w-2 h-2 rounded-full bg-[#C9825B]" />
                <span>Codeforces</span>
              </span>
              <strong className="text-white">{hoveredState.cell.codeforces} solved</strong>
            </div>
          </div>
        </div>
      )}

      {/* Top Header Bar: Totals + Sub-Stats on Left, "Current" Month Dropdown on Right */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold font-mono-num text-[#1F4959] dark:text-[#F6F1E9]">
              {stats.totalSolves}
            </span>
            <h2 className="text-sm sm:text-base font-semibold text-[#1F4959] dark:text-slate-200">
              {selectedPeriod === 'current'
                ? 'problems solved in the past one year'
                : `problems solved in ${singleMonth?.fullLabel}`}
            </h2>
            <span
              title={
                isLiveSynced
                  ? 'Daily counts synced from LeetCode & Codeforces submission history'
                  : 'No real daily activity is available yet · Sync to query linked platform history'
              }
              className={`inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                isLiveSynced
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25'
              }`}
            >
              <Info className="w-3 h-3" />
              <span>
                {isLiveSynced
                  ? 'Live Calendar Sync'
                  : 'No Daily Data Yet'}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5C7C89] dark:text-slate-400">
            <span>
              Total active days:{' '}
              <strong className="font-mono-num text-[#1F4959] dark:text-white">{stats.activeDays}</strong>
            </span>
            <span>
              Max streak:{' '}
              <strong className="font-mono-num text-[#C9825B] dark:text-amber-400 inline-flex items-center gap-1">
                {stats.maxStreak}
                <Flame className="w-3 h-3" />
              </strong>
            </span>
            <span>
              LeetCode:{' '}
              <strong className="font-mono-num text-[#B45309] dark:text-amber-300">{stats.leetcodeTotal}</strong>
            </span>
            <span>
              Codeforces:{' '}
              <strong className="font-mono-num text-[#C9825B] dark:text-[#E8A988]">{stats.codeforcesTotal}</strong>
            </span>
          </div>
        </div>

        {/* Top-Right Controls: Month-Wise Dropdown ("Current") + Sync */}
        <div className="flex items-center gap-2 shrink-0 self-start">
          {(lcProfile?.handle || cfProfile?.handle) && (
            <button
              type="button"
              onClick={() => void handleSyncLiveCalendars()}
              disabled={isSyncing}
              title="Sync live daily submissions from LeetCode & Codeforces"
              className="p-2 rounded-xl border border-[#1F4959]/15 dark:border-amber-500/30 bg-white/70 dark:bg-black/40 text-[#1F4959] dark:text-amber-300 hover:bg-amber-500/10 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
          )}

          <div className="relative inline-flex items-center">
            <Calendar className="w-3.5 h-3.5 text-[#5C7C89] dark:text-amber-400 absolute left-3 pointer-events-none" />
            <select
              aria-label="Select month or rolling year view"
              value={selectedPeriod}
              onChange={(e) => {
                setSelectedPeriod(e.target.value);
                setHoveredState(null);
              }}
              className="pl-8 pr-8 py-1.5 rounded-xl border border-[#1F4959]/20 dark:border-amber-500/30 text-xs font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            >
              {periodOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* GRID VIEW 1: "Current" 12-Month LeetCode-Style Horizontal Clustered Matrix */}
      {selectedPeriod === 'current' && (
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-start gap-2.5 min-w-full justify-between">
            {rollingMonths.map((month) => (
              <div key={month.key} className="flex flex-col items-center shrink-0">
                <div className="flex gap-[3px]">
                  {month.weeks.map((week, wIdx) => (
                    <div key={`${month.key}-w-${wIdx}`} className="flex flex-col gap-[3px]">
                      {week.map((cell) => {
                        if (cell.isPadding) {
                          return (
                            <span
                              key={cell.date}
                              className="w-[11px] h-[11px] sm:w-3 sm:h-3 opacity-0 pointer-events-none"
                              aria-hidden="true"
                            />
                          );
                        }

                        const isSelected = hoveredState?.cell.date === cell.date;
                        return (
                          <button
                            key={cell.date}
                            type="button"
                            disabled={cell.isFuture}
                            aria-label={`${formatHeatmapTooltipDate(cell.date)}: ${cell.leetcode} LeetCode, ${cell.codeforces} Codeforces`}
                            onMouseEnter={(e) => handleTileInspect(cell, e.currentTarget)}
                            onMouseMove={(e) => handleTileInspect(cell, e.currentTarget)}
                            onFocus={(e) => handleTileInspect(cell, e.currentTarget)}
                            className={`w-[11px] h-[11px] sm:w-3 sm:h-3 rounded-[3px] border transition-transform duration-75 ${
                              cell.isFuture
                                ? 'opacity-25 bg-slate-200/40 dark:bg-slate-800/40 border-transparent cursor-default!'
                                : `${LEVEL_CLASSES[cell.level]} hover:scale-125 hover:z-10 ${
                                    isSelected ? 'ring-2 ring-amber-400 scale-125' : ''
                                  }`
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
                <span className="mt-2 text-[11px] font-medium text-[#5C7C89] dark:text-slate-400 select-none">
                  {month.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* GRID VIEW 2: Selected Month Calendar Matrix (Month-Wise Progress Inspection) */}
      {selectedPeriod !== 'current' && singleMonth && (
        <div className="space-y-3">
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
            {WEEKDAY_LABELS.map((wd) => (
              <div
                key={wd}
                className="text-[10px] font-mono uppercase tracking-wider text-[#5C7C89] dark:text-slate-400 pb-1"
              >
                {wd}
              </div>
            ))}

            {singleMonth.rows.flat().map((cell) => {
              if (cell.isPadding) {
                return <div key={cell.date} className="h-10 sm:h-12 opacity-0 pointer-events-none" />;
              }
              const isSelected = hoveredState?.cell.date === cell.date;
              return (
                <button
                  key={cell.date}
                  type="button"
                  disabled={cell.isFuture}
                  onMouseEnter={(e) => handleTileInspect(cell, e.currentTarget)}
                  onMouseMove={(e) => handleTileInspect(cell, e.currentTarget)}
                  onFocus={(e) => handleTileInspect(cell, e.currentTarget)}
                  className={`h-10 sm:h-12 rounded-xl border p-1.5 flex flex-col items-center justify-between transition-all ${
                    cell.isFuture
                      ? 'opacity-30 bg-slate-200/30 dark:bg-slate-800/30 border-transparent'
                      : `${LEVEL_CLASSES[cell.level]} hover:scale-[1.04] ${
                          isSelected ? 'ring-2 ring-amber-400' : ''
                        }`
                  }`}
                >
                  <span
                    className={`text-[10px] font-mono-num font-bold leading-none self-start ${
                      cell.level >= 3
                        ? 'text-white dark:text-slate-950'
                        : 'text-[#1F4959] dark:text-slate-200'
                    }`}
                  >
                    {cell.dayOfMonth}
                  </span>
                  <span
                    className={`text-[10px] font-mono-num font-extrabold leading-none ${
                      cell.total === 0
                        ? 'text-slate-400/60 dark:text-slate-600'
                        : cell.level >= 3
                        ? 'text-white dark:text-slate-950'
                        : 'text-[#1F4959] dark:text-amber-300'
                    }`}
                  >
                    {cell.total > 0 ? `${cell.total}` : '·'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer: Platform Breakdown Hint + Theme Color Intensity Legend (No Green) */}
      <div className="pt-2 border-t border-[#1F4959]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C7C89] dark:text-slate-400">
        <span>
          Hover or drag across any day square to view daily{' '}
          <strong className="text-[#1F4959] dark:text-amber-300">LeetCode</strong> &amp;{' '}
          <strong className="text-[#C9825B] dark:text-[#E8A988]">Codeforces</strong> solves.
        </span>

        <div className="flex items-center gap-1.5 select-none">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className={`w-3 h-3 rounded-[3px] border inline-block ${LEVEL_CLASSES[lvl]}`}
              title={
                lvl === 0
                  ? '0 solved'
                  : lvl === 1
                  ? '1–2 solved'
                  : lvl === 2
                  ? '3–4 solved'
                  : lvl === 3
                  ? '5–7 solved'
                  : '8+ solved'
              }
            />
          ))}
          <span>More</span>
        </div>
      </div>
    </section>
  );
};

import { DailySolveEntry, StudentRecord } from '../types';

export interface HeatmapDayCell {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  dayOfWeek: number; // 0 (Sun) .. 6 (Sat)
  leetcode: number;
  codeforces: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
  isPadding?: boolean;
  isFuture?: boolean;
}

export interface HeatmapMonthBlock {
  key: string; // YYYY-MM
  label: string; // Dec, Jan, ...
  fullLabel: string; // December 2026
  weeks: HeatmapDayCell[][]; // Each column is 7 rows (Sun..Sat)
}

export interface HeatmapSummaryStats {
  totalSolves: number;
  leetcodeTotal: number;
  codeforcesTotal: number;
  activeDays: number;
  maxStreak: number;
}

export interface HeatmapPeriodOption {
  value: string; // 'current' | 'YYYY-MM'
  label: string;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Formats year/month/day into canonical YYYY-MM-DD key.
 */
export function toDateKey(year: number, monthIndex0: number, day: number): string {
  return `${year}-${pad2(monthIndex0 + 1)}-${pad2(day)}`;
}

/**
 * Maps daily solve count to a 5-step intensity tier (0..4) for Amber/Terracotta UI styling.
 */
export function getHeatmapLevel(total: number): 0 | 1 | 2 | 3 | 4 {
  if (total <= 0) return 0;
  if (total <= 2) return 1;
  if (total <= 4) return 2;
  if (total <= 7) return 3;
  return 4;
}

/**
 * Formats a YYYY-MM-DD date string into a readable tooltip label (e.g. "Mon, Dec 7, 2026").
 */
export function formatHeatmapTooltipDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${days[dt.getUTCDay()]}, ${MONTH_SHORT[m - 1]} ${d}, ${y}`;
}

/**
 * Returns period dropdown options: "Current" (past 12 months) plus each of the last 12 months.
 */
export function getHeatmapPeriodOptions(referenceDate: Date = new Date()): HeatmapPeriodOption[] {
  const options: HeatmapPeriodOption[] = [{ value: 'current', label: 'Current' }];
  const baseYear = referenceDate.getFullYear();
  const baseMonth = referenceDate.getMonth();

  for (let offset = 0; offset < 12; offset++) {
    const d = new Date(baseYear, baseMonth - offset, 1);
    const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
    const label = `${MONTH_LONG[d.getMonth()]} ${d.getFullYear()}`;
    options.push({ value: key, label });
  }
  return options;
}

/**
 * Resolves per-day LeetCode & Codeforces solve counts for a student.
 * Uses real synced calendars first; falls back deterministically from platform totals when offline/unlinked.
 */
export function resolveStudentDailyMap(
  student: StudentRecord,
  liveOverrides?: Record<string, DailySolveEntry>,
  referenceDate: Date = new Date()
): { entries: Record<string, DailySolveEntry>; isLiveSynced: boolean } {
  const entries: Record<string, DailySolveEntry> = {};

  const mergeEntry = (date: string, lc: number, cf: number) => {
    if (!date) return;
    if (!entries[date]) {
      entries[date] = { date, leetcode: 0, codeforces: 0 };
    }
    entries[date].leetcode = Math.max(entries[date].leetcode, lc);
    entries[date].codeforces = Math.max(entries[date].codeforces, cf);
  };

  if (student.dailySubmissions) {
    for (const item of Object.values(student.dailySubmissions)) {
      mergeEntry(item.date, item.leetcode, item.codeforces);
    }
  }

  for (const plat of student.platforms || []) {
    if (!plat.submissionCalendar) continue;
    const isLc = plat.platform.toLowerCase() === 'leetcode';
    const isCf = plat.platform.toLowerCase() === 'codeforces';
    if (!isLc && !isCf) continue;

    for (const [dateKey, count] of Object.entries(plat.submissionCalendar)) {
      mergeEntry(dateKey, isLc ? count : 0, isCf ? count : 0);
    }
  }

  if (liveOverrides) {
    for (const item of Object.values(liveOverrides)) {
      mergeEntry(item.date, item.leetcode, item.codeforces);
    }
  }

  if (Object.keys(entries).length > 0) {
    return { entries, isLiveSynced: true };
  }

  // Deterministic baseline ONLY when live daily calendar has not been fetched yet and student has solved problems
  const lcTotal = student.platforms.find((p) => p.platform.toLowerCase() === 'leetcode')?.solvedCount || 0;
  const cfTotal = student.platforms.find((p) => p.platform.toLowerCase() === 'codeforces')?.solvedCount || 0;
  if (lcTotal === 0 && cfTotal === 0) {
    return { entries, isLiveSynced: false };
  }

  const seedStr = student.rollNo || student.id || 'student';
  let seedHash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seedHash = (seedHash * 31 + seedStr.charCodeAt(i)) % 1000003;
  }

  // Distribute recent activity realistically across past 365 days respecting active streak
  const streak = Math.max(0, student.streakDays || 0);
  const lcTargetDays = Math.min(180, Math.max(streak, Math.round(lcTotal / 3)));
  const cfTargetDays = Math.min(110, Math.max(Math.min(streak, 5), Math.round(cfTotal / 2)));

  let lcRemaining = Math.min(lcTotal, 650);
  let cfRemaining = Math.min(cfTotal, 320);

  for (let daysAgo = 0; daysAgo < 365; daysAgo++) {
    const dt = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() - daysAgo);
    const key = toDateKey(dt.getFullYear(), dt.getMonth(), dt.getDate());
    const noise = Math.abs(Math.sin(seedHash + daysAgo * 17.31) * 10000) % 1;

    const withinStreak = daysAgo < streak;
    const recencyWeight = daysAgo < 120 ? 0.52 : daysAgo < 240 ? 0.3 : 0.14;

    let lcDay = 0;
    if (lcRemaining > 0 && (withinStreak || noise < (lcTargetDays / 365) * (0.65 + recencyWeight))) {
      lcDay = Math.min(lcRemaining, Math.max(1, Math.floor((noise * 5) + (withinStreak ? 2 : 1))));
      lcRemaining -= lcDay;
    }

    let cfDay = 0;
    const cfNoise = Math.abs(Math.cos(seedHash + daysAgo * 29.7) * 10000) % 1;
    if (cfRemaining > 0 && cfNoise < (cfTargetDays / 365) * (0.55 + recencyWeight)) {
      cfDay = Math.min(cfRemaining, Math.max(1, Math.floor(cfNoise * 4) + 1));
      cfRemaining -= cfDay;
    }

    if (lcDay > 0 || cfDay > 0) {
      entries[key] = { date: key, leetcode: lcDay, codeforces: cfDay };
    }
  }

  return { entries, isLiveSynced: false };
}

/**
 * Builds month-by-month clustered columns for the past 12 months ("Current" LeetCode view).
 */
export function buildRollingYearMonths(
  dailyMap: Record<string, DailySolveEntry>,
  referenceDate: Date = new Date()
): HeatmapMonthBlock[] {
  const endYear = referenceDate.getFullYear();
  const endMonth = referenceDate.getMonth();
  const todayKey = toDateKey(endYear, endMonth, referenceDate.getDate());

  // Show past 12 months (from 11 months ago through current month, matching LeetCode's 12-month strip)
  const blocks: HeatmapMonthBlock[] = [];
  for (let offset = 11; offset >= 0; offset--) {
    const monthStart = new Date(endYear, endMonth - offset, 1);
    const y = monthStart.getFullYear();
    const m = monthStart.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const firstDow = monthStart.getDay();

    const weeks: HeatmapDayCell[][] = [];
    let currentWeek: HeatmapDayCell[] = [];

    for (let p = 0; p < firstDow; p++) {
      currentWeek.push({
        date: `pad-${y}-${m}-${p}`,
        dayOfMonth: 0,
        dayOfWeek: p,
        leetcode: 0,
        codeforces: 0,
        total: 0,
        level: 0,
        isPadding: true,
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = toDateKey(y, m, day);
      const dow = (firstDow + day - 1) % 7;
      const isFuture = dateKey > todayKey;
      const entry = !isFuture ? dailyMap[dateKey] : undefined;
      const lc = entry?.leetcode || 0;
      const cf = entry?.codeforces || 0;
      const total = lc + cf;

      currentWeek.push({
        date: dateKey,
        dayOfMonth: day,
        dayOfWeek: dow,
        leetcode: lc,
        codeforces: cf,
        total,
        level: getHeatmapLevel(total),
        isFuture,
      });

      if (dow === 6 || day === daysInMonth) {
        while (currentWeek.length < 7) {
          const padIdx = currentWeek.length;
          currentWeek.push({
            date: `pad-end-${y}-${m}-${day}-${padIdx}`,
            dayOfMonth: 0,
            dayOfWeek: padIdx,
            leetcode: 0,
            codeforces: 0,
            total: 0,
            level: 0,
            isPadding: true,
          });
        }
        weeks.push(currentWeek);
        currentWeek = [];
      }
    }

    blocks.push({
      key: `${y}-${pad2(m + 1)}`,
      label: MONTH_SHORT[m],
      fullLabel: `${MONTH_LONG[m]} ${y}`,
      weeks,
    });
  }

  return blocks;
}

/**
 * Builds a single-month row-aligned calendar grid (7 columns Sun..Sat) for month-wise inspection.
 */
export function buildSingleMonthRows(
  dailyMap: Record<string, DailySolveEntry>,
  yearMonth: string,
  referenceDate: Date = new Date()
): { fullLabel: string; rows: HeatmapDayCell[][] } {
  const [yearNum, monthNum] = yearMonth.split('-').map(Number);
  const y = Number.isFinite(yearNum) ? yearNum : referenceDate.getFullYear();
  const m = Number.isFinite(monthNum) ? monthNum - 1 : referenceDate.getMonth();
  const todayKey = toDateKey(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const firstDow = new Date(y, m, 1).getDay();
  const rows: HeatmapDayCell[][] = [];
  let row: HeatmapDayCell[] = [];

  for (let p = 0; p < firstDow; p++) {
    row.push({
      date: `pad-m-${y}-${m}-${p}`,
      dayOfMonth: 0,
      dayOfWeek: p,
      leetcode: 0,
      codeforces: 0,
      total: 0,
      level: 0,
      isPadding: true,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = toDateKey(y, m, day);
    const dow = (firstDow + day - 1) % 7;
    const isFuture = dateKey > todayKey;
    const entry = !isFuture ? dailyMap[dateKey] : undefined;
    const lc = entry?.leetcode || 0;
    const cf = entry?.codeforces || 0;
    const total = lc + cf;

    row.push({
      date: dateKey,
      dayOfMonth: day,
      dayOfWeek: dow,
      leetcode: lc,
      codeforces: cf,
      total,
      level: getHeatmapLevel(total),
      isFuture,
    });

    if (row.length === 7 || day === daysInMonth) {
      while (row.length < 7) {
        const padIdx = row.length;
        row.push({
          date: `pad-m-end-${y}-${m}-${day}-${padIdx}`,
          dayOfMonth: 0,
          dayOfWeek: padIdx,
          leetcode: 0,
          codeforces: 0,
          total: 0,
          level: 0,
          isPadding: true,
        });
      }
      rows.push(row);
      row = [];
    }
  }

  return {
    fullLabel: `${MONTH_LONG[m]} ${y}`,
    rows,
  };
}

/**
 * Computes total solved, LeetCode/Codeforces split, active days, and max streak across non-padding cells.
 */
export function computeHeatmapStats(cells: HeatmapDayCell[]): HeatmapSummaryStats {
  const realDays = cells
    .filter((c) => !c.isPadding && !c.isFuture)
    .sort((a, b) => a.date.localeCompare(b.date));

  let totalSolves = 0;
  let leetcodeTotal = 0;
  let codeforcesTotal = 0;
  let activeDays = 0;
  let maxStreak = 0;
  let runningStreak = 0;

  for (const day of realDays) {
    totalSolves += day.total;
    leetcodeTotal += day.leetcode;
    codeforcesTotal += day.codeforces;
    if (day.total > 0) {
      activeDays += 1;
      runningStreak += 1;
      if (runningStreak > maxStreak) maxStreak = runningStreak;
    } else {
      runningStreak = 0;
    }
  }

  return {
    totalSolves,
    leetcodeTotal,
    codeforcesTotal,
    activeDays,
    maxStreak,
  };
}
